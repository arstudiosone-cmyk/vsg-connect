import { bytesToBase64Url } from '../../src/utils/totpEngine.ts';
import type {
  MfaAuditLogEntry,
  MfaPersistenceAdapter,
  MfaUserRecord,
  RecoveryCodesRecord,
} from '../../src/utils/mfaService.ts';
import type { RateLimitState, SessionRole } from '../../src/utils/mfaSecurity.ts';
import { isVerifiedPrimaryOwnerClaims } from '../../src/utils/mfaSecurity.ts';

export interface ServiceAccountCredentials {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface TokenCache {
  token: string;
  expiresAtMs: number;
}

const tokenCacheByEmail = new Map<string, TokenCache>();

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getGoogleAccessToken(sa: ServiceAccountCredentials): Promise<string> {
  const nowMs = Date.now();
  const cached = tokenCacheByEmail.get(sa.client_email);
  if (cached && cached.expiresAtMs > nowMs + 60_000) {
    return cached.token;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: sa.client_email,
    scope:
      'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600,
  };

  const encoder = new TextEncoder();
  const headerB64 = bytesToBase64Url(encoder.encode(JSON.stringify(header)));
  const claimB64 = bytesToBase64Url(encoder.encode(JSON.stringify(claim)));
  const unsigned = `${headerB64}.${claimB64}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned)),
  );
  const assertion = `${unsigned}.${bytesToBase64Url(signature)}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error('Failed to authenticate service account with Google OAuth.');
  }

  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) {
    throw new Error('Google OAuth response missing access token.');
  }

  const expiresAtMs = nowMs + (body.expires_in ?? 3500) * 1000;
  tokenCacheByEmail.set(sa.client_email, { token: body.access_token, expiresAtMs });
  return body.access_token;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function docFieldsToObject(fields?: Record<string, FirestoreValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields ?? {})) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function objectToDocFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return fields;
}

export class FirestoreRestMfaAdapter implements MfaPersistenceAdapter {
  private readonly sa: ServiceAccountCredentials;
  private readonly databaseId: string;
  private readonly baseUrl: string;

