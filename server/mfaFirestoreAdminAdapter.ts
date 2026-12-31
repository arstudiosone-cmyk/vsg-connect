import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import type {
  MfaAuditLogEntry,
  MfaPersistenceAdapter,
  MfaUserRecord,
  RecoveryCodesRecord,
} from '../src/utils/mfaService.ts';
import type { RateLimitState, SessionRole } from '../src/utils/mfaSecurity.ts';
import { isVerifiedPrimaryOwnerClaims } from '../src/utils/mfaSecurity.ts';

const COLLECTIONS = {
  mfa: 'user_mfa',
  recovery: 'admin_recovery_codes',
  rateLimits: 'mfa_rate_limits',
  revokedSessions: 'revoked_sessions',
  auditLogs: 'mfa_audit_logs',
  admins: 'admins',
  users: 'users',
  staffMemberships: 'staff_memberships',
  businesses: 'businesses',
} as const;

export class FirestoreAdminMfaAdapter implements MfaPersistenceAdapter {
  private readonly db: Firestore;
  private readonly auth: Auth;

  constructor(db: Firestore, auth: Auth) {
    this.db = db;
    this.auth = auth;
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

    const [adminSnap, userSnap, staffSnap] = await Promise.all([
      this.db.collection(COLLECTIONS.admins).doc(uid).get(),
      this.db.collection(COLLECTIONS.users).doc(uid).get(),
      this.db.collection(COLLECTIONS.staffMemberships).doc(uid).get(),
    ]);

    if (
      adminSnap.exists &&
      userSnap.exists &&
      userSnap.data()?.role === 'superadmin' &&
      userSnap.data()?.status === 'active'
    ) {
      return 'superadmin';
    }

    if (staffSnap.exists && staffSnap.data()?.status === 'active') {
      return 'staff';
    }

    const bizSnap = await this.db
      .collection(COLLECTIONS.businesses)
      .where('ownerUid', '==', uid)
      .limit(1)
      .get();
    if (!bizSnap.empty) {
      return 'business';
    }

    return 'resident';
  }

  async getMfaRecord(uid: string): Promise<MfaUserRecord | null> {
    const snap = await this.db.collection(COLLECTIONS.mfa).doc(uid).get();
    if (!snap.exists) return null;
    const data = snap.data() as Partial<MfaUserRecord>;
    return {
      uid: data.uid ?? uid,
      email: data.email ?? '',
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
      lastVerifiedStep:
        typeof data.lastVerifiedStep === 'number' ? data.lastVerifiedStep : null,
      mfaVersion: typeof data.mfaVersion === 'number' ? data.mfaVersion : 0,
      enrolledAtMs: typeof data.enrolledAtMs === 'number' ? data.enrolledAtMs : null,
      updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
    };
  }

  async saveMfaRecord(record: MfaUserRecord): Promise<void> {
    await this.db.collection(COLLECTIONS.mfa).doc(record.uid).set(record);
  }

  async getRecoveryRecord(uid: string): Promise<RecoveryCodesRecord | null> {
    const snap = await this.db.collection(COLLECTIONS.recovery).doc(uid).get();
    if (!snap.exists) return null;
    const data = snap.data() as Partial<RecoveryCodesRecord>;
    if (!Array.isArray(data.codes)) return null;
    return {
      uid: data.uid ?? uid,
      codes: data.codes.map((entry) => ({
        hash: String(entry.hash ?? ''),
        usedAtMs: typeof entry.usedAtMs === 'number' ? entry.usedAtMs : null,
      })),
      generatedAtMs: typeof data.generatedAtMs === 'number' ? data.generatedAtMs : 0,
      updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
    };
  }

  async saveRecoveryRecord(record: RecoveryCodesRecord): Promise<void> {
    await this.db.collection(COLLECTIONS.recovery).doc(record.uid).set(record);
  }

  async getRateLimit(key: string): Promise<RateLimitState | null> {
    const snap = await this.db.collection(COLLECTIONS.rateLimits).doc(key).get();
    if (!snap.exists) return null;
    const data = snap.data() as Partial<RateLimitState>;
    if (typeof data.attempts !== 'number' || typeof data.windowStartMs !== 'number') return null;
    return {
      attempts: data.attempts,
      windowStartMs: data.windowStartMs,
      lockedUntilMs: typeof data.lockedUntilMs === 'number' ? data.lockedUntilMs : null,
      updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : 0,
    };
  }

  async setRateLimit(key: string, state: RateLimitState): Promise<void> {
    await this.db.collection(COLLECTIONS.rateLimits).doc(key).set(state);
  }

  async clearRateLimit(key: string): Promise<void> {
    await this.db.collection(COLLECTIONS.rateLimits).doc(key).delete();
  }

  async isTokenRevoked(
    jtiHash: string,
    uid: string,
    iatMs: number,
    nowMs: number,
  ): Promise<boolean> {
    const [tokSnap, userSnap] = await Promise.all([
      this.db.collection(COLLECTIONS.revokedSessions).doc(`jti_${jtiHash}`).get(),
      this.db.collection(COLLECTIONS.revokedSessions).doc(`uid_${uid}`).get(),
    ]);

    if (tokSnap.exists) {
      const expMs = tokSnap.data()?.expiresAtMs;
      if (typeof expMs !== 'number' || expMs > nowMs) {
        return true;
      }
    }

    if (userSnap.exists) {
      const cutoffMs = userSnap.data()?.revokedBeforeMs;
      if (typeof cutoffMs === 'number' && iatMs <= cutoffMs) {
        return true;
      }
    }

    return false;
  }

