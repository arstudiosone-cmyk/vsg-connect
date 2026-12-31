import {
  buildOtpAuthUri,
  decryptSecretAesGcm,
  encryptSecretAesGcm,
  formatManualSecretKey,
  generateTotpSecretBase32,
  TOTP_ISSUER,
  verifyTotpCode,
} from './totpEngine.ts';
import {
  computeNextRateLimitState,
  createSignedSessionToken,
  evaluateRateLimitStatus,
  generateSecureRecoveryCodes,
  hashRecoveryCodePbkdf2,
  MFA_RATE_LIMIT_POLICIES,
  normalizeEmail,
  PENDING_ENROLLMENT_TTL_MS,
  randomUuid,
  RECOVERY_TOKEN_TTL_MS,
  SESSION_TTL_MS,
  sha256Hex,
  verifyRecoveryCodePbkdf2,
  verifySignedSessionToken,
  type RateLimitPolicy,
  type RateLimitState,
  type SessionRole,
  type SignedSessionClaims,
} from './mfaSecurity.ts';

export type MfaAuditEventType =
  | 'mfa_enroll_started'
  | 'mfa_enroll_confirmed'
  | 'mfa_verify_success'
  | 'mfa_verify_failed'
  | 'mfa_replay_blocked'
  | 'mfa_rate_limited'
  | 'mfa_recovery_used'
  | 'mfa_recovery_failed'
  | 'mfa_recovery_regenerated'
  | 'mfa_replace_started'
  | 'mfa_replace_confirmed'
  | 'session_revoked'
  | 'mfa_access_denied';

export interface MfaUserRecord {
  uid: string;
  email: string;
  enrolled: boolean;
  secretCiphertext: string | null;
  pendingSecretCiphertext: string | null;
  pendingPurpose: 'enroll' | 'replace' | null;
  pendingExpiresAtMs: number | null;
  lastVerifiedStep: number | null;
  mfaVersion: number;
  enrolledAtMs: number | null;
  updatedAtMs: number;
}

export interface RecoveryCodeEntry {
  hash: string;
  usedAtMs: number | null;
}

export interface RecoveryCodesRecord {
  uid: string;
  codes: RecoveryCodeEntry[];
  generatedAtMs: number;
  updatedAtMs: number;
}

export interface MfaAuditLogEntry {
  id: string;
  event: MfaAuditEventType;
  uid: string;
  email: string;
  ipHash: string | null;
  userAgent: string | null;
  detail: string | null;
  createdAtMs: number;
}

export interface MfaCallerIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  authTime: number;
  role: SessionRole;
  ip?: string | null;
  userAgent?: string | null;
}

export interface MfaServiceConfig {
  sessionSecret: Uint8Array;
  encryptionKey: Uint8Array;
  mfaRequired: boolean;
  issuer?: string;
}

export interface MfaServiceErrorPayload {
  status: number;
  code: string;
  error: string;
  retryAfterSeconds?: number;
  lockedUntilMs?: number | null;
}

export class MfaServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds?: number;
  readonly lockedUntilMs?: number | null;

  constructor(payload: MfaServiceErrorPayload) {
    super(payload.error);
    this.status = payload.status;
    this.code = payload.code;
    this.retryAfterSeconds = payload.retryAfterSeconds;
    this.lockedUntilMs = payload.lockedUntilMs;
  }
}

export interface MfaPersistenceAdapter {
  getMfaRecord(uid: string): Promise<MfaUserRecord | null>;
  saveMfaRecord(record: MfaUserRecord): Promise<void>;
  getRecoveryRecord(uid: string): Promise<RecoveryCodesRecord | null>;
  saveRecoveryRecord(record: RecoveryCodesRecord): Promise<void>;
  getRateLimit(key: string): Promise<RateLimitState | null>;
  setRateLimit(key: string, state: RateLimitState): Promise<void>;
  clearRateLimit(key: string): Promise<void>;
  isTokenRevoked(jtiHash: string, uid: string, iatMs: number, nowMs: number): Promise<boolean>;
  revokeToken(jtiHash: string, expMs: number): Promise<void>;
  revokeAllUserSessions(uid: string, cutoffMs: number): Promise<void>;
  writeAuditLog(entry: MfaAuditLogEntry): Promise<void>;
  listAuditLogs(limit: number): Promise<MfaAuditLogEntry[]>;
  stampUserMfaClaims(uid: string, authTime: number, verifiedUntilMs: number): Promise<void>;
  clearUserMfaClaims(uid: string): Promise<void>;
}

