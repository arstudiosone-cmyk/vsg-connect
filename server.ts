import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {
  FirestoreAdminMfaAdapter,
  InMemoryMfaPersistenceAdapter,
} from './server/mfaFirestoreAdminAdapter.ts';
import {
  FirestoreAdminPasskeyStore,
  InMemoryPasskeyStore,
  type PasskeyStore,
} from './server/passkeyStore.ts';
import { getPortalRouteConfig } from './src/utils/adminRoute.ts';
import {
  createSignedSessionToken,
  isAllowedOriginWeb,
  isMfaEnforced,
  isVerifiedPrimaryOwnerClaims,
  normalizeEmail,
  parseSessionSecret,
  randomUuid,
  type SessionRole,
} from './src/utils/mfaSecurity.ts';
import {
  MfaService,
  MfaServiceError,
  type MfaCallerIdentity,
} from './src/utils/mfaService.ts';
import {
  isAllowedPasskeyRole,
  isChallengeRecordUsable,
  MAX_PASSKEYS_PER_USER,
  PASSKEY_CHALLENGE_TTL_MS,
  PASSKEY_RP_NAME,
  resolveWebAuthnOriginConfig,
  sanitizePasskeyLabel,
  toPublicPasskeySummary,
} from './src/utils/passkeySecurity.ts';
import { base64UrlToBytes, bytesToBase64Url, parseEncryptionKey } from './src/utils/totpEngine.ts';
import {
  mfaCodeApiSchema,
  mfaRecoveryCodeApiSchema,
  notificationSendApiSchema,
  passkeyAuthOptionsSchema,
  passkeyAuthVerifySchema,
  passkeyCredentialIdSchema,
  passkeyRegisterOptionsSchema,
  passkeyRegisterVerifySchema,
} from './src/utils/validationSchemas.ts';
import { readJwtAudienceClaim } from './src/utils/vsgLogic.ts';

function resolveFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID_OVERRIDE?.trim()) {
    return process.env.FIREBASE_PROJECT_ID_OVERRIDE.trim();
  }
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId?.trim()) return parsed.projectId.trim();
  } catch {
    // Fallback below if config file is unavailable
  }
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  return 'vsg-connect';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
// MFA is paused by default; an explicit REQUIRE_MFA=true/1 opts back in.
const MFA_REQUIRED = isMfaEnforced({
  nodeEnv: process.env.NODE_ENV,
  requireMfa: process.env.REQUIRE_MFA,
});
const PORTAL_ROUTES = getPortalRouteConfig({
  adminBasePath: process.env.ADMIN_BASE_PATH ?? process.env.VITE_ADMIN_BASE_PATH ?? null,
  staffBasePath: process.env.STAFF_BASE_PATH ?? process.env.VITE_STAFF_BASE_PATH ?? null,
});

const IS_AISTUDIO_PREVIEW = Boolean(
  process.env.CSP_HEADER_VALUE ||
  process.env.APP_URL?.includes('.run.app'),
);

// ── Strict production secrets (NO ephemeral fallback in production) ──
const configuredSessionSecret = parseSessionSecret(process.env.SESSION_SECRET);
if (IS_PRODUCTION && !configuredSessionSecret) {
  throw new Error(
    'FATAL: SESSION_SECRET must be set to a permanent random value of at least 32 bytes in production.',
  );
}
if (!configuredSessionSecret) {
  console.warn(
    '[security] Development mode: SESSION_SECRET not set; using temporary in-process dev secret.',
  );
}
const SESSION_SECRET = configuredSessionSecret ?? new Uint8Array(crypto.randomBytes(32));

const configuredEncryptionKey = parseEncryptionKey(process.env.MFA_ENCRYPTION_KEY);
if (IS_PRODUCTION && !configuredEncryptionKey) {
  throw new Error(
    'FATAL: MFA_ENCRYPTION_KEY must be set to a permanent 32-byte key (64 hex chars or base64) in production.',
  );
}
if (!configuredEncryptionKey) {
  console.warn(
    '[security] Development mode: MFA_ENCRYPTION_KEY not set; using temporary in-process dev encryption key.',
  );
}
const MFA_ENCRYPTION_KEY = configuredEncryptionKey ?? new Uint8Array(crypto.randomBytes(32));

