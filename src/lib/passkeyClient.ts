import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import type { PublicPasskeySummary } from '../utils/passkeySecurity';

export interface PasskeyAuthResult {
  verified: true;
  uid: string;
  email: string;
  role: 'superadmin' | 'staff';
  adminSessionToken: string;
  sessionExpiresAt: number;
  customToken: string | null;
  credentialLabel: string;
}

export class PasskeyClientError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code = 'PASSKEY_ERROR', status?: number) {
    super(message);
    this.name = 'PasskeyClientError';
    this.code = code;
    this.status = status;
  }
}

export function isPasskeySupportedInBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return browserSupportsWebAuthn() && typeof window.PublicKeyCredential !== 'undefined';
  } catch {
    return false;
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const isJson = (res.headers.get('content-type') ?? '').toLowerCase().includes('application/json');
  const payload = isJson
    ? ((await res.json().catch(() => ({}))) as Record<string, unknown>)
    : {};

  if (!res.ok) {
    const msg =
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : 'Passkey request could not be completed.';
    const code = typeof payload.code === 'string' ? payload.code : `http_${res.status}`;
    throw new PasskeyClientError(msg, code, res.status);
  }
  return payload as T;
}

function mapWebAuthnBrowserError(err: unknown, fallback: string): PasskeyClientError {
  if (err instanceof PasskeyClientError) return err;
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name ?? '')
      : '';
  if (name === 'NotAllowedError') {
    return new PasskeyClientError('Passkey prompt was cancelled or timed out.', 'CANCELLED');
  }
  if (name === 'InvalidStateError') {
    return new PasskeyClientError('This passkey is already registered on your device.', 'ALREADY_EXISTS');
  }
  if (name === 'SecurityError') {
    return new PasskeyClientError('Passkeys require a trusted HTTPS domain or localhost.', 'SECURITY_ERROR');
  }
  if (name === 'NotSupportedError') {
    return new PasskeyClientError('This browser or device does not support passkeys.', 'NOT_SUPPORTED');
  }
  return new PasskeyClientError(fallback, 'PASSKEY_ERROR');
}

export async function listPasskeysApi(idToken: string): Promise<PublicPasskeySummary[]> {
  const res = await fetch('/api/passkey/credentials', {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await parseJsonResponse<{ credentials: PublicPasskeySummary[] }>(res);
  return Array.isArray(data.credentials) ? data.credentials : [];
}

export async function registerPasskeyWithDevice(
  idToken: string,
  label?: string,
): Promise<PublicPasskeySummary> {
  if (!isPasskeySupportedInBrowser()) {
    throw new PasskeyClientError('Passkeys are not supported on this browser or device.', 'NOT_SUPPORTED');
  }

  try {
    const optsRes = await fetch('/api/passkey/register/options', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ label: label?.trim() || undefined }),
    });
    const { challengeId, options } = await parseJsonResponse<{
      challengeId: string;
      options: PublicKeyCredentialCreationOptionsJSON;
    }>(optsRes);

    const attestation = await startRegistration({ optionsJSON: options });

    const verifyRes = await fetch('/api/passkey/register/verify', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        challengeId,
        label: label?.trim() || undefined,
        response: attestation,
      }),
    });
    const verified = await parseJsonResponse<{ credential: PublicPasskeySummary }>(verifyRes);
    return verified.credential;
  } catch (err) {
    throw mapWebAuthnBrowserError(err, 'Could not register your passkey. Please try again.');
  }
}

export async function deletePasskeyApi(idToken: string, credentialId: string): Promise<void> {
  const res = await fetch(`/api/passkey/credentials/${encodeURIComponent(credentialId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  await parseJsonResponse<{ ok: true }>(res);
}

export async function authenticateWithPasskeyApi(email?: string): Promise<PasskeyAuthResult> {
  if (!isPasskeySupportedInBrowser()) {
    throw new PasskeyClientError('Passkeys are not supported on this browser or device.', 'NOT_SUPPORTED');
  }

  try {
    const optsRes = await fetch('/api/passkey/auth/options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email?.trim() || undefined }),
    });
    const { challengeId, options } = await parseJsonResponse<{
      challengeId: string;
      options: PublicKeyCredentialRequestOptionsJSON;
    }>(optsRes);

    const assertion = await startAuthentication({ optionsJSON: options });

    const verifyRes = await fetch('/api/passkey/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId,
        response: assertion,
      }),
    });
    return await parseJsonResponse<PasskeyAuthResult>(verifyRes);
  } catch (err) {
    throw mapWebAuthnBrowserError(err, 'Passkey sign-in failed. Use Google Sign-In instead.');
  }
}
