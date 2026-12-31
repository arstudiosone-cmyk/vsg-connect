import { base64UrlToBytes, bytesToBase64Url } from './totpEngine.ts';

export const PRIMARY_OWNER_ALLOWLIST = [
  'arstudiosone@gmail.com',
  'visitshaviyanigoidhoomv@gmail.com',
] as const;

export const PRIMARY_OWNER_EMAIL = PRIMARY_OWNER_ALLOWLIST[0];
export const SESSION_TTL_MS = 1000 * 60 * 60; // 1 hour short-lived verified session
export const MAX_ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 8; // hard ceiling: 8 hours
export const RECOVERY_TOKEN_TTL_MS = 1000 * 60 * 10; // 10 minutes single-use recovery window
export const PENDING_ENROLLMENT_TTL_MS = 1000 * 60 * 15; // 15 minutes
export const RECOVERY_CODE_COUNT = 8;
export const PBKDF2_ITERATIONS = 100_000; // Cloudflare Workers Web Crypto compatible high-cost PBKDF2-SHA256

const RECOVERY_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getCrypto(): Crypto {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this runtime.');
  }
  return globalThis.crypto;
}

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

export function isMfaEnforced(env: {
  nodeEnv?: string;
  requireMfa?: string | undefined;
}): boolean {
  const flag = (env.requireMfa ?? '').trim().toLowerCase();
  if (flag === 'true' || flag === '1') return true;
  if (flag === 'false' || flag === '0') return false;
  // Temporary rollout pause: MFA remains implemented but is not enforced by default.
  return false;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = new Uint8Array(await getCrypto().subtle.digest('SHA-256', data));
  let out = '';
  for (let i = 0; i < hash.length; i++) {
    out += hash[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

export function randomUuid(): string {
  const cryptoApi = getCrypto();
  if (typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  cryptoApi.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function importHmacKey(secretBytes: Uint8Array, usage: KeyUsage[]): Promise<CryptoKey> {
  if (secretBytes.byteLength < 32) {
    throw new Error('Session signing secret must be at least 32 bytes.');
  }
  return getCrypto().subtle.importKey(
    'raw',
    secretBytes.buffer.slice(secretBytes.byteOffset, secretBytes.byteOffset + secretBytes.byteLength) as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usage,
  );
}

export type SessionRole = 'superadmin' | 'staff' | 'business' | 'resident';

export interface SignedSessionClaims {
  uid: string;
  email: string;
  role: SessionRole;
  purpose: 'portal_session' | 'mfa_recovery';
  mfaVerified: boolean;
  mfaVersion: number;
  authTime: number;
  jti: string;
  iat: number;
  exp: number;
}

export async function createSignedSessionToken(
  input: {
    uid: string;
    email: string;
    role: SessionRole;
    purpose?: 'portal_session' | 'mfa_recovery';
    mfaVerified: boolean;
    mfaVersion: number;
    authTime: number;
    ttlMs?: number;
    jti?: string;
    iat?: number;
  },
  secretBytes: Uint8Array,
): Promise<{ token: string; claims: SignedSessionClaims }> {
  const nowMs = input.iat ?? Date.now();
  const purpose = input.purpose ?? 'portal_session';
  const maxTtl = purpose === 'mfa_recovery' ? RECOVERY_TOKEN_TTL_MS : MAX_ADMIN_SESSION_TTL_MS;
  const defaultTtl = purpose === 'mfa_recovery' ? RECOVERY_TOKEN_TTL_MS : SESSION_TTL_MS;
  const safeTtl = Math.min(Math.max(input.ttlMs ?? defaultTtl, 60_000), maxTtl);

  const claims: SignedSessionClaims = {
    uid: input.uid,
    email: normalizeEmail(input.email),
    role: input.role,
    purpose,
    mfaVerified: input.mfaVerified === true,
    mfaVersion: Number.isInteger(input.mfaVersion) && input.mfaVersion >= 0 ? input.mfaVersion : 0,
    authTime: Number.isFinite(input.authTime) ? Math.floor(input.authTime) : 0,
    jti: input.jti ?? randomUuid(),
    iat: nowMs,
    exp: nowMs + safeTtl,
  };

  const encoder = new TextEncoder();
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(claims)));
  const key = await importHmacKey(secretBytes, ['sign']);
  const sigBuf = await getCrypto().subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return { token: `${payloadB64}.${sigB64}`, claims };
}

export async function verifySignedSessionToken(
  token: string | undefined | null,
  secretBytes: Uint8Array,
  nowMs = Date.now(),
  expectedPurpose?: 'portal_session' | 'mfa_recovery',
): Promise<SignedSessionClaims | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const encoder = new TextEncoder();
    const key = await importHmacKey(secretBytes, ['verify']);
    const actualSig = base64UrlToBytes(sigB64);
    const sigOk = await getCrypto().subtle.verify(
      'HMAC',
      key,
      actualSig.buffer.slice(actualSig.byteOffset, actualSig.byteOffset + actualSig.byteLength) as ArrayBuffer,
      encoder.encode(payloadB64),
    );
    if (!sigOk) {
      return null;
    }

    const parsed = JSON.parse(
      new TextDecoder().decode(base64UrlToBytes(payloadB64)),
    ) as Partial<SignedSessionClaims>;

    if (
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.email !== 'string' ||
      !parsed.email ||
      (parsed.role !== 'superadmin' &&
        parsed.role !== 'staff' &&
        parsed.role !== 'business' &&
        parsed.role !== 'resident') ||
      (parsed.purpose !== 'portal_session' && parsed.purpose !== 'mfa_recovery') ||
      typeof parsed.mfaVerified !== 'boolean' ||
      typeof parsed.mfaVersion !== 'number' ||
      !Number.isInteger(parsed.mfaVersion) ||
      parsed.mfaVersion < 0 ||
      typeof parsed.authTime !== 'number' ||
      !Number.isFinite(parsed.authTime) ||
      typeof parsed.jti !== 'string' ||
      !parsed.jti ||
      typeof parsed.iat !== 'number' ||
      !Number.isFinite(parsed.iat) ||
      parsed.iat > nowMs + 60_000 ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= nowMs
    ) {
      return null;
    }

    if (expectedPurpose && parsed.purpose !== expectedPurpose) {
      return null;
    }

    return {
      uid: parsed.uid,
      email: normalizeEmail(parsed.email),
      role: parsed.role,
      purpose: parsed.purpose,
      mfaVerified: parsed.mfaVerified,
      mfaVersion: parsed.mfaVersion,
      authTime: parsed.authTime,
      jti: parsed.jti,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function normalizeRecoveryCode(code: string): string {
  return String(code ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Generates unique single-use recovery codes (XXXX-XXXX-XXXX) using CSPRNG.
 */
export function generateSecureRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const safeCount = Math.min(Math.max(Math.floor(count), 1), 16);
  const codes = new Set<string>();
  const cryptoApi = getCrypto();

  while (codes.size < safeCount) {
    let raw = '';
    while (raw.length < 12) {
      const buf = new Uint8Array(16);
      cryptoApi.getRandomValues(buf);
      for (let i = 0; i < buf.length && raw.length < 12; i++) {
        const b = buf[i]!;
        // Rejection sampling to avoid modulo bias (256 % 32 === 0 so every byte maps uniformly)
        if (b < 256) {
          raw += RECOVERY_CODE_ALPHABET[b % RECOVERY_CODE_ALPHABET.length]!;
        }
      }
    }
    codes.add(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }

  return Array.from(codes);
}

/**
 * Hashes a recovery code with salted PBKDF2-SHA256 (Web Crypto compatible across Node & Cloudflare Workers).
 * Format: `pbkdf2_sha256$<iterations>$<salt_hex>$<hash_hex>`
 */
export async function hashRecoveryCodePbkdf2(code: string): Promise<string> {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length < 8) {
    throw new Error('Recovery code is too short to hash.');
  }
  const cryptoApi = getCrypto();
  const salt = new Uint8Array(16);
  cryptoApi.getRandomValues(salt);

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(normalized),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );

  const derived = new Uint8Array(
    await cryptoApi.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt,
        iterations: PBKDF2_ITERATIONS,
      },
      keyMaterial,
      256,
    ),
  );

  const saltHex = Array.from(salt, (b) => b.toString(16).padStart(2, '0')).join('');
  const hashHex = Array.from(derived, (b) => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

/**
 * Verifies a plaintext recovery code against a salted PBKDF2-SHA256 hash in constant time.
 */
export async function verifyRecoveryCodePbkdf2(code: string, storedHash: string): Promise<boolean> {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length < 8 || typeof storedHash !== 'string') return false;

  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;

  const iterations = Number(parts[1]);
  const saltHex = parts[2] ?? '';
  const expectedHex = parts[3] ?? '';
  if (
    !Number.isInteger(iterations) ||
    iterations < 50_000 ||
    iterations > 1_000_000 ||
    !/^[0-9a-f]{32}$/i.test(saltHex) ||
    !/^[0-9a-f]{64}$/i.test(expectedHex)
  ) {
    return false;
  }

  try {
    const salt = new Uint8Array(16);
    for (let i = 0; i < 16; i++) {
      salt[i] = parseInt(saltHex.slice(i * 2, i * 2 + 2), 16);
    }
    const expected = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      expected[i] = parseInt(expectedHex.slice(i * 2, i * 2 + 2), 16);
    }

    const cryptoApi = getCrypto();
    const keyMaterial = await cryptoApi.subtle.importKey(
      'raw',
      new TextEncoder().encode(normalized),
      { name: 'PBKDF2' },
      false,
      ['deriveBits'],
    );

    const derived = new Uint8Array(
      await cryptoApi.subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt,
          iterations,
        },
        keyMaterial,
        256,
      ),
    );

    return timingSafeEqualBytes(derived, expected);
  } catch {
    return false;
  }
}