  async revokeToken(jtiHash: string, expMs: number): Promise<void> {
    await this.db.collection(COLLECTIONS.revokedSessions).doc(`jti_${jtiHash}`).set({
      type: 'token',
      expiresAtMs: expMs,
      revokedAtMs: Date.now(),
    });
  }

  async revokeAllUserSessions(uid: string, cutoffMs: number): Promise<void> {
    await this.db.collection(COLLECTIONS.revokedSessions).doc(`uid_${uid}`).set({
      type: 'user_cutoff',
      uid,
      revokedBeforeMs: cutoffMs,
      updatedAtMs: Date.now(),
    });
  }

  async writeAuditLog(entry: MfaAuditLogEntry): Promise<void> {
    await this.db.collection(COLLECTIONS.auditLogs).doc(entry.id).set(entry);
  }

  async listAuditLogs(limit: number): Promise<MfaAuditLogEntry[]> {
    const snap = await this.db
      .collection(COLLECTIONS.auditLogs)
      .orderBy('createdAtMs', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((doc) => doc.data() as MfaAuditLogEntry);
  }

  async stampUserMfaClaims(uid: string, authTime: number, verifiedUntilMs: number): Promise<void> {
    const userRecord = await this.auth.getUser(uid);
    const existing = userRecord.customClaims ?? {};
    await this.auth.setCustomUserClaims(uid, {
      ...existing,
      mfa_auth_time: Math.floor(authTime),
      mfa_verified_until: Math.floor(verifiedUntilMs),
    });
  }

  async clearUserMfaClaims(uid: string): Promise<void> {
    const userRecord = await this.auth.getUser(uid);
    const existing = { ...(userRecord.customClaims ?? {}) };
    delete existing.mfa_auth_time;
    delete existing.mfa_verified_until;
    await this.auth.setCustomUserClaims(uid, existing);
  }
}

/**
 * In-memory persistence adapter for unit tests and local dev preview ONLY when
 * Google Application Default Credentials are not available. Never used in production.
 */
export class InMemoryMfaPersistenceAdapter implements MfaPersistenceAdapter {
  private readonly mfa = new Map<string, MfaUserRecord>();
  private readonly recovery = new Map<string, RecoveryCodesRecord>();
  private readonly rateLimits = new Map<string, RateLimitState>();
  private readonly revokedTokens = new Map<string, number>();
  private readonly revokedUsers = new Map<string, number>();
  private readonly auditLogs: MfaAuditLogEntry[] = [];
  readonly stampedClaims = new Map<string, { authTime: number; verifiedUntilMs: number }>();

  async resolveCallerRole(
    _uid: string,
    email: string,
    emailVerified: boolean,
  ): Promise<SessionRole> {
    if (isVerifiedPrimaryOwnerClaims({ email, email_verified: emailVerified })) {
      return 'superadmin';
    }
    return 'resident';
  }

  async getMfaRecord(uid: string): Promise<MfaUserRecord | null> {
    const rec = this.mfa.get(uid);
    return rec ? { ...rec } : null;
  }

  async saveMfaRecord(record: MfaUserRecord): Promise<void> {
    this.mfa.set(record.uid, { ...record });
  }

  async getRecoveryRecord(uid: string): Promise<RecoveryCodesRecord | null> {
    const rec = this.recovery.get(uid);
    if (!rec) return null;
    return {
      ...rec,
      codes: rec.codes.map((c) => ({ ...c })),
    };
  }

  async saveRecoveryRecord(record: RecoveryCodesRecord): Promise<void> {
    this.recovery.set(record.uid, {
      ...record,
      codes: record.codes.map((c) => ({ ...c })),
    });
  }

  async getRateLimit(key: string): Promise<RateLimitState | null> {
    const rec = this.rateLimits.get(key);
    return rec ? { ...rec } : null;
  }

  async setRateLimit(key: string, state: RateLimitState): Promise<void> {
    this.rateLimits.set(key, { ...state });
  }

  async clearRateLimit(key: string): Promise<void> {
    this.rateLimits.delete(key);
  }

  async isTokenRevoked(
    jtiHash: string,
    uid: string,
    iatMs: number,
    nowMs: number,
  ): Promise<boolean> {
    const expMs = this.revokedTokens.get(jtiHash);
    if (expMs !== undefined && expMs > nowMs) return true;
    const cutoff = this.revokedUsers.get(uid);
    if (cutoff !== undefined && iatMs <= cutoff) return true;
    return false;
  }

  async revokeToken(jtiHash: string, expMs: number): Promise<void> {
    this.revokedTokens.set(jtiHash, expMs);
  }

  async revokeAllUserSessions(uid: string, cutoffMs: number): Promise<void> {
    this.revokedUsers.set(uid, cutoffMs);
  }

  async writeAuditLog(entry: MfaAuditLogEntry): Promise<void> {
    this.auditLogs.unshift({ ...entry });
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
  }

  async listAuditLogs(limit: number): Promise<MfaAuditLogEntry[]> {
    return this.auditLogs.slice(0, limit).map((e) => ({ ...e }));
  }

  async stampUserMfaClaims(uid: string, authTime: number, verifiedUntilMs: number): Promise<void> {
    this.stampedClaims.set(uid, { authTime, verifiedUntilMs });
  }

  async clearUserMfaClaims(uid: string): Promise<void> {
    this.stampedClaims.delete(uid);
  }
}
