import crypto from 'node:crypto';
import type { AccountStatus, UserRole } from '../types/vsg.ts';

export const PRIMARY_OWNER_ALLOWLIST = [
  'arstudiosone@gmail.com',
  'visitshaviyanigoidhoomv@gmail.com',
] as const;

export const PRIMARY_OWNER_EMAIL = PRIMARY_OWNER_ALLOWLIST[0];

export function normalizeEmail(email?: string | null): string {
  return (email ?? '').trim().toLowerCase();
}

export function isPrimaryOwnerAllowlistedEmail(email?: string | null): boolean {
  const normalized = normalizeEmail(email);
  return (PRIMARY_OWNER_ALLOWLIST as readonly string[]).includes(normalized);
}

export function isVerifiedPrimaryOwnerClaims(claims: {
  email?: string | null;
  email_verified?: boolean | null;
}): boolean {
  return claims.email_verified === true && isPrimaryOwnerAllowlistedEmail(claims.email);
}

export const TOTP_SECOND_FACTOR_ID = 'totp' as const;
export const MAX_RECENT_AUTH_AGE_SECONDS = 300; // 5 minutes
export const RECOVERY_TOKEN_TTL_MS = 1000 * 60 * 10; // 10 minutes
export const RECOVERY_CODE_COUNT = 8;

export function hasVerifiedSecondFactor(claims: {
  firebase?: { sign_in_second_factor?: unknown } | null;
}): boolean {
  const factor = claims.firebase?.sign_in_second_factor;
  return typeof factor === 'string' && factor.trim().length > 0;
}

export function hasVerifiedTotpFactor(claims: {
  firebase?: { sign_in_second_factor?: unknown } | null;
}): boolean {
  const factor = claims.firebase?.sign_in_second_factor;
  return typeof factor === 'string' && factor.trim().toLowerCase() === TOTP_SECOND_FACTOR_ID;
}

export function hasRecentAuthClaim(
  claims: { auth_time?: unknown },
  maxAgeSeconds = MAX_RECENT_AUTH_AGE_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (typeof claims.auth_time !== 'number' || !Number.isFinite(claims.auth_time)) {
    return false;
  }
  const age = nowSeconds - claims.auth_time;
  return age >= -60 && age <= maxAgeSeconds;
}

export function isMfaEnforced(env: {
  nodeEnv?: string;
  requireMfa?: string | undefined;
}): boolean {
  const flag = (env.requireMfa ?? '').trim().toLowerCase();
  if (flag === 'true' || flag === '1') return true;
  if (flag === 'false' || flag === '0') return false;
  return env.nodeEnv === 'production';
}

export interface AdminSessionClaims {
  uid: string;
  email: string;
  role: 'superadmin';
  mfaVerified?: boolean;
  jti?: string;
  iat?: number;
  exp: number;
}

export const MAX_ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 8; // hard ceiling: 8 hours

