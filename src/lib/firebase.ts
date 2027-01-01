import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAnalytics,
  isSupported,
  setAnalyticsCollectionEnabled,
  type Analytics,
} from 'firebase/analytics';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import appletFirebaseConfig from '../../firebase-applet-config.json';
import {
  resolveAppCheckConfig,
  resolveFirebaseWebConfig,
} from '../utils/firebaseConfig';
import { isFirestoreUnavailableError } from '../utils/firestoreErrors';
import { hasOptionalAnalyticsConsent } from '../utils/privacyConsent';

export { isFirestoreUnavailableError } from '../utils/firestoreErrors';

export const firebaseConfig = resolveFirebaseWebConfig(appletFirebaseConfig, {
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  VITE_FIREBASE_MEASUREMENT_ID: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined,
  VITE_FIREBASE_DATABASE_ID: import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined,
  VITE_FIREBASE_APP_CHECK_SITE_KEY: import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY as string | undefined,
});

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

const appCheckConfig = resolveAppCheckConfig({
  siteKey: firebaseConfig.recaptchaSiteKey,
  isProduction: !import.meta.env.DEV,
  hostname: typeof window !== 'undefined' ? window.location.hostname : '',
  debugTokenFlag: import.meta.env.DEV
    ? (import.meta.env.VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN as string | undefined)
    : undefined,
});

let appCheckInstance: AppCheck | null = null;
if (typeof window !== 'undefined' && appCheckConfig.enabled) {
  try {
    // Guarded directly with import.meta.env.DEV so Vite strips all debug-provider code from production builds.
    if (import.meta.env.DEV && appCheckConfig.allowDebugToken) {
      (
        self as typeof globalThis & {
          FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean;
        }
      ).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(appCheckConfig.siteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    // Keep app operational during monitored rollout if App Check fails to initialize
    appCheckInstance = null;
  }
}

export function getAppCheckStatus(): {
  configured: boolean;
  initialized: boolean;
  provider: 'recaptcha_enterprise' | 'none';
  debugMode: boolean;
} {
  return {
    configured: appCheckConfig.enabled,
    initialized: appCheckInstance !== null,
    provider: appCheckConfig.provider,
    debugMode: Boolean(import.meta.env.DEV && appCheckConfig.allowDebugToken),
  };
}

export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

let analyticsInstance: Analytics | null = null;
let analyticsInitPromise: Promise<Analytics | null> | null = null;

/**
 * Initializes Firebase Analytics strictly after explicit user opt-in consent.
 * Never activates optional tracking prior to consent.
 */
export async function syncAnalyticsConsent(enabled: boolean): Promise<Analytics | null> {
  if (typeof window === 'undefined' || !firebaseConfig.measurementId) {
    return null;
  }
  if (!enabled) {
    if (analyticsInstance) {
      try {
        setAnalyticsCollectionEnabled(analyticsInstance, false);
      } catch {
        // Ignore SDK cleanup errors
      }
    }
    return null;
  }
  if (analyticsInstance) {
    try {
      setAnalyticsCollectionEnabled(analyticsInstance, true);
    } catch {
      // Ignore toggle errors
    }
    return analyticsInstance;
  }
  if (!analyticsInitPromise) {
    analyticsInitPromise = isSupported()
      .then((supported) => {
        if (!supported) return null;
        analyticsInstance = getAnalytics(app);
        setAnalyticsCollectionEnabled(analyticsInstance, true);
        return analyticsInstance;
      })
      .catch(() => null);
  }
  return analyticsInitPromise;
}

export const analyticsPromise: Promise<Analytics | null> =
  typeof window !== 'undefined' && hasOptionalAnalyticsConsent()
    ? syncAnalyticsConsent(true)
    : Promise.resolve(null);

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const signInWithCustomTokenAuth = (token: string) => signInWithCustomToken(auth, token);
export const signInWithEmailPassword = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email.trim(), password);
export const createAccountWithEmailPassword = (email: string, password: string) =>
  createUserWithEmailAndPassword(auth, email.trim(), password);
export const sendVerificationEmailToUser = (user: User) => sendEmailVerification(user);
export const sendPasswordResetEmailToUser = (email: string) =>
  sendPasswordResetEmail(auth, email.trim());
export const refreshCurrentUser = async (user: User) => {
  await reload(user);
  await user.getIdToken(true);
  return user;
};
export const logOut = () => signOut(auth);

export type { User as FirebaseUserType };


export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const isProd = import.meta.env.PROD;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: isProd ? 'Request could not be completed.' : rawMessage,
    authInfo: isProd
      ? {
          userId: auth.currentUser?.uid,
          emailVerified: auth.currentUser?.emailVerified,
          isAnonymous: auth.currentUser?.isAnonymous,
        }
      : {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
          emailVerified: auth.currentUser?.emailVerified,
          isAnonymous: auth.currentUser?.isAnonymous,
          tenantId: auth.currentUser?.tenantId,
          providerInfo:
            auth.currentUser?.providerData?.map((provider) => ({
              providerId: provider.providerId,
              email: provider.email,
            })) || [],
        },
    operationType,
    path: isProd ? null : path,
  };
  if (isFirestoreUnavailableError(error)) {
    console.warn('Firestore service unavailable.');
  } else if (isProd) {
    console.error('Firestore operation failed:', operationType);
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Firestore connection check timed out')), 5000),
      ),
    ]);
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}