export interface MfaStatusResponse {
  enrolled: boolean;
  verified: boolean;
  mfaRequired: boolean;
  remainingRecoveryCodes: number;
  pendingEnrollmentExpiresAt: number | null;
  lockedUntil: number | null;
  role: SessionRole;
}

function secretAad(uid: string, slot: 'totp_secret' | 'totp_pending'): string {
  return `${uid}:${slot}`;
}

async function hashIp(ip?: string | null): Promise<string | null> {
  const clean = (ip ?? '').trim();
  if (!clean) return null;
  return (await sha256Hex(`vsg-ip:${clean}`)).slice(0, 24);
}

function cleanUserAgent(ua?: string | null): string | null {
  const clean = (ua ?? '').trim();
  if (!clean) return null;
  return clean.slice(0, 200);
}

async function recordAudit(
  adapter: MfaPersistenceAdapter,
  caller: MfaCallerIdentity,
  event: MfaAuditEventType,
  detail: string | null = null,
  nowMs = Date.now(),
): Promise<void> {
  try {
    await adapter.writeAuditLog({
      id: randomUuid(),
      event,
      uid: caller.uid,
      email: normalizeEmail(caller.email),
      ipHash: await hashIp(caller.ip),
      userAgent: cleanUserAgent(caller.userAgent),
      detail,
      createdAtMs: nowMs,
    });
  } catch {
    // Audit logging must not leak internal errors to callers
  }
}

async function rateLimitKey(action: string, uid: string, ip?: string | null): Promise<string> {
  const ipPart = ip ? (await sha256Hex(`rl-ip:${ip.trim()}`)).slice(0, 12) : 'noip';
  return `${action}_${uid.replace(/[^a-zA-Z0-9_-]/g, '')}_${ipPart}`;
}