export function createAdminSessionToken(claims: AdminSessionClaims, secret: Buffer): string {
  const nowMs = Date.now();
  const normalizedClaims: AdminSessionClaims = {
    uid: claims.uid,
    email: claims.email,
    role: 'superadmin',
    mfaVerified: Boolean(claims.mfaVerified),
    jti: claims.jti ?? crypto.randomUUID(),
    iat: claims.iat ?? nowMs,
    exp: Math.min(claims.exp, nowMs + MAX_ADMIN_SESSION_TTL_MS),
  };
  const payloadB64 = Buffer.from(JSON.stringify(normalizedClaims), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifyAdminSessionToken(
  token: string | undefined | null,
  secret: Buffer,
  nowMs = Date.now(),
): AdminSessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Partial<AdminSessionClaims>;
    if (
      typeof parsed.uid !== 'string' ||
      parsed.uid.length === 0 ||
      typeof parsed.email !== 'string' ||
      parsed.role !== 'superadmin' ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= nowMs
    ) {
      return null;
    }
    if (parsed.iat !== undefined && (!Number.isFinite(parsed.iat) || parsed.iat > nowMs + 60_000)) {
      return null;
    }
    return {
      uid: parsed.uid,
      email: parsed.email,
      role: 'superadmin',
      mfaVerified: parsed.mfaVerified === true,
      jti: typeof parsed.jti === 'string' && parsed.jti.length > 0 ? parsed.jti : undefined,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export class SessionRevocationStore {
  private readonly revokedTokens = new Map<string, number>();
  private readonly revokedUsersBefore = new Map<string, number>();
  private readonly maxEntries: number;

  constructor(maxEntries = 10_000) {
    this.maxEntries = maxEntries;
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private prune(nowMs: number): void {
    for (const [key, expMs] of this.revokedTokens) {
      if (expMs <= nowMs) {
        this.revokedTokens.delete(key);
      }
    }
    if (this.revokedTokens.size > this.maxEntries) {
      const overflow = this.revokedTokens.size - this.maxEntries;
      let removed = 0;
      for (const key of this.revokedTokens.keys()) {
        this.revokedTokens.delete(key);
        if (++removed >= overflow) break;
      }
    }
    for (const [uid, cutoffMs] of this.revokedUsersBefore) {
      if (nowMs - cutoffMs > MAX_ADMIN_SESSION_TTL_MS) {
        this.revokedUsersBefore.delete(uid);
      }
    }
  }

  revokeToken(token: string, expMs: number, nowMs = Date.now()): void {
    if (!token) return;
    this.prune(nowMs);
    this.revokedTokens.set(this.hashToken(token), Math.max(expMs, nowMs + 60_000));
  }

  revokeUserBefore(uid: string, timestampMs = Date.now()): void {
    if (!uid) return;
    this.prune(timestampMs);
    this.revokedUsersBefore.set(uid, timestampMs);
  }

  isRevoked(token: string, claims: AdminSessionClaims, nowMs = Date.now()): boolean {
    this.prune(nowMs);
    if (this.revokedTokens.has(this.hashToken(token))) return true;
    const cutoff = this.revokedUsersBefore.get(claims.uid);
    if (cutoff !== undefined && (claims.iat ?? 0) <= cutoff) {
      return true;
    }
    return false;
  }
}

export function isAllowedOrigin(params: {
  origin?: string | null;
  secFetchSite?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  appUrl?: string | null;
}): boolean {
  const fetchSite = (params.secFetchSite ?? '').trim().toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const rawOrigin = (params.origin ?? '').trim();
  if (!rawOrigin) return true;
  if (rawOrigin === 'null') return false;

  let originHost: string;
  try {
    originHost = new URL(rawOrigin).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  const addHost = (candidate?: string | null) => {
    const clean = (candidate ?? '').split(',')[0]?.trim().toLowerCase();
    if (clean) allowedHosts.add(clean);
  };

  addHost(params.host);
  addHost(params.forwardedHost);
  if (params.appUrl) {
    try {
      addHost(new URL(params.appUrl).host);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return allowedHosts.has(originHost);
}

export function assertRoleTransitionAllowed(params: {
  actorIsVerifiedAdmin: boolean;
  targetEmail: string;
  nextRole: UserRole;
  nextStatus: AccountStatus;
}): { allowed: boolean; reason?: string } {
  if (!params.actorIsVerifiedAdmin) {
    return { allowed: false, reason: 'Only verified Superadmins can change account roles.' };
  }
  if (isPrimaryOwnerAllowlistedEmail(params.targetEmail)) {
    if (params.nextRole !== 'superadmin' || params.nextStatus !== 'active') {
      return {
        allowed: false,
        reason: 'Permanent primary owner accounts cannot be demoted or suspended.',
      };
    }
  }
  return { allowed: true };
}

export interface RecoveryTokenClaims {
  uid: string;
  email: string;
  purpose: 'mfa_recovery';
  jti: string;
  iat: number;
  exp: number;
}

export function createRecoveryToken(
  uid: string,
  email: string,
  secret: Buffer,
  ttlMs = RECOVERY_TOKEN_TTL_MS,
  nowMs = Date.now(),
): string {
  const safeTtl = Math.min(Math.max(ttlMs, 60_000), RECOVERY_TOKEN_TTL_MS);
  const claims: RecoveryTokenClaims = {
    uid,
    email: normalizeEmail(email),
    purpose: 'mfa_recovery',
    jti: crypto.randomUUID(),
    iat: nowMs,
    exp: nowMs + safeTtl,
  };
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifyRecoveryToken(
  token: string | undefined | null,
  secret: Buffer,
  nowMs = Date.now(),
): RecoveryTokenClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Partial<RecoveryTokenClaims>;
    if (
      typeof parsed.uid !== 'string' ||
      parsed.uid.length === 0 ||
      typeof parsed.email !== 'string' ||
      parsed.email.length === 0 ||
      parsed.purpose !== 'mfa_recovery' ||
      typeof parsed.jti !== 'string' ||
      parsed.jti.length === 0 ||
      typeof parsed.iat !== 'number' ||
      !Number.isFinite(parsed.iat) ||
      parsed.iat > nowMs + 60_000 ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= nowMs
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      email: parsed.email,
      purpose: 'mfa_recovery',
      jti: parsed.jti,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

const RECOVERY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeRecoveryCode(code: string): string {
  return (code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const safeCount = Math.min(Math.max(Math.floor(count), 1), 16);
  const codes = new Set<string>();
  while (codes.size < safeCount) {
    const bytes = crypto.randomBytes(12);
    let raw = '';
    for (let i = 0; i < 12; i++) {
      raw += RECOVERY_CODE_ALPHABET[bytes[i]! % RECOVERY_CODE_ALPHABET.length];
    }
    codes.add(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }
  return Array.from(codes);
}

export function hashRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length < 8) {
    throw new Error('Recovery code is too short to hash.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyRecoveryCodeHash(code: string, storedHash: string): boolean {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length < 8 || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[0-9a-f]{32}$/i.test(salt) || !/^[0-9a-f]{64}$/i.test(expectedHex)) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(normalized, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface StoredRecoveryCodeEntry {
  hash: string;
  usedAt: number | null;
}

export interface RecoveryCodeRecord {
  uid: string;
  codes: StoredRecoveryCodeEntry[];
  generatedAt: number;
}

export class RecoveryCodeStore {
  private readonly records = new Map<string, RecoveryCodeRecord>();
  private readonly consumedRecoveryTokens = new Map<string, number>();

  setCodes(uid: string, hashes: string[], generatedAt = Date.now()): void {
    this.records.set(uid, {
      uid,
      codes: hashes.map((hash) => ({ hash, usedAt: null })),
      generatedAt,
    });
  }

  getRemainingCount(uid: string): number {
    const record = this.records.get(uid);
    if (!record) return 0;
    return record.codes.filter((entry) => entry.usedAt === null).length;
  }

  getRecord(uid: string): RecoveryCodeRecord | null {
    return this.records.get(uid) ?? null;
  }

  consumeCode(uid: string, plainCode: string, nowMs = Date.now()): {
    valid: boolean;
    remaining: number;
  } {
    const record = this.records.get(uid);
    if (!record) {
      return { valid: false, remaining: 0 };
    }
    let matchedIndex = -1;
    for (let i = 0; i < record.codes.length; i++) {
      const entry = record.codes[i]!;
      if (entry.usedAt === null && verifyRecoveryCodeHash(plainCode, entry.hash)) {
        matchedIndex = i;
        break;
      }
    }
    if (matchedIndex === -1) {
      return {
        valid: false,
        remaining: record.codes.filter((entry) => entry.usedAt === null).length,
      };
    }
    record.codes[matchedIndex] = {
      hash: record.codes[matchedIndex]!.hash,
      usedAt: nowMs,
    };
    return {
      valid: true,
      remaining: record.codes.filter((entry) => entry.usedAt === null).length,
    };
  }

  consumeRecoveryTokenId(jti: string, expMs: number, nowMs = Date.now()): boolean {
    for (const [id, expiry] of this.consumedRecoveryTokens) {
      if (expiry <= nowMs) this.consumedRecoveryTokens.delete(id);
    }
    if (this.consumedRecoveryTokens.has(jti)) {
      return false;
    }
    this.consumedRecoveryTokens.set(jti, expMs);
    return true;
  }
}
