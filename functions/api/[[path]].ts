import { getPortalRouteConfig } from '../../src/utils/adminRoute.ts';
import {
  isAllowedOriginWeb,
  isMfaEnforced,
  isVerifiedPrimaryOwnerClaims,
  normalizeEmail,
  parseSessionSecret,
} from '../../src/utils/mfaSecurity.ts';
import {
  MfaService,
  MfaServiceError,
  type MfaCallerIdentity,
} from '../../src/utils/mfaService.ts';
import { parseEncryptionKey } from '../../src/utils/totpEngine.ts';
import {
  mfaCodeApiSchema,
  mfaRecoveryCodeApiSchema,
  notificationSendApiSchema,
} from '../../src/utils/validationSchemas.ts';
import { verifyFirebaseIdTokenWeb } from '../_lib/firebaseJwt.ts';
import {
  FirestoreRestMfaAdapter,
  type ServiceAccountCredentials,
} from '../_lib/firestoreRestAdapter.ts';

interface CloudflareEnv {
  SESSION_SECRET?: string;
  MFA_ENCRYPTION_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DATABASE_ID?: string;
  REQUIRE_MFA?: string;
  APP_URL?: string;
  ADMIN_BASE_PATH?: string;
  STAFF_BASE_PATH?: string;
  VITE_ADMIN_BASE_PATH?: string;
  VITE_STAFF_BASE_PATH?: string;
  VITE_FIREBASE_VAPID_KEY?: string;
  FCM_SENDER_ENABLED?: string;
}

interface PagesContext {
  request: Request;
  env: CloudflareEnv;
  params: { path?: string[] | string };
}

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function json(body: Record<string, unknown>, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      ...(extraHeaders ?? {}),
    },
  });
}