// ── Firebase Admin initialization (supports FIREBASE_SERVICE_ACCOUNT_JSON or ADC) ──
let hasServiceAccount = false;
function initAdminApp() {
  if (getApps().length > 0) return getApp();
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawSa) {
    try {
      const parsed = JSON.parse(rawSa) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        hasServiceAccount = true;
        return initializeApp({
          credential: cert({
            projectId: parsed.project_id,
            clientEmail: parsed.client_email,
            privateKey: parsed.private_key.replace(/\\n/g, '\n'),
          }),
          projectId: parsed.project_id,
        });
      }
    } catch {
      if (IS_PRODUCTION) {
        throw new Error('FATAL: FIREBASE_SERVICE_ACCOUNT_JSON is invalid JSON.');
      }
      console.warn('[security] Invalid FIREBASE_SERVICE_ACCOUNT_JSON; falling back to default app init.');
    }
  }
  return initializeApp({ projectId: FIREBASE_PROJECT_ID });
}

const adminApp = initAdminApp();
const adminAuth = getAuth(adminApp);
const adminDb = getFirestore(adminApp);

const usePersistentAdapter =
  IS_PRODUCTION ||
  hasServiceAccount ||
  Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim());

if (IS_PRODUCTION && !usePersistentAdapter) {
  throw new Error(
    'FATAL: Production requires persistent Firestore credentials (FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS).',
  );
}

const firestoreAdapter = usePersistentAdapter
  ? new FirestoreAdminMfaAdapter(adminDb, adminAuth)
  : null;
const devMemoryAdapter = usePersistentAdapter ? null : new InMemoryMfaPersistenceAdapter();
if (!usePersistentAdapter) {
  console.warn(
    '[security] Development mode: Using in-memory MFA adapter because no Firebase Admin credentials are configured locally.',
  );
}

const activeAdapter = (firestoreAdapter ?? devMemoryAdapter)!;
const mfaService = new MfaService(activeAdapter, {
  sessionSecret: SESSION_SECRET,
  encryptionKey: MFA_ENCRYPTION_KEY,
  mfaRequired: MFA_REQUIRED,
});
const passkeyStore: PasskeyStore = usePersistentAdapter
  ? new FirestoreAdminPasskeyStore(adminDb)
  : new InMemoryPasskeyStore();
const canMintCustomToken =
  hasServiceAccount || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim());

interface AuthenticatedRequest extends Request {
  decodedToken?: DecodedIdToken;
  callerIdentity?: MfaCallerIdentity;
  verifiedRole?: SessionRole;
}

function logSecurityEvent(
  event: string,
  req: Request,
  meta?: Record<string, string | number | boolean>,
): void {
  const safeMeta = meta ? ` ${JSON.stringify(meta)}` : '';
  console.warn(`[security] ${event} ${req.method} ${req.path}${safeMeta}`);
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token.length > 0 && token.length <= 4096 ? token : null;
}

