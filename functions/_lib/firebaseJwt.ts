import { base64UrlToBytes } from '../../src/utils/totpEngine.ts';

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface JwkRecord extends JsonWebKey {
  kid?: string;
}

interface JwksCache {
  keys: JwkRecord[];
  expiresAtMs: number;
}

let cachedJwks: JwksCache | null = null;

async function fetchFirebaseJwks(nowMs = Date.now()): Promise<JwkRecord[]> {
  if (cachedJwks && cachedJwks.expiresAtMs > nowMs && cachedJwks.keys.length > 0) {
    return cachedJwks.keys;
  }

  const res = await fetch(FIREBASE_JWKS_URL, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error('Unable to fetch Firebase public signing keys.');
  }

  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch ? Math.min(Math.max(Number(maxAgeMatch[1]), 60), 3600) : 600;

  const payload = (await res.json()) as { keys?: JwkRecord[] };
  const keys = Array.isArray(payload.keys) ? payload.keys : [];
  cachedJwks = {
    keys,
    expiresAtMs: nowMs + maxAgeSeconds * 1000,
  };
  return keys;
}

export interface VerifiedFirebaseIdToken {
  uid: string;
  email: string;
  email_verified: boolean;
  auth_time: number;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
}

export async function verifyFirebaseIdTokenWeb(
  idToken: string,
  expectedProjectId: string,
  nowMs = Date.now(),
): Promise<{ decoded: VerifiedFirebaseIdToken | null; errorCode?: 'TOKEN_PROJECT_MISMATCH' | 'INVALID_TOKEN' }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(headerB64))) as {
      alg?: string;
      kid?: string;
    };
    payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64))) as Record<
      string,
      unknown
    >;
  } catch {
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }

  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  if (aud !== expectedProjectId) {
    return { decoded: null, errorCode: 'TOKEN_PROJECT_MISMATCH' };
  }

  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  if (iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }

  const nowSeconds = Math.floor(nowMs / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  const sub = typeof payload.sub === 'string' ? payload.sub : '';

  if (
    !sub ||
    sub.length > 128 ||
    !Number.isFinite(exp) ||
    exp <= nowSeconds - 30 ||
    !Number.isFinite(iat) ||
    iat > nowSeconds + 60 ||
    !Number.isFinite(authTime) ||
    authTime > nowSeconds + 60
  ) {
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }

  try {
    const keys = await fetchFirebaseJwks(nowMs);
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      return { decoded: null, errorCode: 'INVALID_TOKEN' };
    }

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const sigBytes = base64UrlToBytes(sigB64);
    const dataBytes = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      dataBytes,
    );
    if (!valid) {
      return { decoded: null, errorCode: 'INVALID_TOKEN' };
    }
  } catch {
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }

  return {
    decoded: {
      uid: sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      email_verified: payload.email_verified === true,
      auth_time: authTime,
      aud,
      iss,
      exp,
      iat,
    },
  };
}