function parseServiceAccount(raw?: string): ServiceAccountCredentials | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<ServiceAccountCredentials>;
    if (
      typeof parsed.project_id === 'string' &&
      parsed.project_id.trim() &&
      typeof parsed.client_email === 'string' &&
      parsed.client_email.trim() &&
      typeof parsed.private_key === 'string' &&
      parsed.private_key.includes('PRIVATE KEY')
    ) {
      return {
        project_id: parsed.project_id.trim(),
        client_email: parsed.client_email.trim(),
        private_key: parsed.private_key,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function extractBearer(request: Request): string | null {
  const raw = request.headers.get('authorization');
  if (!raw || !raw.startsWith('Bearer ')) return null;
  const tok = raw.slice('Bearer '.length).trim();
  return tok.length > 0 && tok.length <= 4096 ? tok : null;
}

function extractHeader(request: Request, name: string): string | null {
  const val = request.headers.get(name)?.trim();
  return val ? val : null;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (!text || text.length > 64 * 1024) return null;
    const parsed = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function handleError(err: unknown): Response {
  if (err instanceof MfaServiceError) {
    return json(
      {
        error: err.message,
        code: err.code,
        ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
        ...(err.lockedUntilMs !== undefined ? { lockedUntil: err.lockedUntilMs } : {}),
      },
      err.status,
      err.retryAfterSeconds ? { 'Retry-After': String(err.retryAfterSeconds) } : undefined,
    );
  }
  return json({ error: 'Authentication service encountered an error.' }, 500);
}

export async function onRequest({ request, env, params }: PagesContext): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const pathPart = Array.isArray(params.path)
    ? params.path.join('/')
    : typeof params.path === 'string'
      ? params.path
      : '';
  const apiPath = `/api/${pathPart}`.replace(/\/+$/, '');

  // Strict same-origin CSRF protection for state-changing endpoints
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const allowed = isAllowedOriginWeb({
      origin: request.headers.get('origin'),
      secFetchSite: request.headers.get('sec-fetch-site'),
      host: url.host,
      forwardedHost: request.headers.get('x-forwarded-host'),
      appUrl: env.APP_URL ?? null,
    });
    if (!allowed) {
      return json({ error: 'Cross-origin request denied.' }, 403);
    }
  }

  const sessionSecret = parseSessionSecret(env.SESSION_SECRET);
  const encryptionKey = parseEncryptionKey(env.MFA_ENCRYPTION_KEY);
  const serviceAccount = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const projectId = serviceAccount?.project_id || env.FIREBASE_PROJECT_ID?.trim() || 'vsg-connect';
  const mfaRequired = isMfaEnforced({
    nodeEnv: 'production',
    requireMfa: env.REQUIRE_MFA,
  });
  const portalRoutes = getPortalRouteConfig({
    adminBasePath: env.ADMIN_BASE_PATH ?? env.VITE_ADMIN_BASE_PATH ?? null,
    staffBasePath: env.STAFF_BASE_PATH ?? env.VITE_STAFF_BASE_PATH ?? null,
  });

  const missingBackendSecrets = [
    !sessionSecret ? 'SESSION_SECRET' : null,
    !encryptionKey ? 'MFA_ENCRYPTION_KEY' : null,
    !serviceAccount ? 'FIREBASE_SERVICE_ACCOUNT_JSON' : null,
  ].filter((name): name is string => Boolean(name));

  if (apiPath === '/api/health' && method === 'GET') {
    return json({
      ok: true,
      runtime: 'cloudflare_pages_functions',
      mfaProvider: 'independent_totp_rfc6238',
      configured: missingBackendSecrets.length === 0,
      missing: missingBackendSecrets,
    });
  }

  // Fail closed: protected APIs never use temporary or predictable fallback secrets.
  if (!sessionSecret || !encryptionKey || !serviceAccount) {
    return json(
      {
        error:
          'The security backend is not configured. Add the missing server-side secrets in the Cloudflare Pages Production environment.',
        code: 'BACKEND_SECRETS_NOT_CONFIGURED',
        missing: missingBackendSecrets,
      },
      503,
    );
  }

  const adapter = new FirestoreRestMfaAdapter(
    serviceAccount,
    env.FIREBASE_DATABASE_ID?.trim() || '(default)',
  );
  const mfaService = new MfaService(adapter, {
    sessionSecret,
    encryptionKey,
    mfaRequired,
  });

  async function authenticate(): Promise<{ caller: MfaCallerIdentity } | { error: Response }> {
    const token = extractBearer(request);
    if (!token) {
      return { error: json({ error: 'Authentication required.', code: 'INVALID_TOKEN' }, 401) };
    }
    const { decoded, errorCode } = await verifyFirebaseIdTokenWeb(token, projectId);
    if (!decoded) {
      return {
        error: json(
          {
            error:
              errorCode === 'TOKEN_PROJECT_MISMATCH'
                ? 'Your session belongs to a different project. Please sign out and sign in again.'
                : 'Authentication required.',
            code: errorCode ?? 'INVALID_TOKEN',
          },
          401,
        ),
      };
    }

    const email = normalizeEmail(decoded.email);
    const emailVerified = decoded.email_verified === true;
    const role = await adapter.resolveCallerRole(decoded.uid, email, emailVerified);

    return {
      caller: {
        uid: decoded.uid,
        email,
        emailVerified,
        authTime: decoded.auth_time,
        role,
        ip: request.headers.get('CF-Connecting-IP'),
        userAgent: request.headers.get('user-agent'),
      },
    };
  }

  async function requireSuperadmin(): Promise<{ caller: MfaCallerIdentity } | { error: Response }> {
    const auth = await authenticate();
    if ('error' in auth) return auth;
    const { caller } = auth;
    if (caller.role !== 'superadmin' || !caller.emailVerified) {
      return { error: json({ error: 'Forbidden: verified Superadmin access required.' }, 403) };
    }
    if (mfaRequired) {
      const valid = await mfaService.validateSessionToken(
        extractHeader(request, 'x-admin-session'),
        caller,
        'portal_session',
      );
      if (!valid || !valid.mfaVerified) {
        return {
          error: json(
            {
              error:
                'Google Authenticator verification is required before accessing administrator resources.',
              code: 'MFA_REQUIRED',
              mfaRequired: true,
              mfaVerified: false,
            },
            403,
          ),
        };
      }
    }
    return { caller };
  }

  try {
    if (apiPath === '/api/mfa/status' && method === 'GET') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const status = await mfaService.getStatus(
        auth.caller,
        extractHeader(request, 'x-admin-session'),
      );
      return json(status as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/mfa/enroll/start' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const result = await mfaService.startEnrollment(auth.caller);
      return json(result as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/mfa/enroll/confirm' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const parsed = mfaCodeApiSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' }, 400);
      }
      const result = await mfaService.confirmEnrollment(auth.caller, parsed.data.code);
      return json(result as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/mfa/verify' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const parsed = mfaCodeApiSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' }, 400);
      }
      const result = await mfaService.verifyTotp(auth.caller, parsed.data.code);
      return json(result as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/mfa/recovery/verify' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const parsed = mfaRecoveryCodeApiSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return json({ error: parsed.error.issues[0]?.message ?? 'Invalid recovery code.' }, 400);
      }
      const result = await mfaService.verifyRecoveryCode(auth.caller, parsed.data.recoveryCode);
      return json(result as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/mfa/recovery/regenerate' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const parsed = mfaCodeApiSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' }, 400);
      }
      const result = await mfaService.regenerateRecoveryCodes(
        auth.caller,
        extractHeader(request, 'x-admin-session'),
        parsed.data.code,
      );
      return json(result as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/mfa/replace/start' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const result = await mfaService.startAuthenticatorReplacement(auth.caller, {
        sessionToken: extractHeader(request, 'x-admin-session'),
        recoveryToken: extractHeader(request, 'x-mfa-recovery-token'),
      });
      return json(result as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/mfa/replace/confirm' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const parsed = mfaCodeApiSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' }, 400);
      }
      const result = await mfaService.confirmAuthenticatorReplacement(
        auth.caller,
        parsed.data.code,
        {
          sessionToken: extractHeader(request, 'x-admin-session'),
          recoveryToken: extractHeader(request, 'x-mfa-recovery-token'),
        },
      );
      return json(result as unknown as Record<string, unknown>);
    }

    if (apiPath === '/api/auth/verify-session' && method === 'POST') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const caller = auth.caller;
      const existingToken = extractHeader(request, 'x-admin-session');
      const mfaStatus = await mfaService.getStatus(caller, existingToken);
      const validSession = mfaStatus.verified
        ? await mfaService.validateSessionToken(existingToken, caller, 'portal_session')
        : null;

      const isPrivileged = caller.role === 'superadmin' || caller.role === 'staff';
      const isPrimaryOwner = isVerifiedPrimaryOwnerClaims({
        email: caller.email,
        email_verified: caller.emailVerified,
      });

      if (mfaRequired && isPrivileged && !mfaStatus.verified) {
        return json(
          {
            authenticated: true,
            uid: caller.uid,
            email: caller.email,
            emailVerified: caller.emailVerified,
            mfaRequired: true,
            mfaEnrolled: mfaStatus.enrolled,
            mfaVerified: false,
            lockedUntil: mfaStatus.lockedUntil,
            remainingRecoveryCodes: mfaStatus.remainingRecoveryCodes,
            code: 'MFA_REQUIRED',
            error: mfaStatus.enrolled
              ? 'Enter your 6-digit Google Authenticator code to continue.'
              : 'Set up Google Authenticator to access protected portals.',
          },
          403,
        );
      }

      return json({
        authenticated: true,
        uid: caller.uid,
        email: caller.email,
        emailVerified: caller.emailVerified,
        mfaRequired,
        mfaEnrolled: mfaStatus.enrolled,
        mfaVerified: mfaStatus.verified,
        lockedUntil: mfaStatus.lockedUntil,
        remainingRecoveryCodes: mfaStatus.remainingRecoveryCodes,
        isPrimaryOwner: isPrimaryOwner && (!mfaRequired || mfaStatus.verified),
        verifiedRole: !mfaRequired || mfaStatus.verified ? caller.role : 'resident',
        sessionExpiresAt: validSession?.exp ?? null,
        redirectTo:
          isPrimaryOwner && (!mfaRequired || mfaStatus.verified)
            ? portalRoutes.adminPath
            : caller.role === 'staff' && (!mfaRequired || mfaStatus.verified)
              ? portalRoutes.staffPath
              : '/',
        adminSessionToken: mfaStatus.verified ? existingToken : null,
      });
    }

    if (apiPath === '/api/auth/portal-access' && method === 'GET') {
      const auth = await authenticate();
      if ('error' in auth) return auth.error;
      const caller = auth.caller;
      if (!caller.emailVerified) {
        return json(
          {
            authenticated: true,
            emailVerified: false,
            code: 'EMAIL_VERIFICATION_REQUIRED',
            error: 'Please verify your email address before accessing protected portals.',
          },
          403,
        );
      }
      const mfaStatus = await mfaService.getStatus(
        caller,
        extractHeader(request, 'x-admin-session'),
      );
      if (mfaRequired && !mfaStatus.verified) {
        return json(
          {
            authenticated: true,
            emailVerified: true,
            mfaRequired: true,
            mfaEnrolled: mfaStatus.enrolled,
            mfaVerified: false,
            code: 'MFA_REQUIRED',
            error: 'Google Authenticator verification is required before accessing protected portals.',
          },
          403,
        );
      }
      return json({
        authenticated: true,
        emailVerified: true,
        mfaRequired,
        mfaEnrolled: mfaStatus.enrolled,
        mfaVerified: mfaStatus.verified,
        verifiedRole: caller.role,
        canAccessAdmin: caller.role === 'superadmin',
        canAccessBusiness: caller.emailVerified && (!mfaRequired || mfaStatus.verified),
        canAccessStaff: caller.role === 'superadmin' || caller.role === 'staff',
      });
    }

    if (apiPath === '/api/auth/logout' && method === 'POST') {
      const sessionToken = extractHeader(request, 'x-admin-session');
      const token = extractBearer(request);
      let caller: MfaCallerIdentity | null = null;
      if (token) {
        const { decoded } = await verifyFirebaseIdTokenWeb(token, projectId);
        if (decoded) {
          caller = {
            uid: decoded.uid,
            email: normalizeEmail(decoded.email),
            emailVerified: decoded.email_verified,
            authTime: decoded.auth_time,
            role: 'resident',
            ip: request.headers.get('CF-Connecting-IP'),
            userAgent: request.headers.get('user-agent'),
          };
        }
      }
      await mfaService.revokeSession(caller, sessionToken).catch(() => undefined);
      return json({ ok: true });
    }

    if (apiPath === '/api/admin/session' && method === 'GET') {
      const auth = await requireSuperadmin();
      if ('error' in auth) return auth.error;
      const caller = auth.caller;
      return json({
        authorized: true,
        uid: caller.uid,
        email: caller.email,
        role: 'superadmin',
        mfaRequired,
        mfaVerified: true,
        isPermanentOwner: isVerifiedPrimaryOwnerClaims({
          email: caller.email,
          email_verified: caller.emailVerified,
        }),
      });
    }

    if (apiPath === '/api/admin/security/audit-logs' && method === 'GET') {
      const auth = await requireSuperadmin();
      if ('error' in auth) return auth.error;
      const rawLimit = Number(url.searchParams.get('limit') ?? 50);
      const logs = await mfaService.listAuditLogs(Number.isFinite(rawLimit) ? rawLimit : 50);
      return json({ logs });
    }

    if (apiPath === '/api/admin/notifications/status' && method === 'GET') {
      const auth = await requireSuperadmin();
      if ('error' in auth) return auth.error;
      const vapidConfigured = Boolean(env.VITE_FIREBASE_VAPID_KEY?.trim());
      const fcmSenderConfigured = env.FCM_SENDER_ENABLED === 'true';
      return json({
        vapidConfigured,
        fcmSenderConfigured,
        senderMode: fcmSenderConfigured ? 'cloudflare_rest_sender' : 'requires_cloud_function_or_iam',
        message: fcmSenderConfigured
          ? 'FCM sender flag is enabled.'
          : 'Live server-side FCM delivery is not configured yet. Configure Web Push certificates in Firebase Console and deploy a verified server sender to enable live push delivery.',
      });
    }

    if (apiPath === '/api/admin/notifications/send' && method === 'POST') {
      const auth = await requireSuperadmin();
      if ('error' in auth) return auth.error;
      if (env.FCM_SENDER_ENABLED !== 'true') {
        return json(
          {
            error:
              'Server-side push notification delivery is not configured on this host. Your notification record remains safely queued in Firestore.',
            code: 'SENDER_NOT_CONFIGURED',
          },
          503,
        );
      }
      const parsed = notificationSendApiSchema.safeParse(await readJsonBody(request));
      if (!parsed.success) {
        return json(
          { error: parsed.error.issues[0]?.message ?? 'Invalid notification payload.' },
          400,
        );
      }
      return json(
        {
          error:
            'Push notification fan-out requires configuring a verified Cloud Function / Admin SDK sender bound to your Firebase project IAM permissions.',
          code: 'SENDER_IMPLEMENTATION_REQUIRED',
        },
        503,
      );
    }

    return json({ error: 'API route not found.' }, 404);
  } catch (err) {
    return handleError(err);
  }
}