export interface RateLimitPolicy {
  name: string;
  maxAttempts: number;
  windowMs: number;
  lockoutMs: number;
}

export const MFA_RATE_LIMIT_POLICIES: Record<'verify' | 'recovery' | 'enroll' | 'replace', RateLimitPolicy> = {
  verify: {
    name: 'mfa_verify',
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    lockoutMs: 15 * 60 * 1000,
  },
  recovery: {
    name: 'mfa_recovery',
    maxAttempts: 5,
    windowMs: 30 * 60 * 1000,
    lockoutMs: 30 * 60 * 1000,
  },
  enroll: {
    name: 'mfa_enroll',
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
    lockoutMs: 15 * 60 * 1000,
  },
  replace: {
    name: 'mfa_replace',
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    lockoutMs: 30 * 60 * 1000,
  },
};

export interface RateLimitState {
  attempts: number;
  windowStartMs: number;
  lockedUntilMs: number | null;
  updatedAtMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  lockedUntilMs: number | null;
  retryAfterSeconds: number;
  remainingAttempts: number;
}

export function evaluateRateLimitStatus(
  state: RateLimitState | null,
  policy: RateLimitPolicy,
  nowMs = Date.now(),
): RateLimitDecision {
  if (!state) {
    return {
      allowed: true,
      lockedUntilMs: null,
      retryAfterSeconds: 0,
      remainingAttempts: policy.maxAttempts,
    };
  }

  if (state.lockedUntilMs && state.lockedUntilMs > nowMs) {
    return {
      allowed: false,
      lockedUntilMs: state.lockedUntilMs,
      retryAfterSeconds: Math.max(1, Math.ceil((state.lockedUntilMs - nowMs) / 1000)),
      remainingAttempts: 0,
    };
  }

  if (nowMs - state.windowStartMs >= policy.windowMs) {
    return {
      allowed: true,
      lockedUntilMs: null,
      retryAfterSeconds: 0,
      remainingAttempts: policy.maxAttempts,
    };
  }

  const remaining = Math.max(0, policy.maxAttempts - state.attempts);
  if (remaining === 0) {
    const lockedUntil = state.windowStartMs + policy.lockoutMs;
    if (lockedUntil > nowMs) {
      return {
        allowed: false,
        lockedUntilMs: lockedUntil,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil - nowMs) / 1000)),
        remainingAttempts: 0,
      };
    }
  }

  return {
    allowed: true,
    lockedUntilMs: null,
    retryAfterSeconds: 0,
    remainingAttempts: remaining,
  };
}

