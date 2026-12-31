export interface MfaEnrollmentSetup {
  otpAuthUri: string;
  manualKey: string;
  issuer: string;
  accountLabel: string;
  expiresAt: number;
}

export interface MfaVerifiedPayload {
  sessionToken: string;
  sessionExpiresAt: number;
  remainingRecoveryCodes: number;
  recoveryCodes?: string[];
}

export interface MfaRecoveryVerifiedPayload {
  recoveryToken: string;
  recoveryExpiresAt: number;
  remainingRecoveryCodes: number;
}

export interface MfaApiError {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
  lockedUntil?: number | null;
}

async function callMfaApi<T>(
  path: string,
  options: {
    method: 'GET' | 'POST';
    idToken: string;
    sessionToken?: string | null;
    recoveryToken?: string | null;
    body?: Record<string, unknown>;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.idToken}`,
  };
  if (options.sessionToken) {
    headers['X-Admin-Session'] = options.sessionToken;
  }
  if (options.recoveryToken) {
    headers['X-Mfa-Recovery-Token'] = options.recoveryToken;
  }
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const isJson = (res.headers.get('content-type') ?? '').toLowerCase().includes('application/json');
  const payload = isJson
    ? ((await res.json().catch(() => ({}))) as Record<string, unknown>)
    : {};

  if (!res.ok) {
    const err: MfaApiError = {
      status: res.status,
      code: typeof payload.code === 'string' ? payload.code : `http_${res.status}`,
      message:
        typeof payload.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : 'Two-factor verification service could not complete this request.',
      retryAfterSeconds:
        typeof payload.retryAfterSeconds === 'number' ? payload.retryAfterSeconds : undefined,
      lockedUntil:
        typeof payload.lockedUntil === 'number' || payload.lockedUntil === null
          ? (payload.lockedUntil as number | null)
          : undefined,
    };
    throw err;
  }

  return payload as T;
}

export function startMfaEnrollmentApi(idToken: string): Promise<MfaEnrollmentSetup> {
  return callMfaApi<MfaEnrollmentSetup>('/api/mfa/enroll/start', {
    method: 'POST',
    idToken,
  });
}

export function confirmMfaEnrollmentApi(
  idToken: string,
  code: string,
): Promise<MfaVerifiedPayload & { recoveryCodes: string[] }> {
  return callMfaApi<MfaVerifiedPayload & { recoveryCodes: string[] }>('/api/mfa/enroll/confirm', {
    method: 'POST',
    idToken,
    body: { code },
  });
}

export function verifyMfaCodeApi(idToken: string, code: string): Promise<MfaVerifiedPayload> {
  return callMfaApi<MfaVerifiedPayload>('/api/mfa/verify', {
    method: 'POST',
    idToken,
    body: { code },
  });
}

export function verifyRecoveryCodeApi(
  idToken: string,
  recoveryCode: string,
): Promise<MfaRecoveryVerifiedPayload> {
  return callMfaApi<MfaRecoveryVerifiedPayload>('/api/mfa/recovery/verify', {
    method: 'POST',
    idToken,
    body: { recoveryCode },
  });
}

export function startAuthenticatorReplaceApi(
  idToken: string,
  auth: { sessionToken?: string | null; recoveryToken?: string | null },
): Promise<MfaEnrollmentSetup> {
  return callMfaApi<MfaEnrollmentSetup>('/api/mfa/replace/start', {
    method: 'POST',
    idToken,
    sessionToken: auth.sessionToken,
    recoveryToken: auth.recoveryToken,
  });
}

export function confirmAuthenticatorReplaceApi(
  idToken: string,
  code: string,
  auth: { sessionToken?: string | null; recoveryToken?: string | null },
): Promise<MfaVerifiedPayload & { recoveryCodes: string[] }> {
  return callMfaApi<MfaVerifiedPayload & { recoveryCodes: string[] }>('/api/mfa/replace/confirm', {
    method: 'POST',
    idToken,
    sessionToken: auth.sessionToken,
    recoveryToken: auth.recoveryToken,
    body: { code },
  });
}

export function regenerateRecoveryCodesApi(
  idToken: string,
  sessionToken: string,
  code: string,
): Promise<{ recoveryCodes: string[]; remainingRecoveryCodes: number }> {
  return callMfaApi<{ recoveryCodes: string[]; remainingRecoveryCodes: number }>(
    '/api/mfa/recovery/regenerate',
    {
      method: 'POST',
      idToken,
      sessionToken,
      body: { code },
    },
  );
}
