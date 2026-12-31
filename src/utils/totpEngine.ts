import * as OTPAuth from 'otpauth';

export const TOTP_ISSUER = 'VSG Connect';
export const TOTP_ALGORITHM = 'SHA1';
export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_WINDOW_STEPS = 1; // accepts previous, current, next 30s step (with strict replay guard)
export const TOTP_SECRET_BYTES = 20; // 160-bit CSPRNG secret (RFC 6238 / Google Authenticator standard)

const ENCRYPTED_PREFIX = 'v1';

function getCrypto(): Crypto {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this runtime.');
  }
  return globalThis.crypto;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim();
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    out[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return out;
}

/**
 * Parses a 32-byte AES-256 encryption key encoded as 64 hex chars or base64/base64url.
 * Returns null if missing or not strictly 32 bytes.
 */
export function parseEncryptionKey(rawKey: string | undefined | null): Uint8Array | null {
  const trimmed = (rawKey ?? '').trim();
  if (!trimmed) return null;

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return hexToBytes(trimmed);
  }

  try {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '==='.slice((normalized.length + 3) % 4);
    const binary = atob(padded);
    if (binary.length !== 32) return null;
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Generates a fresh 160-bit Base32 TOTP secret using the runtime's CSPRNG.
 */
export function generateTotpSecretBase32(): string {
  const randomBytes = new Uint8Array(TOTP_SECRET_BYTES);
  getCrypto().getRandomValues(randomBytes);
  const secret = new OTPAuth.Secret({ buffer: randomBytes.buffer as ArrayBuffer });
  return secret.base32;
}

/**
 * Formats a Base32 setup key in readable 4-character groups for manual entry.
 */
export function formatManualSecretKey(secretBase32: string): string {
  const clean = secretBase32.replace(/\s+/g, '').toUpperCase();
  return clean.replace(/(.{4})(?=.)/g, '$1 ');
}

function createTotpInstance(params: {
  secretBase32: string;
  accountLabel: string;
  issuer?: string;
}): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: params.issuer ?? TOTP_ISSUER,
    label: params.accountLabel,
    algorithm: TOTP_ALGORITHM,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    secret: OTPAuth.Secret.fromBase32(params.secretBase32.replace(/\s+/g, '').toUpperCase()),
  });
}

/**
 * Generates a standard RFC 6238 otpauth:// provisioning URI compatible with Google Authenticator.
 */
export function buildOtpAuthUri(params: {
  secretBase32: string;
  accountLabel: string;
  issuer?: string;
}): string {
  const totp = createTotpInstance(params);
  return totp.toString();
}

/**
 * Generates the current 6-digit code for a given Base32 secret & timestamp (used in tests).
 */
export function generateTotpCode(secretBase32: string, timestampMs = Date.now()): string {
  const totp = createTotpInstance({ secretBase32, accountLabel: 'verify' });
  return totp.generate({ timestamp: timestampMs });
}

export function getTotpStep(timestampMs = Date.now()): number {
  return Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS);
}

export interface TotpVerifyResult {
  valid: boolean;
  matchedStep: number | null;
  reason: 'ok' | 'invalid_format' | 'invalid_code' | 'replay';
}

/**
 * Verifies a 6-digit Google Authenticator TOTP code on the server.
 * Blocks replay attacks by rejecting any matched 30-second step <= lastVerifiedStep.
 */
export function verifyTotpCode(params: {
  secretBase32: string;
  code: string;
  timestampMs?: number;
  windowSteps?: number;
  lastVerifiedStep?: number | null;
}): TotpVerifyResult {
  const cleanCode = String(params.code ?? '').replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { valid: false, matchedStep: null, reason: 'invalid_format' };
  }

  const timestampMs = params.timestampMs ?? Date.now();
  const windowSteps = params.windowSteps ?? TOTP_WINDOW_STEPS;
  const totp = createTotpInstance({ secretBase32: params.secretBase32, accountLabel: 'verify' });
  const delta = totp.validate({
    token: cleanCode,
    timestamp: timestampMs,
    window: windowSteps,
  });

  if (delta === null) {
    return { valid: false, matchedStep: null, reason: 'invalid_code' };
  }

  const matchedStep = getTotpStep(timestampMs) + delta;
  if (
    typeof params.lastVerifiedStep === 'number' &&
    Number.isFinite(params.lastVerifiedStep) &&
    matchedStep <= params.lastVerifiedStep
  ) {
    return { valid: false, matchedStep, reason: 'replay' };
  }

  return { valid: true, matchedStep, reason: 'ok' };
}

/**
 * Encrypts a TOTP secret at rest using AES-256-GCM bound to AAD (e.g. `${uid}:totp_secret`).
 * Format: `v1:<iv_b64url>:<ciphertext_and_tag_b64url>`
 */
export async function encryptSecretAesGcm(
  plaintext: string,
  keyBytes: Uint8Array,
  aad: string,
): Promise<string> {
  if (keyBytes.byteLength !== 32) {
    throw new Error('AES-256-GCM encryption key must be exactly 32 bytes.');
  }
  const cryptoApi = getCrypto();
  const iv = new Uint8Array(12);
  cryptoApi.getRandomValues(iv);

  const cryptoKey = await cryptoApi.subtle.importKey(
    'raw',
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );

  const encoder = new TextEncoder();
  const encrypted = await cryptoApi.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encoder.encode(aad),
      tagLength: 128,
    },
    cryptoKey,
    encoder.encode(plaintext),
  );

  return `${ENCRYPTED_PREFIX}:${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

/**
 * Decrypts a TOTP secret encrypted with encryptSecretAesGcm using the same 32-byte key and AAD.
 */
export async function decryptSecretAesGcm(
  payload: string,
  keyBytes: Uint8Array,
  aad: string,
): Promise<string> {
  if (keyBytes.byteLength !== 32) {
    throw new Error('AES-256-GCM decryption key must be exactly 32 bytes.');
  }
  const parts = String(payload ?? '').split(':');
  if (parts.length !== 3 || parts[0] !== ENCRYPTED_PREFIX || !parts[1] || !parts[2]) {
    throw new Error('Invalid encrypted secret envelope.');
  }
  const iv = base64UrlToBytes(parts[1]);
  const ciphertext = base64UrlToBytes(parts[2]);
  if (iv.byteLength !== 12 || ciphertext.byteLength < 17) {
    throw new Error('Corrupted encrypted secret envelope.');
  }

  const cryptoApi = getCrypto();
  const cryptoKey = await cryptoApi.subtle.importKey(
    'raw',
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['decrypt'],
  );

  const encoder = new TextEncoder();
  const decrypted = await cryptoApi.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer,
      additionalData: encoder.encode(aad),
      tagLength: 128,
    },
    cryptoKey,
    ciphertext.buffer.slice(ciphertext.byteOffset, ciphertext.byteOffset + ciphertext.byteLength) as ArrayBuffer,
  );

  return new TextDecoder().decode(decrypted);
}