async function uidRateLimitKey(action: string, uid: string): Promise<string> {
  return `${action}_uid_${uid.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

async function checkLocked(
  adapter: MfaPersistenceAdapter,
  action: 'verify' | 'recovery' | 'enroll' | 'replace',
  caller: MfaCallerIdentity,
  nowMs: number,
): Promise<{ lockedUntilMs: number | null }> {
  const policy: RateLimitPolicy = MFA_RATE_LIMIT_POLICIES[action];
  const [uidState, ipState] = await Promise.all([
    adapter.getRateLimit(await uidRateLimitKey(action, caller.uid)),
    adapter.getRateLimit(await rateLimitKey(action, caller.uid, caller.ip)),
  ]);

  const uidDecision = evaluateRateLimitStatus(uidState, policy, nowMs);
  const ipDecision = evaluateRateLimitStatus(ipState, policy, nowMs);

  if (!uidDecision.allowed || !ipDecision.allowed) {
    const lockedUntilMs = Math.max(uidDecision.lockedUntilMs ?? 0, ipDecision.lockedUntilMs ?? 0) || null;
    const retryAfterSeconds = Math.max(uidDecision.retryAfterSeconds, ipDecision.retryAfterSeconds, 1);
    await recordAudit(adapter, caller, 'mfa_rate_limited', `action=${action}`, nowMs);
    throw new MfaServiceError({
      status: 429,
      code: 'MFA_RATE_LIMITED',
      error: `Too many attempts. Please wait ${Math.ceil(retryAfterSeconds / 60)} minute(s) before trying again.`,
      retryAfterSeconds,
      lockedUntilMs,
    });
  }

  return { lockedUntilMs: null };
}

async function incrementAttempt(
  adapter: MfaPersistenceAdapter,
  action: 'verify' | 'recovery' | 'enroll' | 'replace',
  caller: MfaCallerIdentity,
  nowMs: number,
): Promise<void> {
  const policy: RateLimitPolicy = MFA_RATE_LIMIT_POLICIES[action];
  const uidKey = await uidRateLimitKey(action, caller.uid);
  const ipKey = await rateLimitKey(action, caller.uid, caller.ip);

  const [uidState, ipState] = await Promise.all([
    adapter.getRateLimit(uidKey),
    adapter.getRateLimit(ipKey),
  ]);

  const nextUid = computeNextRateLimitState(uidState, policy, nowMs);
  const nextIp = computeNextRateLimitState(ipState, policy, nowMs);

  await Promise.all([
    adapter.setRateLimit(uidKey, nextUid.nextState),
    adapter.setRateLimit(ipKey, nextIp.nextState),
  ]);
}

async function clearAttempts(
  adapter: MfaPersistenceAdapter,
  action: 'verify' | 'recovery' | 'enroll' | 'replace',
  caller: MfaCallerIdentity,
): Promise<void> {
  await Promise.all([
    adapter.clearRateLimit(await uidRateLimitKey(action, caller.uid)),
    adapter.clearRateLimit(await rateLimitKey(action, caller.uid, caller.ip)),
  ]);
}

async function generateAndHashRecoveryCodes(uid: string, nowMs: number): Promise<{
  plainCodes: string[];
  record: RecoveryCodesRecord;
}> {
  const plainCodes = generateSecureRecoveryCodes();
  const hashes = await Promise.all(plainCodes.map((c) => hashRecoveryCodePbkdf2(c)));
  return {
    plainCodes,
    record: {
      uid,
      codes: hashes.map((hash) => ({ hash, usedAtMs: null })),
      generatedAtMs: nowMs,
      updatedAtMs: nowMs,
    },
  };
}

export class MfaService {
  private readonly adapter: MfaPersistenceAdapter;
  private readonly config: MfaServiceConfig;

  constructor(adapter: MfaPersistenceAdapter, config: MfaServiceConfig) {
    this.adapter = adapter;
    this.config = config;
  }

  async validateSessionToken(
    token: string | null | undefined,
    caller: Pick<MfaCallerIdentity, 'uid' | 'email' | 'authTime'>,
    expectedPurpose: 'portal_session' | 'mfa_recovery' = 'portal_session',
    nowMs = Date.now(),
  ): Promise<SignedSessionClaims | null> {
    const claims = await verifySignedSessionToken(
      token,
      this.config.sessionSecret,
      nowMs,
      expectedPurpose,
    );
    if (!claims) return null;
    if (claims.uid !== caller.uid) return null;
    if (normalizeEmail(claims.email) !== normalizeEmail(caller.email)) return null;
    if (expectedPurpose === 'portal_session' && claims.authTime !== Math.floor(caller.authTime)) {
      return null;
    }

    const jtiHash = await sha256Hex(`jti:${claims.jti}`);
    const revoked = await this.adapter.isTokenRevoked(jtiHash, claims.uid, claims.iat, nowMs);
    if (revoked) return null;

    if (expectedPurpose === 'portal_session') {
      const mfaRecord = await this.adapter.getMfaRecord(caller.uid);
      if (mfaRecord && claims.mfaVersion !== mfaRecord.mfaVersion) {
        return null;
      }
    }

    return claims;
  }

  async getStatus(
    caller: MfaCallerIdentity,
    sessionToken?: string | null,
    nowMs = Date.now(),
  ): Promise<MfaStatusResponse> {
    const [mfaRecord, recoveryRecord, verifyLimit] = await Promise.all([
      this.adapter.getMfaRecord(caller.uid),
      this.adapter.getRecoveryRecord(caller.uid),
      this.adapter.getRateLimit(await uidRateLimitKey('verify', caller.uid)),
    ]);

    const verifiedClaims = await this.validateSessionToken(
      sessionToken,
      caller,
      'portal_session',
      nowMs,
    );
    const verified = Boolean(verifiedClaims && verifiedClaims.mfaVerified === true);

    const remainingRecoveryCodes = recoveryRecord
      ? recoveryRecord.codes.filter((c) => c.usedAtMs === null).length
      : 0;

    const lockedUntil =
      verifyLimit?.lockedUntilMs && verifyLimit.lockedUntilMs > nowMs
        ? verifyLimit.lockedUntilMs
        : null;

    const pendingEnrollmentExpiresAt =
      mfaRecord?.pendingExpiresAtMs && mfaRecord.pendingExpiresAtMs > nowMs
        ? mfaRecord.pendingExpiresAtMs
        : null;

    return {
      enrolled: Boolean(mfaRecord?.enrolled && mfaRecord.secretCiphertext),
      verified,
      mfaRequired: this.config.mfaRequired,
      remainingRecoveryCodes,
      pendingEnrollmentExpiresAt,
      lockedUntil,
      role: caller.role,
    };
  }

  async startEnrollment(
    caller: MfaCallerIdentity,
    nowMs = Date.now(),
  ): Promise<{
    otpAuthUri: string;
    manualKey: string;
    issuer: string;
    accountLabel: string;
    expiresAt: number;
  }> {
    if (!caller.emailVerified) {
      throw new MfaServiceError({
        status: 403,
        code: 'EMAIL_VERIFICATION_REQUIRED',
        error: 'Verify your email address before setting up Google Authenticator.',
      });
    }

    await checkLocked(this.adapter, 'enroll', caller, nowMs);
    await incrementAttempt(this.adapter, 'enroll', caller, nowMs);

    const existing = await this.adapter.getMfaRecord(caller.uid);
    if (existing?.enrolled && existing.secretCiphertext) {
      throw new MfaServiceError({
        status: 409,
        code: 'MFA_ALREADY_ENROLLED',
        error: 'Google Authenticator is already enabled on this account. Use authenticator replacement instead.',
      });
    }

    const secretBase32 = generateTotpSecretBase32();
    const pendingSecretCiphertext = await encryptSecretAesGcm(
      secretBase32,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_pending'),
    );
    const expiresAt = nowMs + PENDING_ENROLLMENT_TTL_MS;

    const nextRecord: MfaUserRecord = {
      uid: caller.uid,
      email: normalizeEmail(caller.email),
      enrolled: false,
      secretCiphertext: null,
      pendingSecretCiphertext,
      pendingPurpose: 'enroll',
      pendingExpiresAtMs: expiresAt,
      lastVerifiedStep: existing?.lastVerifiedStep ?? null,
      mfaVersion: existing?.mfaVersion ?? 0,
      enrolledAtMs: null,
      updatedAtMs: nowMs,
    };
    await this.adapter.saveMfaRecord(nextRecord);
    await recordAudit(adapterOrSelf(this.adapter), caller, 'mfa_enroll_started', null, nowMs);

    const issuer = this.config.issuer ?? TOTP_ISSUER;
    const accountLabel = normalizeEmail(caller.email) || caller.uid;
    return {
      otpAuthUri: buildOtpAuthUri({ secretBase32, accountLabel, issuer }),
      manualKey: formatManualSecretKey(secretBase32),
      issuer,
      accountLabel,
      expiresAt,
    };
  }

  async confirmEnrollment(
    caller: MfaCallerIdentity,
    code: string,
    nowMs = Date.now(),
  ): Promise<{
    sessionToken: string;
    sessionExpiresAt: number;
    recoveryCodes: string[];
    remainingRecoveryCodes: number;
  }> {
    if (!caller.emailVerified) {
      throw new MfaServiceError({
        status: 403,
        code: 'EMAIL_VERIFICATION_REQUIRED',
        error: 'Verify your email address before activating Google Authenticator.',
      });
    }

    await checkLocked(this.adapter, 'verify', caller, nowMs);

    const record = await this.adapter.getMfaRecord(caller.uid);
    if (
      !record ||
      record.enrolled ||
      !record.pendingSecretCiphertext ||
      record.pendingPurpose !== 'enroll'
    ) {
      throw new MfaServiceError({
        status: 400,
        code: 'MFA_ENROLLMENT_NOT_STARTED',
        error: 'Start Google Authenticator setup first to generate a QR code.',
      });
    }

    if (!record.pendingExpiresAtMs || record.pendingExpiresAtMs <= nowMs) {
      throw new MfaServiceError({
        status: 400,
        code: 'MFA_ENROLLMENT_EXPIRED',
        error: 'Your setup session expired. Start setup again to generate a fresh QR code.',
      });
    }

    const secretBase32 = await decryptSecretAesGcm(
      record.pendingSecretCiphertext,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_pending'),
    );

    const check = verifyTotpCode({
      secretBase32,
      code,
      timestampMs: nowMs,
      lastVerifiedStep: record.lastVerifiedStep,
    });

    if (!check.valid || check.matchedStep === null) {
      await incrementAttempt(this.adapter, 'verify', caller, nowMs);
      await recordAudit(
        this.adapter,
        caller,
        check.reason === 'replay' ? 'mfa_replay_blocked' : 'mfa_verify_failed',
        `enroll:${check.reason}`,
        nowMs,
      );
      throw new MfaServiceError({
        status: 401,
        code: check.reason === 'replay' ? 'MFA_CODE_REPLAYED' : 'MFA_INVALID_CODE',
        error:
          check.reason === 'replay'
            ? 'That code was already used. Wait for the next 6-digit code in Google Authenticator.'
            : 'Invalid 6-digit code. Check your device clock and try the newest code in Google Authenticator.',
      });
    }

    const encryptedActive = await encryptSecretAesGcm(
      secretBase32,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_secret'),
    );
    const nextVersion = Math.max(1, record.mfaVersion + 1);

    await this.adapter.saveMfaRecord({
      uid: caller.uid,
      email: normalizeEmail(caller.email),
      enrolled: true,
      secretCiphertext: encryptedActive,
      pendingSecretCiphertext: null,
      pendingPurpose: null,
      pendingExpiresAtMs: null,
      lastVerifiedStep: check.matchedStep,
      mfaVersion: nextVersion,
      enrolledAtMs: nowMs,
      updatedAtMs: nowMs,
    });

    const { plainCodes, record: recoveryRecord } = await generateAndHashRecoveryCodes(
      caller.uid,
      nowMs,
    );
    await this.adapter.saveRecoveryRecord(recoveryRecord);
    await clearAttempts(this.adapter, 'verify', caller);
    await clearAttempts(this.adapter, 'enroll', caller);

    const { token, claims } = await createSignedSessionToken(
      {
        uid: caller.uid,
        email: caller.email,
        role: caller.role,
        purpose: 'portal_session',
        mfaVerified: true,
        mfaVersion: nextVersion,
        authTime: caller.authTime,
        iat: nowMs,
        ttlMs: SESSION_TTL_MS,
      },
      this.config.sessionSecret,
    );

    await this.adapter.stampUserMfaClaims(caller.uid, caller.authTime, claims.exp).catch(() => undefined);
    await recordAudit(this.adapter, caller, 'mfa_enroll_confirmed', `v=${nextVersion}`, nowMs);

    return {
      sessionToken: token,
      sessionExpiresAt: claims.exp,
      recoveryCodes: plainCodes,
      remainingRecoveryCodes: plainCodes.length,
    };
  }

  async verifyTotp(
    caller: MfaCallerIdentity,
    code: string,
    nowMs = Date.now(),
  ): Promise<{
    sessionToken: string;
    sessionExpiresAt: number;
    remainingRecoveryCodes: number;
  }> {
    if (!caller.emailVerified) {
      throw new MfaServiceError({
        status: 403,
        code: 'EMAIL_VERIFICATION_REQUIRED',
        error: 'Verify your email address before completing two-factor verification.',
      });
    }

    await checkLocked(this.adapter, 'verify', caller, nowMs);

    const record = await this.adapter.getMfaRecord(caller.uid);
    if (!record || !record.enrolled || !record.secretCiphertext) {
      throw new MfaServiceError({
        status: 400,
        code: 'MFA_NOT_ENROLLED',
        error: 'Google Authenticator is not set up on this account yet.',
      });
    }

    const secretBase32 = await decryptSecretAesGcm(
      record.secretCiphertext,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_secret'),
    );

    const check = verifyTotpCode({
      secretBase32,
      code,
      timestampMs: nowMs,
      lastVerifiedStep: record.lastVerifiedStep,
    });

    if (!check.valid || check.matchedStep === null) {
      await incrementAttempt(this.adapter, 'verify', caller, nowMs);
      await recordAudit(
        this.adapter,
        caller,
        check.reason === 'replay' ? 'mfa_replay_blocked' : 'mfa_verify_failed',
        `verify:${check.reason}`,
        nowMs,
      );
      throw new MfaServiceError({
        status: 401,
        code: check.reason === 'replay' ? 'MFA_CODE_REPLAYED' : 'MFA_INVALID_CODE',
        error:
          check.reason === 'replay'
            ? 'That code was already used. Wait for the next 6-digit code in Google Authenticator.'
            : 'Invalid 6-digit code. Check Google Authenticator and enter the newest code.',
      });
    }

    // Persist lastVerifiedStep immediately to prevent replay attacks across servers
    await this.adapter.saveMfaRecord({
      ...record,
      lastVerifiedStep: check.matchedStep,
      updatedAtMs: nowMs,
    });
    await clearAttempts(this.adapter, 'verify', caller);

    const recoveryRecord = await this.adapter.getRecoveryRecord(caller.uid);
    const remainingRecoveryCodes = recoveryRecord
      ? recoveryRecord.codes.filter((c) => c.usedAtMs === null).length
      : 0;

    // Issue a brand new session token (new jti) on every MFA verification to prevent session fixation
    const { token, claims } = await createSignedSessionToken(
      {
        uid: caller.uid,
        email: caller.email,
        role: caller.role,
        purpose: 'portal_session',
        mfaVerified: true,
        mfaVersion: record.mfaVersion,
        authTime: caller.authTime,
        iat: nowMs,
        ttlMs: SESSION_TTL_MS,
      },
      this.config.sessionSecret,
    );

    await this.adapter.stampUserMfaClaims(caller.uid, caller.authTime, claims.exp).catch(() => undefined);
    await recordAudit(this.adapter, caller, 'mfa_verify_success', null, nowMs);

    return {
      sessionToken: token,
      sessionExpiresAt: claims.exp,
      remainingRecoveryCodes,
    };
  }

  async verifyRecoveryCode(
    caller: MfaCallerIdentity,
    recoveryCode: string,
    nowMs = Date.now(),
  ): Promise<{
    recoveryToken: string;
    recoveryExpiresAt: number;
    remainingRecoveryCodes: number;
  }> {
    if (!caller.emailVerified) {
      throw new MfaServiceError({
        status: 403,
        code: 'EMAIL_VERIFICATION_REQUIRED',
        error: 'Verify your email address before using a recovery code.',
      });
    }

    await checkLocked(this.adapter, 'recovery', caller, nowMs);

    const mfaRecord = await this.adapter.getMfaRecord(caller.uid);
    const recoveryRecord = await this.adapter.getRecoveryRecord(caller.uid);
    if (!mfaRecord?.enrolled || !recoveryRecord) {
      await incrementAttempt(this.adapter, 'recovery', caller, nowMs);
      await recordAudit(this.adapter, caller, 'mfa_recovery_failed', 'not_enrolled', nowMs);
      throw new MfaServiceError({
        status: 401,
        code: 'INVALID_RECOVERY_CODE',
        error: 'Invalid or already used recovery code.',
      });
    }

    let matchedIndex = -1;
    for (let i = 0; i < recoveryRecord.codes.length; i++) {
      const entry = recoveryRecord.codes[i]!;
      if (entry.usedAtMs === null && (await verifyRecoveryCodePbkdf2(recoveryCode, entry.hash))) {
        matchedIndex = i;
        break;
      }
    }

    if (matchedIndex === -1) {
      await incrementAttempt(this.adapter, 'recovery', caller, nowMs);
      await recordAudit(this.adapter, caller, 'mfa_recovery_failed', 'mismatch', nowMs);
      throw new MfaServiceError({
        status: 401,
        code: 'INVALID_RECOVERY_CODE',
        error: 'Invalid or already used recovery code.',
      });
    }

    const updatedCodes = recoveryRecord.codes.map((entry, idx) =>
      idx === matchedIndex ? { hash: entry.hash, usedAtMs: nowMs } : entry,
    );
    await this.adapter.saveRecoveryRecord({
      ...recoveryRecord,
      codes: updatedCodes,
      updatedAtMs: nowMs,
    });
    await clearAttempts(this.adapter, 'recovery', caller);

    const remainingRecoveryCodes = updatedCodes.filter((c) => c.usedAtMs === null).length;

    const { token, claims } = await createSignedSessionToken(
      {
        uid: caller.uid,
        email: caller.email,
        role: caller.role,
        purpose: 'mfa_recovery',
        mfaVerified: false, // recovery token ONLY authorizes authenticator replacement, NOT privileged APIs!
        mfaVersion: mfaRecord.mfaVersion,
        authTime: caller.authTime,
        iat: nowMs,
        ttlMs: RECOVERY_TOKEN_TTL_MS,
      },
      this.config.sessionSecret,
    );

    await recordAudit(
      this.adapter,
      caller,
      'mfa_recovery_used',
      `remaining=${remainingRecoveryCodes}`,
      nowMs,
    );

    return {
      recoveryToken: token,
      recoveryExpiresAt: claims.exp,
      remainingRecoveryCodes,
    };
  }

  private async authorizeReplacement(
    caller: MfaCallerIdentity,
    sessionToken: string | null | undefined,
    recoveryToken: string | null | undefined,
    nowMs: number,
  ): Promise<{ mode: 'session' | 'recovery'; recoveryJtiHash: string | null; recoveryExpMs: number }> {
    const validSession = await this.validateSessionToken(
      sessionToken,
      caller,
      'portal_session',
      nowMs,
    );
    if (validSession && validSession.mfaVerified) {
      return { mode: 'session', recoveryJtiHash: null, recoveryExpMs: 0 };
    }

    const validRecovery = await this.validateSessionToken(
      recoveryToken,
      caller,
      'mfa_recovery',
      nowMs,
    );
    if (validRecovery) {
      return {
        mode: 'recovery',
        recoveryJtiHash: await sha256Hex(`jti:${validRecovery.jti}`),
        recoveryExpMs: validRecovery.exp,
      };
    }

    throw new MfaServiceError({
      status: 403,
      code: 'MFA_REAUTH_REQUIRED',
      error: 'Complete two-factor verification or submit a valid recovery code before replacing your authenticator.',
    });
  }

  async startAuthenticatorReplacement(
    caller: MfaCallerIdentity,
    auth: { sessionToken?: string | null; recoveryToken?: string | null },
    nowMs = Date.now(),
  ): Promise<{
    otpAuthUri: string;
    manualKey: string;
    issuer: string;
    accountLabel: string;
    expiresAt: number;
  }> {
    await checkLocked(this.adapter, 'replace', caller, nowMs);
    await this.authorizeReplacement(caller, auth.sessionToken, auth.recoveryToken, nowMs);
    await incrementAttempt(this.adapter, 'replace', caller, nowMs);

    const existing = await this.adapter.getMfaRecord(caller.uid);
    if (!existing?.enrolled) {
      throw new MfaServiceError({
        status: 400,
        code: 'MFA_NOT_ENROLLED',
        error: 'Google Authenticator is not enrolled yet. Use initial setup instead.',
      });
    }

    const secretBase32 = generateTotpSecretBase32();
    const pendingSecretCiphertext = await encryptSecretAesGcm(
      secretBase32,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_pending'),
    );
    const expiresAt = nowMs + PENDING_ENROLLMENT_TTL_MS;

    await this.adapter.saveMfaRecord({
      ...existing,
      pendingSecretCiphertext,
      pendingPurpose: 'replace',
      pendingExpiresAtMs: expiresAt,
      updatedAtMs: nowMs,
    });
    await recordAudit(this.adapter, caller, 'mfa_replace_started', null, nowMs);

    const issuer = this.config.issuer ?? TOTP_ISSUER;
    const accountLabel = normalizeEmail(caller.email) || caller.uid;
    return {
      otpAuthUri: buildOtpAuthUri({ secretBase32, accountLabel, issuer }),
      manualKey: formatManualSecretKey(secretBase32),
      issuer,
      accountLabel,
      expiresAt,
    };
  }

  async confirmAuthenticatorReplacement(
    caller: MfaCallerIdentity,
    code: string,
    auth: { sessionToken?: string | null; recoveryToken?: string | null },
    nowMs = Date.now(),
  ): Promise<{
    sessionToken: string;
    sessionExpiresAt: number;
    recoveryCodes: string[];
    remainingRecoveryCodes: number;
  }> {
    await checkLocked(this.adapter, 'verify', caller, nowMs);
    const authCtx = await this.authorizeReplacement(
      caller,
      auth.sessionToken,
      auth.recoveryToken,
      nowMs,
    );

    const record = await this.adapter.getMfaRecord(caller.uid);
    if (
      !record ||
      !record.pendingSecretCiphertext ||
      record.pendingPurpose !== 'replace' ||
      !record.pendingExpiresAtMs ||
      record.pendingExpiresAtMs <= nowMs
    ) {
      throw new MfaServiceError({
        status: 400,
        code: 'MFA_REPLACE_NOT_STARTED',
        error: 'Start authenticator replacement again to generate a fresh QR code.',
      });
    }

    const secretBase32 = await decryptSecretAesGcm(
      record.pendingSecretCiphertext,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_pending'),
    );

    const check = verifyTotpCode({
      secretBase32,
      code,
      timestampMs: nowMs,
      lastVerifiedStep: null,
    });
    if (!check.valid || check.matchedStep === null) {
      await incrementAttempt(this.adapter, 'verify', caller, nowMs);
      await recordAudit(this.adapter, caller, 'mfa_verify_failed', 'replace:invalid_code', nowMs);
      throw new MfaServiceError({
        status: 401,
        code: 'MFA_INVALID_CODE',
        error: 'Invalid 6-digit code from the new authenticator app.',
      });
    }

    const encryptedActive = await encryptSecretAesGcm(
      secretBase32,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_secret'),
    );
    const nextVersion = record.mfaVersion + 1;

    // Revoke recovery token so it is strictly single-use
    if (authCtx.recoveryJtiHash) {
      await this.adapter.revokeToken(authCtx.recoveryJtiHash, authCtx.recoveryExpMs);
    }

    // Revoke all prior sessions for this UID across every device/instance
    await this.adapter.revokeAllUserSessions(caller.uid, nowMs);

    await this.adapter.saveMfaRecord({
      uid: caller.uid,
      email: normalizeEmail(caller.email),
      enrolled: true,
      secretCiphertext: encryptedActive,
      pendingSecretCiphertext: null,
      pendingPurpose: null,
      pendingExpiresAtMs: null,
      lastVerifiedStep: check.matchedStep,
      mfaVersion: nextVersion,
      enrolledAtMs: record.enrolledAtMs ?? nowMs,
      updatedAtMs: nowMs,
    });

    const { plainCodes, record: recoveryRecord } = await generateAndHashRecoveryCodes(
      caller.uid,
      nowMs,
    );
    await this.adapter.saveRecoveryRecord(recoveryRecord);
    await clearAttempts(this.adapter, 'verify', caller);
    await clearAttempts(this.adapter, 'replace', caller);

    const { token, claims } = await createSignedSessionToken(
      {
        uid: caller.uid,
        email: caller.email,
        role: caller.role,
        purpose: 'portal_session',
        mfaVerified: true,
        mfaVersion: nextVersion,
        authTime: caller.authTime,
        iat: nowMs + 1, // ensure strictly newer than revocation cutoff
        ttlMs: SESSION_TTL_MS,
      },
      this.config.sessionSecret,
    );

    await this.adapter.stampUserMfaClaims(caller.uid, caller.authTime, claims.exp).catch(() => undefined);
    await recordAudit(
      this.adapter,
      caller,
      'mfa_replace_confirmed',
      `via=${authCtx.mode};v=${nextVersion}`,
      nowMs,
    );

    return {
      sessionToken: token,
      sessionExpiresAt: claims.exp,
      recoveryCodes: plainCodes,
      remainingRecoveryCodes: plainCodes.length,
    };
  }

  async regenerateRecoveryCodes(
    caller: MfaCallerIdentity,
    sessionToken: string | null | undefined,
    totpCode: string,
    nowMs = Date.now(),
  ): Promise<{ recoveryCodes: string[]; remainingRecoveryCodes: number }> {
    const validSession = await this.validateSessionToken(
      sessionToken,
      caller,
      'portal_session',
      nowMs,
    );
    if (!validSession || !validSession.mfaVerified) {
      throw new MfaServiceError({
        status: 403,
        code: 'MFA_REQUIRED',
        error: 'Complete two-factor verification before regenerating recovery codes.',
      });
    }

    await checkLocked(this.adapter, 'verify', caller, nowMs);

    const record = await this.adapter.getMfaRecord(caller.uid);
    if (!record?.enrolled || !record.secretCiphertext) {
      throw new MfaServiceError({
        status: 400,
        code: 'MFA_NOT_ENROLLED',
        error: 'Google Authenticator is not set up on this account.',
      });
    }

    const secretBase32 = await decryptSecretAesGcm(
      record.secretCiphertext,
      this.config.encryptionKey,
      secretAad(caller.uid, 'totp_secret'),
    );
    const check = verifyTotpCode({
      secretBase32,
      code: totpCode,
      timestampMs: nowMs,
      lastVerifiedStep: record.lastVerifiedStep,
    });
    if (!check.valid || check.matchedStep === null) {
      await incrementAttempt(this.adapter, 'verify', caller, nowMs);
      await recordAudit(
        this.adapter,
        caller,
        check.reason === 'replay' ? 'mfa_replay_blocked' : 'mfa_verify_failed',
        'regenerate_codes',
        nowMs,
      );
      throw new MfaServiceError({
        status: 401,
        code: check.reason === 'replay' ? 'MFA_CODE_REPLAYED' : 'MFA_INVALID_CODE',
        error:
          check.reason === 'replay'
            ? 'That code was already used. Wait for the next code in Google Authenticator.'
            : 'Invalid 6-digit code from Google Authenticator.',
      });
    }

    await this.adapter.saveMfaRecord({
      ...record,
      lastVerifiedStep: check.matchedStep,
      updatedAtMs: nowMs,
    });
    await clearAttempts(this.adapter, 'verify', caller);

    const { plainCodes, record: recoveryRecord } = await generateAndHashRecoveryCodes(
      caller.uid,
      nowMs,
    );
    await this.adapter.saveRecoveryRecord(recoveryRecord);
    await recordAudit(this.adapter, caller, 'mfa_recovery_regenerated', null, nowMs);

    return {
      recoveryCodes: plainCodes,
      remainingRecoveryCodes: plainCodes.length,
    };
  }

  async revokeSession(
    caller: Pick<MfaCallerIdentity, 'uid' | 'email' | 'authTime' | 'role' | 'ip' | 'userAgent'> | null,
    sessionToken: string | null | undefined,
    nowMs = Date.now(),
  ): Promise<void> {
    if (sessionToken) {
      const claims = await verifySignedSessionToken(sessionToken, this.config.sessionSecret, nowMs);
      if (claims) {
        const jtiHash = await sha256Hex(`jti:${claims.jti}`);
        await this.adapter.revokeToken(jtiHash, claims.exp);
      }
    }
    if (caller?.uid) {
      await this.adapter.revokeAllUserSessions(caller.uid, nowMs);
      await this.adapter.clearUserMfaClaims(caller.uid).catch(() => undefined);
      await recordAudit(
        this.adapter,
        { ...caller, emailVerified: true },
        'session_revoked',
        null,
        nowMs,
      );
    }
  }

  async listAuditLogs(limit = 50): Promise<MfaAuditLogEntry[]> {
    const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 200);
    return this.adapter.listAuditLogs(safeLimit);
  }
}

function adapterOrSelf(adapter: MfaPersistenceAdapter): MfaPersistenceAdapter {
  return adapter;
}
