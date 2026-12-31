export interface FirebaseAppletConfigShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  oAuthClientId?: string;
  recaptchaSiteKey?: string;
}

export interface FirebaseEnvOverrides {
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_MEASUREMENT_ID?: string;
  VITE_FIREBASE_DATABASE_ID?: string;
  VITE_FIREBASE_APP_CHECK_SITE_KEY?: string;
  VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN?: string;
}

export interface ResolvedFirebaseWebConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
  measurementId: string;
  oAuthClientId: string;
  recaptchaSiteKey: string;
  source: 'applet-config' | 'env-override' | 'mixed';
}

export interface ResolvedAppCheckConfig {
  enabled: boolean;
  siteKey: string;
  provider: 'recaptcha_enterprise' | 'none';
  allowDebugToken: boolean;
}

function pickValue(overrideRaw?: string, fallbackRaw?: string): { value: string; usedOverride: boolean } {
  const override = typeof overrideRaw === 'string' ? overrideRaw.trim() : '';
  if (override.length > 0) {
    return { value: override, usedOverride: true };
  }
  const fallback = typeof fallbackRaw === 'string' ? fallbackRaw.trim() : '';
  return { value: fallback, usedOverride: false };
}

const VALID_FIRESTORE_DB_ID_RE = /^[a-z][a-z0-9-]{2,61}[a-z0-9]$/;

export function sanitizeFirestoreDatabaseId(raw?: string | null): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value || value === '(default)') return '';
  if (VALID_FIRESTORE_DB_ID_RE.test(value)) return value;
  return '';
}

/**
 * Resolves the public Firebase Web SDK configuration by combining the bundled
 * `firebase-applet-config.json` defaults with optional `VITE_FIREBASE_*` overrides
 * (useful on Cloudflare Pages without breaking AI Studio or existing builds).
 *
 * Note: Firebase Web API keys are public client identifiers protected by
 * Google Cloud HTTP referrer + API restrictions, Firebase App Check, and
 * Firestore/Storage Security Rules.
 */
export function resolveFirebaseWebConfig(
  baseConfig: FirebaseAppletConfigShape,
  env: FirebaseEnvOverrides = {},
): ResolvedFirebaseWebConfig {
  const apiKey = pickValue(env.VITE_FIREBASE_API_KEY, baseConfig.apiKey);
  const authDomain = pickValue(env.VITE_FIREBASE_AUTH_DOMAIN, baseConfig.authDomain);
  const projectId = pickValue(env.VITE_FIREBASE_PROJECT_ID, baseConfig.projectId);
  const storageBucket = pickValue(env.VITE_FIREBASE_STORAGE_BUCKET, baseConfig.storageBucket);
  const messagingSenderId = pickValue(
    env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    baseConfig.messagingSenderId,
  );
  const appId = pickValue(env.VITE_FIREBASE_APP_ID, baseConfig.appId);
  const measurementId = pickValue(env.VITE_FIREBASE_MEASUREMENT_ID, baseConfig.measurementId);
  const envDbTrimmed =
    typeof env.VITE_FIREBASE_DATABASE_ID === 'string' ? env.VITE_FIREBASE_DATABASE_ID.trim() : '';
  const sanitizedEnvDb = sanitizeFirestoreDatabaseId(envDbTrimmed);
  const sanitizedBaseDb = sanitizeFirestoreDatabaseId(baseConfig.firestoreDatabaseId);
  const useValidEnvDb =
    envDbTrimmed.length > 0 && (envDbTrimmed === '(default)' || sanitizedEnvDb.length > 0);
  const firestoreDatabaseId = {
    value: useValidEnvDb ? sanitizedEnvDb : sanitizedBaseDb,
    usedOverride: useValidEnvDb,
  };
  const recaptchaSiteKey = pickValue(
    env.VITE_FIREBASE_APP_CHECK_SITE_KEY,
    baseConfig.recaptchaSiteKey,
  );

  const overrideFlags = [
    apiKey.usedOverride,
    authDomain.usedOverride,
    projectId.usedOverride,
    storageBucket.usedOverride,
    messagingSenderId.usedOverride,
    appId.usedOverride,
    measurementId.usedOverride,
    firestoreDatabaseId.usedOverride,
  ];
  const anyOverride = overrideFlags.some(Boolean);
  const coreAllOverride = [
    apiKey.usedOverride,
    authDomain.usedOverride,
    projectId.usedOverride,
    appId.usedOverride,
  ].every(Boolean);

  return {
    projectId: projectId.value,
    appId: appId.value,
    apiKey: apiKey.value,
    authDomain: authDomain.value,
    firestoreDatabaseId: firestoreDatabaseId.value,
    storageBucket: storageBucket.value,
    messagingSenderId: messagingSenderId.value,
    measurementId: measurementId.value,
    oAuthClientId: (baseConfig.oAuthClientId ?? '').trim(),
    recaptchaSiteKey: recaptchaSiteKey.value,
    source: !anyOverride ? 'applet-config' : coreAllOverride ? 'env-override' : 'mixed',
  };
}

export function isLocalDevelopmentHost(hostname?: string | null): boolean {
  const clean = (hostname ?? '').trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '[::1]' ||
    clean.endsWith('.localhost')
  );
}

/**
 * Resolves optional Firebase App Check settings.
 * App Check stays inactive unless a reCAPTCHA Enterprise site key is explicitly provided,
 * allowing safe monitored rollout without disrupting live Authentication or Firestore sessions.
 * Debug mode is strictly restricted to local development hosts and forbidden in production builds.
 */
export function resolveAppCheckConfig(params: {
  siteKey?: string;
  isProduction: boolean;
  hostname?: string;
  debugTokenFlag?: string;
}): ResolvedAppCheckConfig {
  const siteKey = typeof params.siteKey === 'string' ? params.siteKey.trim() : '';
  const enabled = siteKey.length > 0;
  const normalizedFlag =
    typeof params.debugTokenFlag === 'string' ? params.debugTokenFlag.trim().toLowerCase() : '';
  const allowDebugToken =
    enabled &&
    !params.isProduction &&
    isLocalDevelopmentHost(params.hostname) &&
    normalizedFlag !== 'false';

  return {
    enabled,
    siteKey,
    provider: enabled ? 'recaptcha_enterprise' : 'none',
    allowDebugToken,
  };
}

/**
 * Returns non-sensitive diagnostics for Firebase config without ever exposing the API key.
 */
export function redactFirebaseConfigForDiagnostics(config: ResolvedFirebaseWebConfig): {
  projectId: string;
  authDomain: string;
  storageBucket: string;
  databaseId: string;
  hasApiKey: boolean;
  hasMeasurementId: boolean;
  hasRecaptchaSiteKey: boolean;
  source: ResolvedFirebaseWebConfig['source'];
} {
  return {
    projectId: config.projectId,
    authDomain: config.authDomain,
    storageBucket: config.storageBucket,
    databaseId: config.firestoreDatabaseId || '(default)',
    hasApiKey: config.apiKey.length > 0,
    hasMeasurementId: config.measurementId.length > 0,
    hasRecaptchaSiteKey: config.recaptchaSiteKey.length > 0,
    source: config.source,
  };
}