export function computeNextRateLimitState(
  current: RateLimitState | null,
  policy: RateLimitPolicy,
  nowMs = Date.now(),
): { nextState: RateLimitState; decision: RateLimitDecision } {
  const windowExpired = !current || nowMs - current.windowStartMs >= policy.windowMs;
  const lockoutExpired = Boolean(current?.lockedUntilMs && current.lockedUntilMs <= nowMs);

  const attempts = windowExpired || lockoutExpired ? 1 : (current?.attempts ?? 0) + 1;
  const windowStartMs = windowExpired || lockoutExpired ? nowMs : current!.windowStartMs;
  const lockedUntilMs = attempts >= policy.maxAttempts ? nowMs + policy.lockoutMs : null;

  const nextState: RateLimitState = {
    attempts,
    windowStartMs,
    lockedUntilMs,
    updatedAtMs: nowMs,
  };

  return {
    nextState,
    decision: {
      allowed: lockedUntilMs === null,
      lockedUntilMs,
      retryAfterSeconds: lockedUntilMs ? Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)) : 0,
      remainingAttempts: Math.max(0, policy.maxAttempts - attempts),
    },
  };
}

export function isAllowedOriginWeb(params: {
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

export function parseSessionSecret(raw: string | undefined | null): Uint8Array | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const bytes = new TextEncoder().encode(trimmed);
  return bytes.byteLength >= 32 ? bytes : null;
}