  constructor(sa: ServiceAccountCredentials, databaseId = '(default)') {
    this.sa = sa;
    this.databaseId = databaseId || '(default)';
    this.baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/databases/${encodeURIComponent(this.databaseId)}/documents`;
  }

  private async request(pathSuffix: string, init: RequestInit = {}): Promise<Response> {
    const token = await getGoogleAccessToken(this.sa);
    const headers = new Headers(init.headers ?? {});
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(`${this.baseUrl}${pathSuffix}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(10000),
    });
  }

  private async getDoc(collection: string, id: string): Promise<Record<string, unknown> | null> {
    const res = await this.request(`/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`Firestore read failed (${res.status}) for ${collection}.`);
    }
    const body = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    return docFieldsToObject(body.fields);
  }

  private async setDoc(collection: string, id: string, data: Record<string, unknown>): Promise<void> {
    const res = await this.request(`/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields: objectToDocFields(data) }),
    });
    if (!res.ok) {
      throw new Error(`Firestore write failed (${res.status}) for ${collection}.`);
    }
  }

  private async deleteDoc(collection: string, id: string): Promise<void> {
    const res = await this.request(`/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Firestore delete failed (${res.status}) for ${collection}.`);
    }
  }

  async resolveCallerRole(
    uid: string,
    email: string,
    emailVerified: boolean,
  ): Promise<SessionRole> {
    if (isVerifiedPrimaryOwnerClaims({ email, email_verified: emailVerified })) {
      return 'superadmin';
    }
    if (!emailVerified) return 'resident';

    const [adminDoc, userDoc, staffDoc] = await Promise.all([
      this.getDoc('admins', uid),
      this.getDoc('users', uid),
      this.getDoc('staff_memberships', uid),
    ]);

    if (adminDoc && userDoc && userDoc.role === 'superadmin' && userDoc.status === 'active') {
      return 'superadmin';
    }
    if (staffDoc && staffDoc.status === 'active') {
      return 'staff';
    }

    const queryRes = await this.request(':runQuery', {
      method: 'POST',
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'businesses' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'ownerUid' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
          limit: 1,
        },
      }),
    });

    if (queryRes.ok) {
      const rows = (await queryRes.json()) as Array<{ document?: unknown }>;
      if (rows.some((r) => Boolean(r.document))) {
        return 'business';
      }
    }

    return 'resident';
  }

  async getMfaRecord(uid: string): Promise<MfaUserRecord | null> {
    const data = await this.getDoc('user_mfa', uid);
    if (!data) return null;
    return {
      uid: typeof data.uid === 'string' ? data.uid : uid,
      email: typeof data.email === 'string' ? data.email : '',
      enrolled: Boolean(data.enrolled),
      secretCiphertext: typeof data.secretCiphertext === 'string' ? data.secretCiphertext : null,
      pendingSecretCiphertext:
        typeof data.pendingSecretCiphertext === 'string' ? data.pendingSecretCiphertext : null,
      pendingPurpose:
        data.pendingPurpose === 'enroll' || data.pendingPurpose === 'replace'
          ? data.pendingPurpose
          : null,
      pendingExpiresAtMs:
        typeof data.pendingExpiresAtMs === 'number' ? data.pendingExpiresAtMs : null,
      lastVerifiedStep: typeof data.lastVerifiedStep === 'number' ? data.lastVerifiedStep : null,
      mfaVersion: typeof data.mfaVersion === 'number' ? data.mfaVersion : 0,
      enrolledAtMs: typeof data.enrolledAtMs === 'number' ? data.enrolledAtMs : null,
      updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
    };
  }

  async saveMfaRecord(record: MfaUserRecord): Promise<void> {
    await this.setDoc('user_mfa', record.uid, record as unknown as Record<string, unknown>);
  }

  async getRecoveryRecord(uid: string): Promise<RecoveryCodesRecord | null> {
    const data = await this.getDoc('admin_recovery_codes', uid);
    if (!data || !Array.isArray(data.codes)) return null;
    return {
      uid: typeof data.uid === 'string' ? data.uid : uid,
      codes: data.codes.map((entry) => {
        const rec = entry as { hash?: unknown; usedAtMs?: unknown };
        return {
          hash: String(rec.hash ?? ''),
          usedAtMs: typeof rec.usedAtMs === 'number' ? rec.usedAtMs : null,
        };
      }),
      generatedAtMs: typeof data.generatedAtMs === 'number' ? data.generatedAtMs : 0,
      updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
    };
  }

  async saveRecoveryRecord(record: RecoveryCodesRecord): Promise<void> {
    await this.setDoc(
      'admin_recovery_codes',
      record.uid,
      record as unknown as Record<string, unknown>,
    );
  }

  async getRateLimit(key: string): Promise<RateLimitState | null> {
    const data = await this.getDoc('mfa_rate_limits', key);
    if (!data || typeof data.attempts !== 'number' || typeof data.windowStartMs !== 'number') {
      return null;
    }
    return {
      attempts: data.attempts,
      windowStartMs: data.windowStartMs,
      lockedUntilMs: typeof data.lockedUntilMs === 'number' ? data.lockedUntilMs : null,
      updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
    };
  }

  async setRateLimit(key: string, state: RateLimitState): Promise<void> {
    await this.setDoc('mfa_rate_limits', key, state as unknown as Record<string, unknown>);
  }

  async clearRateLimit(key: string): Promise<void> {
    await this.deleteDoc('mfa_rate_limits', key);
  }

  async isTokenRevoked(
    jtiHash: string,
    uid: string,
    iatMs: number,
    nowMs: number,
  ): Promise<boolean> {
    const [tokDoc, userDoc] = await Promise.all([
      this.getDoc('revoked_sessions', `jti_${jtiHash}`),
      this.getDoc('revoked_sessions', `uid_${uid}`),
    ]);

    if (tokDoc) {
      const expMs = tokDoc.expiresAtMs;
      if (typeof expMs !== 'number' || expMs > nowMs) return true;
    }
    if (userDoc) {
      const cutoffMs = userDoc.revokedBeforeMs;
      if (typeof cutoffMs === 'number' && iatMs <= cutoffMs) return true;
    }
    return false;
  }

  async revokeToken(jtiHash: string, expMs: number): Promise<void> {
    await this.setDoc('revoked_sessions', `jti_${jtiHash}`, {
      type: 'token',
      expiresAtMs: expMs,
      revokedAtMs: Date.now(),
    });
  }

  async revokeAllUserSessions(uid: string, cutoffMs: number): Promise<void> {
    await this.setDoc('revoked_sessions', `uid_${uid}`, {
      type: 'user_cutoff',
      uid,
      revokedBeforeMs: cutoffMs,
      updatedAtMs: Date.now(),
    });
  }

  async writeAuditLog(entry: MfaAuditLogEntry): Promise<void> {
    await this.setDoc('mfa_audit_logs', entry.id, entry as unknown as Record<string, unknown>);
  }

  async listAuditLogs(limit: number): Promise<MfaAuditLogEntry[]> {
    const res = await this.request(':runQuery', {
      method: 'POST',
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'mfa_audit_logs' }],
          orderBy: [{ field: { fieldPath: 'createdAtMs' }, direction: 'DESCENDING' }],
          limit,
        },
      }),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      document?: { fields?: Record<string, FirestoreValue> };
    }>;
    return rows
      .filter((r) => Boolean(r.document?.fields))
      .map((r) => docFieldsToObject(r.document!.fields) as unknown as MfaAuditLogEntry);
  }

  private async updateUserCustomClaims(
    uid: string,
    patch: { mfa_auth_time?: number | null; mfa_verified_until?: number | null },
  ): Promise<void> {
    const token = await getGoogleAccessToken(this.sa);
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(this.sa.project_id)}/accounts:lookup`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ localId: [uid] }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!lookupRes.ok) return;
    const lookupBody = (await lookupRes.json()) as {
      users?: Array<{ customAttributes?: string }>;
    };
    const rawAttrs = lookupBody.users?.[0]?.customAttributes;
    let claims: Record<string, unknown> = {};
    if (rawAttrs) {
      try {
        claims = JSON.parse(rawAttrs) as Record<string, unknown>;
      } catch {
        claims = {};
      }
    }
    if (patch.mfa_auth_time === null) {
      delete claims.mfa_auth_time;
    } else if (typeof patch.mfa_auth_time === 'number') {
      claims.mfa_auth_time = Math.floor(patch.mfa_auth_time);
    }
    if (patch.mfa_verified_until === null) {
      delete claims.mfa_verified_until;
    } else if (typeof patch.mfa_verified_until === 'number') {
      claims.mfa_verified_until = Math.floor(patch.mfa_verified_until);
    }

    await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(this.sa.project_id)}/accounts:update`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          localId: uid,
          customAttributes: JSON.stringify(claims),
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
  }

  async stampUserMfaClaims(uid: string, authTime: number, verifiedUntilMs: number): Promise<void> {
    await this.updateUserCustomClaims(uid, {
      mfa_auth_time: authTime,
      mfa_verified_until: verifiedUntilMs,
    });
  }

  async clearUserMfaClaims(uid: string): Promise<void> {
    await this.updateUserCustomClaims(uid, {
      mfa_auth_time: null,
      mfa_verified_until: null,
    });
  }
}