function extractSessionHeader(req: Request): string | null {
  const value = req.headers['x-admin-session'];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function extractRecoveryHeader(req: Request): string | null {
  const value = req.headers['x-mfa-recovery-token'];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

interface VerifyCallerResult {
  decoded: DecodedIdToken | null;
  errorCode?: 'TOKEN_PROJECT_MISMATCH' | 'INVALID_TOKEN';
}

async function verifyCallerIdentityDetailed(req: Request): Promise<VerifyCallerResult> {
  const token = extractBearerToken(req);
  if (!token) return { decoded: null, errorCode: 'INVALID_TOKEN' };

  const tokenAud = readJwtAudienceClaim(token);
  if (tokenAud && tokenAud !== FIREBASE_PROJECT_ID) {
    logSecurityEvent('token_audience_mismatch', req, { expected: FIREBASE_PROJECT_ID });
    return { decoded: null, errorCode: 'TOKEN_PROJECT_MISMATCH' };
  }

  try {
    return { decoded: await adminAuth.verifyIdToken(token, IS_PRODUCTION) };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    logSecurityEvent('verify_id_token_failed', req, { code: code || 'invalid_token' });
    return { decoded: null, errorCode: 'INVALID_TOKEN' };
  }
}

async function buildCallerIdentity(
  req: Request,
  decoded: DecodedIdToken,
): Promise<MfaCallerIdentity> {
  const email = normalizeEmail(decoded.email);
  const emailVerified = decoded.email_verified === true;
  const role = await activeAdapter.resolveCallerRole(decoded.uid, email, emailVerified).catch(() =>
    isVerifiedPrimaryOwnerClaims({ email, email_verified: emailVerified }) ? 'superadmin' : 'resident',
  );
  return {
    uid: decoded.uid,
    email,
    emailVerified,
    authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : 0,
    role,
    ip: req.ip ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

function handleMfaRouteError(res: Response, err: unknown): void {
  if (err instanceof MfaServiceError) {
    if (err.retryAfterSeconds) {
      res.setHeader('Retry-After', String(err.retryAfterSeconds));
    }
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
      ...(err.lockedUntilMs !== undefined ? { lockedUntil: err.lockedUntilMs } : {}),
    });
    return;
  }
  console.error('[mfa] Unexpected error:', err instanceof Error ? err.message : 'unknown');
  res.status(500).json({ error: 'Authentication service encountered an error.' });
}

async function requireAuthenticatedCaller(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { decoded, errorCode } = await verifyCallerIdentityDetailed(req);
  if (!decoded) {
    res.status(401).json({
      error:
        errorCode === 'TOKEN_PROJECT_MISMATCH'
          ? 'Your session belongs to a different project. Please sign out and sign in again.'
          : 'Authentication required.',
      code: errorCode ?? 'INVALID_TOKEN',
    });
    return;
  }
  req.decodedToken = decoded;
  req.callerIdentity = await buildCallerIdentity(req, decoded);
  req.verifiedRole = req.callerIdentity.role;
  next();
}

async function requireVerifiedSuperadmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { decoded } = await verifyCallerIdentityDetailed(req);
  if (!decoded) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const caller = await buildCallerIdentity(req, decoded);
  if (caller.role !== 'superadmin' || !caller.emailVerified) {
    logSecurityEvent('admin_access_denied', req, { uid: caller.uid.slice(0, 8) });
    res.status(403).json({ error: 'Forbidden: verified Superadmin access required.' });
    return;
  }

  if (MFA_REQUIRED) {
    const sessionToken = extractSessionHeader(req);
    const validSession = await mfaService.validateSessionToken(
      sessionToken,
      caller,
      'portal_session',
    );
    if (!validSession || !validSession.mfaVerified) {
      logSecurityEvent('admin_mfa_required', req, { uid: caller.uid.slice(0, 8) });
      res.status(403).json({
        error: 'Google Authenticator verification is required before accessing administrator resources.',
        code: 'MFA_REQUIRED',
        mfaRequired: true,
        mfaVerified: false,
      });
      return;
    }
  }

  req.decodedToken = decoded;
  req.callerIdentity = caller;
  req.verifiedRole = caller.role;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      strictTransportSecurity: IS_PRODUCTION
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://apis.google.com',
            'https://www.google.com',
            'https://www.gstatic.com',
            'https://www.recaptcha.net',
            'https://www.googletagmanager.com',
          ],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://fonts.googleapis.com',
            'https://fonts.mv',
          ],
          fontSrc: [
            "'self'",
            'data:',
            'https://fonts.gstatic.com',
            'https://fonts.mv',
          ],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: [
            "'self'",
            'https://*.googleapis.com',
            'https://*.firebaseio.com',
            'https://*.firebaseapp.com',
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://firestore.googleapis.com',
            'https://fcm.googleapis.com',
            'https://fcmregistrations.googleapis.com',
            'https://firebaseinstallations.googleapis.com',
            'https://*.google-analytics.com',
            'https://*.analytics.google.com',
            'https://www.googletagmanager.com',
            'wss://*.firebaseio.com',
            ...(IS_PRODUCTION ? [] : ['ws:', 'wss:']),
          ],
          workerSrc: ["'self'"],
          frameSrc: [
            "'self'",
            'https://*.firebaseapp.com',
            'https://accounts.google.com',
            'https://www.google.com',
            'https://www.recaptcha.net',
          ],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: [
            "'self'",
            'https://aistudio.google.com',
            'https://*.aistudio.google.com',
            'https://*.googleusercontent.com',
            'https://*.google.com',
          ],
          upgradeInsecureRequests: IS_PRODUCTION ? [] : null,
        },
      },
    }),
  );

  app.use(express.json({ limit: '256kb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please wait and try again.' },
  });

  const formLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const authHeader = req.headers.authorization;
      const tokenHash =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? crypto.createHash('sha256').update(authHeader.slice(7)).digest('hex').slice(0, 16)
          : 'anon';
      const normalizedIp = req.ip ? ipKeyGenerator(req.ip) : 'unknown';
      return `${normalizedIp}:${tokenHash}`;
    },
    message: { error: 'Too many submissions. Please wait before trying again.' },
  });

  app.use((req, res, next) => {
    const cleanPath = req.path.replace(/\/+$/, '').toLowerCase();
    const isAdminRoute =
      cleanPath === PORTAL_ROUTES.adminPath ||
      cleanPath.startsWith(`${PORTAL_ROUTES.adminPath}/`) ||
      cleanPath === PORTAL_ROUTES.staffPath ||
      cleanPath.startsWith(`${PORTAL_ROUTES.staffPath}/`) ||
      (!PORTAL_ROUTES.isCustomAdminPath &&
        (cleanPath === '/admin' ||
          cleanPath.startsWith('/admin/') ||
          cleanPath === '/superadmin' ||
          cleanPath.startsWith('/superadmin/'))) ||
      (!PORTAL_ROUTES.isCustomStaffPath &&
        (cleanPath === '/staff' || cleanPath.startsWith('/staff/')));

    const isPrivateRoute =
      cleanPath === '/business' ||
      cleanPath.startsWith('/business/') ||
      cleanPath === '/profile' ||
      cleanPath.startsWith('/profile/');

    if (cleanPath.startsWith('/api') || isAdminRoute || isPrivateRoute) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    if (IS_PRODUCTION && !IS_AISTUDIO_PREVIEW && (isAdminRoute || isPrivateRoute)) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    next();
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }
    const allowed = isAllowedOriginWeb({
      origin: typeof req.headers.origin === 'string' ? req.headers.origin : null,
      secFetchSite:
        typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : null,
      host: typeof req.headers.host === 'string' ? req.headers.host : null,
      forwardedHost:
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : null,
      appUrl: process.env.APP_URL ?? null,
    });
    if (!allowed) {
      logSecurityEvent('csrf_origin_blocked', req);
      res.status(403).json({ error: 'Cross-origin request denied.' });
      return;
    }
    next();
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mfaProvider: 'independent_totp_rfc6238',
      persistence: usePersistentAdapter ? 'firestore' : 'dev_memory',
    });
  });

  // ── Independent TOTP MFA Endpoints (Zero Firebase Identity Platform dependency) ──
  app.get('/api/mfa/status', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    try {
      const status = await mfaService.getStatus(req.callerIdentity!, extractSessionHeader(req));
      res.json(status);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  app.post('/api/mfa/enroll/start', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await mfaService.startEnrollment(req.callerIdentity!);
      res.json(result);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  app.post('/api/mfa/enroll/confirm', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const parsed = mfaCodeApiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' });
      return;
    }
    try {
      const result = await mfaService.confirmEnrollment(req.callerIdentity!, parsed.data.code);
      res.json(result);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  app.post('/api/mfa/verify', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const parsed = mfaCodeApiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' });
      return;
    }
    try {
      const result = await mfaService.verifyTotp(req.callerIdentity!, parsed.data.code);
      res.json(result);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  app.post('/api/mfa/recovery/verify', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const parsed = mfaRecoveryCodeApiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid recovery code.' });
      return;
    }
    try {
      const result = await mfaService.verifyRecoveryCode(
        req.callerIdentity!,
        parsed.data.recoveryCode,
      );
      res.json(result);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  app.post('/api/mfa/recovery/regenerate', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const parsed = mfaCodeApiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' });
      return;
    }
    try {
      const result = await mfaService.regenerateRecoveryCodes(
        req.callerIdentity!,
        extractSessionHeader(req),
        parsed.data.code,
      );
      res.json(result);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  app.post('/api/mfa/replace/start', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await mfaService.startAuthenticatorReplacement(req.callerIdentity!, {
        sessionToken: extractSessionHeader(req),
        recoveryToken: extractRecoveryHeader(req),
      });
      res.json(result);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  app.post('/api/mfa/replace/confirm', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const parsed = mfaCodeApiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid 6-digit code.' });
      return;
    }
    try {
      const result = await mfaService.confirmAuthenticatorReplacement(
        req.callerIdentity!,
        parsed.data.code,
        {
          sessionToken: extractSessionHeader(req),
          recoveryToken: extractRecoveryHeader(req),
        },
      );
      res.json(result);
    } catch (err) {
      handleMfaRouteError(res, err);
    }
  });

  // ── Optional WebAuthn / Google Passkey Endpoints (Superadmin & Staff only) ──
  const getRequestWebAuthnConfig = (req: Request) =>
    resolveWebAuthnOriginConfig({
      origin: typeof req.headers.origin === 'string' ? req.headers.origin : null,
      host: typeof req.headers.host === 'string' ? req.headers.host : null,
      forwardedHost:
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : null,
      appUrl: process.env.APP_URL ?? null,
      configuredRpId: process.env.RP_ID ?? process.env.WEBAUTHN_RP_ID ?? null,
      configuredOrigins: process.env.WEBAUTHN_EXPECTED_ORIGINS ?? null,
    });

  app.get('/api/passkey/credentials', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const caller = req.callerIdentity!;
    if (!isAllowedPasskeyRole(caller.role)) {
      res.status(403).json({ error: 'Passkeys are available for Superadmin and Staff accounts only.' });
      return;
    }
    try {
      const list = await passkeyStore.listUserPasskeys(caller.uid);
      res.json({ credentials: list.map(toPublicPasskeySummary) });
    } catch {
      res.status(500).json({ error: 'Could not load registered passkeys.' });
    }
  });

  app.post('/api/passkey/register/options', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const caller = req.callerIdentity!;
    if (!caller.emailVerified || !isAllowedPasskeyRole(caller.role)) {
      res.status(403).json({ error: 'Verified Superadmin or Staff access is required to register a passkey.' });
      return;
    }
    const parsed = passkeyRegisterOptionsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid passkey options request.' });
      return;
    }

    try {
      const existing = await passkeyStore.listUserPasskeys(caller.uid);
      if (existing.length >= MAX_PASSKEYS_PER_USER) {
        res.status(400).json({
          error: `Maximum of ${MAX_PASSKEYS_PER_USER} passkeys reached. Remove an old passkey first.`,
        });
        return;
      }

      const webauthn = getRequestWebAuthnConfig(req);
      const options = await generateRegistrationOptions({
        rpName: PASSKEY_RP_NAME,
        rpID: webauthn.rpID,
        userID: new TextEncoder().encode(caller.uid).slice(),
        userName: caller.email,
        userDisplayName: caller.email,
        attestationType: 'none',
        excludeCredentials: existing.map((cred) => ({
          id: cred.id,
          transports: cred.transports as AuthenticatorTransport[],
        })),
        authenticatorSelection: {
          residentKey: 'required',
          userVerification: 'required',
        },
        timeout: 60_000,
      });

      const challengeId = randomUuid();
      const nowMs = Date.now();
      await passkeyStore.saveChallenge({
        challengeId,
        challenge: options.challenge,
        purpose: 'register',
        uid: caller.uid,
        email: caller.email,
        rpID: webauthn.rpID,
        expectedOrigin: webauthn.primaryOrigin,
        expiresAtMs: nowMs + PASSKEY_CHALLENGE_TTL_MS,
        createdAtMs: nowMs,
        consumedAtMs: null,
      });

      res.json({ challengeId, options });
    } catch (err) {
      console.error('[passkey] register/options failed:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Could not start passkey registration.' });
    }
  });

  app.post('/api/passkey/register/verify', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const caller = req.callerIdentity!;
    if (!caller.emailVerified || !isAllowedPasskeyRole(caller.role)) {
      res.status(403).json({ error: 'Verified Superadmin or Staff access is required.' });
      return;
    }
    const parsed = passkeyRegisterVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid passkey registration payload.' });
      return;
    }

    try {
      const challengeRecord = await passkeyStore.consumeChallenge(parsed.data.challengeId);
      if (
        !isChallengeRecordUsable(challengeRecord, 'register') ||
        challengeRecord.uid !== caller.uid
      ) {
        res.status(400).json({ error: 'Passkey challenge expired or invalid. Please try again.' });
        return;
      }

      const webauthn = getRequestWebAuthnConfig(req);
      if (
        challengeRecord.rpID !== webauthn.rpID ||
        !webauthn.expectedOrigins.includes(challengeRecord.expectedOrigin)
      ) {
        logSecurityEvent('passkey_register_origin_mismatch', req, { uid: caller.uid.slice(0, 8) });
        res.status(403).json({ error: 'Passkey origin mismatch.' });
        return;
      }

      const attestation = parsed.data.response as unknown as RegistrationResponseJSON;
      const verification = await verifyRegistrationResponse({
        response: attestation,
        expectedChallenge: challengeRecord.challenge,
        expectedOrigin: challengeRecord.expectedOrigin,
        expectedRPID: challengeRecord.rpID,
        requireUserVerification: true,
      });

      if (!verification.verified || !verification.registrationInfo) {
        res.status(400).json({ error: 'Passkey registration could not be verified.' });
        return;
      }

      const { credential, credentialDeviceType, credentialBackedUp, aaguid } =
        verification.registrationInfo;

      const existingCred = await passkeyStore.getPasskeyById(credential.id);
      if (existingCred) {
        res.status(409).json({ error: 'This passkey is already registered.' });
        return;
      }

      const transports = Array.isArray(credential.transports)
        ? credential.transports.filter((t): t is string => typeof t === 'string')
        : Array.isArray(attestation.response?.transports)
          ? attestation.response.transports.filter((t): t is string => typeof t === 'string')
          : [];

      const record = {
        id: credential.id,
        uid: caller.uid,
        email: caller.email,
        label: sanitizePasskeyLabel(parsed.data.label),
        publicKeyB64: bytesToBase64Url(credential.publicKey),
        counter: credential.counter,
        transports,
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        aaguid,
        createdAtMs: Date.now(),
        lastUsedAtMs: null,
      };
      await passkeyStore.savePasskey(record);
      logSecurityEvent('passkey_registered', req, { uid: caller.uid.slice(0, 8) });
      res.status(201).json({ credential: toPublicPasskeySummary(record) });
    } catch (err) {
      logSecurityEvent('passkey_register_failed', req, { uid: caller.uid.slice(0, 8) });
      res.status(400).json({
        error: err instanceof Error && err.message.includes('origin')
          ? 'Passkey origin check failed for this domain.'
          : 'Passkey verification failed. Please try again.',
      });
    }
  });

  app.delete('/api/passkey/credentials/:id', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const caller = req.callerIdentity!;
    if (!isAllowedPasskeyRole(caller.role)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const parsedId = passkeyCredentialIdSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ error: 'Invalid passkey identifier.' });
      return;
    }
    try {
      const deleted = await passkeyStore.deletePasskey(parsedId.data, caller.uid);
      if (!deleted) {
        res.status(404).json({ error: 'Passkey not found.' });
        return;
      }
      logSecurityEvent('passkey_deleted', req, { uid: caller.uid.slice(0, 8) });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not remove passkey.' });
    }
  });

  app.post('/api/passkey/auth/options', authLimiter, async (req, res) => {
    const parsed = passkeyAuthOptionsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid passkey sign-in request.' });
      return;
    }

    try {
      const webauthn = getRequestWebAuthnConfig(req);
      let allowCredentials: { id: string; transports?: AuthenticatorTransport[] }[] | undefined;

      const requestedEmail = normalizeEmail(parsed.data.email);
      if (requestedEmail && usePersistentAdapter) {
        try {
          const userRecord = await adminAuth.getUserByEmail(requestedEmail);
          const role = await activeAdapter.resolveCallerRole(
            userRecord.uid,
            normalizeEmail(userRecord.email),
            userRecord.emailVerified === true,
          );
          if (userRecord.emailVerified && isAllowedPasskeyRole(role)) {
            const creds = await passkeyStore.listUserPasskeys(userRecord.uid);
            if (creds.length > 0) {
              allowCredentials = creds.map((cred) => ({
                id: cred.id,
                transports: cred.transports as AuthenticatorTransport[],
              }));
            }
          }
        } catch {
          // Silently fall back to discoverable passkey request to prevent email enumeration
        }
      }

      const options = await generateAuthenticationOptions({
        rpID: webauthn.rpID,
        allowCredentials,
        userVerification: 'required',
        timeout: 60_000,
      });

      const challengeId = randomUuid();
      const nowMs = Date.now();
      await passkeyStore.saveChallenge({
        challengeId,
        challenge: options.challenge,
        purpose: 'authenticate',
        uid: null,
        email: requestedEmail || null,
        rpID: webauthn.rpID,
        expectedOrigin: webauthn.primaryOrigin,
        expiresAtMs: nowMs + PASSKEY_CHALLENGE_TTL_MS,
        createdAtMs: nowMs,
        consumedAtMs: null,
      });

      res.json({ challengeId, options });
    } catch (err) {
      console.error('[passkey] auth/options failed:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Could not start passkey sign-in.' });
    }
  });

  app.post('/api/passkey/auth/verify', authLimiter, async (req, res) => {
    const parsed = passkeyAuthVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid passkey assertion.' });
      return;
    }

    try {
      const challengeRecord = await passkeyStore.consumeChallenge(parsed.data.challengeId);
      if (!isChallengeRecordUsable(challengeRecord, 'authenticate')) {
        res.status(400).json({ error: 'Passkey challenge expired or invalid. Please try again.' });
        return;
      }

      const webauthn = getRequestWebAuthnConfig(req);
      if (
        challengeRecord.rpID !== webauthn.rpID ||
        !webauthn.expectedOrigins.includes(challengeRecord.expectedOrigin)
      ) {
        logSecurityEvent('passkey_auth_origin_mismatch', req);
        res.status(403).json({ error: 'Passkey origin mismatch.' });
        return;
      }

      const assertion = parsed.data.response as unknown as AuthenticationResponseJSON;
      if (!passkeyCredentialIdSchema.safeParse(assertion?.id).success) {
        res.status(400).json({ error: 'Invalid passkey identifier.' });
        return;
      }

      const stored = await passkeyStore.getPasskeyById(assertion.id);
      if (!stored) {
        res.status(401).json({ error: 'This passkey is not recognized. Use Google Sign-In instead.' });
        return;
      }

      const verification = await verifyAuthenticationResponse({
        response: assertion,
        expectedChallenge: challengeRecord.challenge,
        expectedOrigin: challengeRecord.expectedOrigin,
        expectedRPID: challengeRecord.rpID,
        credential: {
          id: stored.id,
          publicKey: base64UrlToBytes(stored.publicKeyB64).slice(),
          counter: stored.counter,
          transports: stored.transports as AuthenticatorTransport[],
        },
        requireUserVerification: true,
      });

      if (!verification.verified) {
        logSecurityEvent('passkey_auth_failed', req, { uid: stored.uid.slice(0, 8) });
        res.status(401).json({ error: 'Passkey signature verification failed.' });
        return;
      }

      const role = await activeAdapter.resolveCallerRole(stored.uid, stored.email, true);
      if (!isAllowedPasskeyRole(role)) {
        logSecurityEvent('passkey_role_denied', req, { uid: stored.uid.slice(0, 8) });
        res.status(403).json({ error: 'This account does not have portal access.' });
        return;
      }

      const nowMs = Date.now();
      await passkeyStore.updatePasskeyUsage(
        stored.id,
        verification.authenticationInfo.newCounter,
        nowMs,
      );

      const mfaRecord = await activeAdapter.getMfaRecord(stored.uid).catch(() => null);
      const { token: adminSessionToken, claims } = await createSignedSessionToken(
        {
          uid: stored.uid,
          email: stored.email,
          role,
          purpose: 'portal_session',
          mfaVerified: true,
          mfaVersion: mfaRecord?.mfaVersion ?? 0,
          authTime: Math.floor(nowMs / 1000),
        },
        SESSION_SECRET,
      );

      let customToken: string | null = null;
      if (canMintCustomToken) {
        try {
          customToken = await adminAuth.createCustomToken(stored.uid, { passkeyVerified: true });
        } catch (tokenErr) {
          console.warn(
            '[passkey] createCustomToken unavailable:',
            tokenErr instanceof Error ? tokenErr.message : 'unknown',
          );
          customToken = null;
        }
      }

      logSecurityEvent('passkey_auth_success', req, { uid: stored.uid.slice(0, 8) });
      res.json({
        verified: true,
        uid: stored.uid,
        email: stored.email,
        role,
        adminSessionToken,
        sessionExpiresAt: claims.exp,
        customToken,
        credentialLabel: stored.label,
      });
    } catch {
      logSecurityEvent('passkey_auth_error', req);
      res.status(401).json({ error: 'Passkey sign-in could not be verified. Use Google Sign-In instead.' });
    }
  });

  // ── Session Verification & Portal Authorization ──
  app.post('/api/auth/verify-session', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const caller = req.callerIdentity!;
    const existingToken = extractSessionHeader(req);
    const mfaStatus = await mfaService.getStatus(caller, existingToken);
    const validSession = mfaStatus.verified
      ? await mfaService.validateSessionToken(existingToken, caller, 'portal_session')
      : null;

    const isPrivileged = caller.role === 'superadmin' || caller.role === 'staff';
    const isPrimaryOwner = isVerifiedPrimaryOwnerClaims({
      email: caller.email,
      email_verified: caller.emailVerified,
    });

    if (MFA_REQUIRED && isPrivileged && !mfaStatus.verified) {
      logSecurityEvent('session_mfa_required', req, { uid: caller.uid.slice(0, 8) });
      res.status(403).json({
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
      });
      return;
    }

    res.json({
      authenticated: true,
      uid: caller.uid,
      email: caller.email,
      emailVerified: caller.emailVerified,
      mfaRequired: MFA_REQUIRED,
      mfaEnrolled: mfaStatus.enrolled,
      mfaVerified: mfaStatus.verified,
      lockedUntil: mfaStatus.lockedUntil,
      remainingRecoveryCodes: mfaStatus.remainingRecoveryCodes,
      isPrimaryOwner: isPrimaryOwner && (!MFA_REQUIRED || mfaStatus.verified),
      verifiedRole:
        !MFA_REQUIRED || mfaStatus.verified
          ? caller.role
          : 'resident',
      sessionExpiresAt: validSession?.exp ?? null,
      redirectTo:
        isPrimaryOwner && (!MFA_REQUIRED || mfaStatus.verified)
          ? PORTAL_ROUTES.adminPath
          : caller.role === 'staff' && (!MFA_REQUIRED || mfaStatus.verified)
            ? PORTAL_ROUTES.staffPath
            : '/',
      adminSessionToken: mfaStatus.verified ? existingToken : null,
    });
  });

  app.get('/api/auth/portal-access', authLimiter, requireAuthenticatedCaller, async (req: AuthenticatedRequest, res) => {
    const caller = req.callerIdentity!;
    if (!caller.emailVerified) {
      res.status(403).json({
        authenticated: true,
        emailVerified: false,
        code: 'EMAIL_VERIFICATION_REQUIRED',
        error: 'Please verify your email address before accessing protected portals.',
      });
      return;
    }

    const mfaStatus = await mfaService.getStatus(caller, extractSessionHeader(req));
    if (MFA_REQUIRED && !mfaStatus.verified) {
      res.status(403).json({
        authenticated: true,
        emailVerified: true,
        mfaRequired: true,
        mfaEnrolled: mfaStatus.enrolled,
        mfaVerified: false,
        code: 'MFA_REQUIRED',
        error: 'Google Authenticator verification is required before accessing protected portals.',
      });
      return;
    }

    res.json({
      authenticated: true,
      emailVerified: true,
      mfaRequired: MFA_REQUIRED,
      mfaEnrolled: mfaStatus.enrolled,
      mfaVerified: mfaStatus.verified,
      verifiedRole: caller.role,
      canAccessAdmin: caller.role === 'superadmin',
      canAccessBusiness: caller.emailVerified && (!MFA_REQUIRED || mfaStatus.verified),
      canAccessStaff: caller.role === 'superadmin' || caller.role === 'staff',
    });
  });

  app.post('/api/auth/logout', authLimiter, async (req: AuthenticatedRequest, res) => {
    const sessionToken = extractSessionHeader(req);
    const { decoded } = await verifyCallerIdentityDetailed(req);
    const caller = decoded ? await buildCallerIdentity(req, decoded) : null;
    try {
      await mfaService.revokeSession(caller, sessionToken);
      if (caller) {
        logSecurityEvent('session_revoked', req, { uid: caller.uid.slice(0, 8) });
      }
    } catch {
      // Logout must still succeed cleanly from client perspective
    }
    res.json({ ok: true });
  });

  // ── Protected Superadmin Endpoints (require verified server-side MFA session) ──
  app.get('/api/admin/session', authLimiter, requireVerifiedSuperadmin, (req: AuthenticatedRequest, res) => {
    const caller = req.callerIdentity!;
    const isPrimaryOwner = isVerifiedPrimaryOwnerClaims({
      email: caller.email,
      email_verified: caller.emailVerified,
    });
    res.json({
      authorized: true,
      uid: caller.uid,
      email: caller.email,
      role: 'superadmin',
      mfaRequired: MFA_REQUIRED,
      mfaVerified: true,
      isPermanentOwner: isPrimaryOwner,
    });
  });

  app.get('/api/admin/security/audit-logs', authLimiter, requireVerifiedSuperadmin, async (req: AuthenticatedRequest, res) => {
    const rawLimit = Number(req.query.limit ?? 50);
    const logs = await mfaService.listAuditLogs(Number.isFinite(rawLimit) ? rawLimit : 50);
    res.json({ logs });
  });

  app.get('/api/admin/notifications/status', authLimiter, requireVerifiedSuperadmin, (_req: AuthenticatedRequest, res) => {
    const vapidConfigured = Boolean(process.env.VITE_FIREBASE_VAPID_KEY?.trim());
    const fcmSenderConfigured = process.env.FCM_SENDER_ENABLED === 'true';
    res.json({
      vapidConfigured,
      fcmSenderConfigured,
      senderMode: fcmSenderConfigured ? 'express_admin_sdk' : 'requires_cloud_function_or_iam',
      message: fcmSenderConfigured
        ? 'Express server FCM sender flag is enabled.'
        : 'Live server-side FCM delivery is not configured on this server. Configure Web Push certificates in Firebase Console and deploy a verified server sender to enable live push delivery.',
    });
  });

  app.post('/api/admin/notifications/send', authLimiter, requireVerifiedSuperadmin, async (req: AuthenticatedRequest, res) => {
    if (process.env.FCM_SENDER_ENABLED !== 'true') {
      res.status(503).json({
        error:
          'Server-side push notification delivery is not configured on this host. Your notification record remains safely queued in Firestore.',
        code: 'SENDER_NOT_CONFIGURED',
      });
      return;
    }

    const parsed = notificationSendApiSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid notification payload.',
      });
      return;
    }

    res.status(503).json({
      error:
        'Push notification fan-out requires configuring a verified Cloud Function / Admin SDK sender bound to your Firebase project IAM permissions.',
      code: 'SENDER_IMPLEMENTATION_REQUIRED',
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use('/sw.js', (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      next();
    });
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (
        req.path.startsWith('/assets/') ||
        /\.(?:css|js|mjs|map|png|jpe?g|webp|gif|svg|ico|woff2?|webmanifest|json|xml|txt)$/i.test(req.path)
      ) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).type('text/plain').send('Not Found');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const isJsonSyntaxError =
      err instanceof SyntaxError && status >= 400 && status < 500 && 'body' in err;
    if (isJsonSyntaxError) {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }
    const safeStatus = status >= 400 && status < 600 ? status : 500;
    if (!IS_PRODUCTION) {
      console.error('[server] Unhandled error:', err instanceof Error ? err.message : String(err));
    } else if (safeStatus >= 500) {
      console.error('[server] Request failed with status', safeStatus, req.method, req.path);
    }
    res.status(safeStatus).json({
      error: safeStatus >= 500 ? 'An unexpected server error occurred.' : 'Request could not be processed.',
    });
  });

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VSG Connect server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VSG Connect server:', err);
  process.exit(1);
});
