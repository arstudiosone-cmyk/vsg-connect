export type InstallPlatform = 'installed' | 'ios_safari' | 'android_or_desktop' | 'unsupported';

const INSTALL_DISMISS_STORAGE_KEY = 'vsg_pwa_install_dismissed_at';
const INSTALL_DISMISS_COOLDOWN_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface NavigatorWithStandalone {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
}

export function isStandaloneMode(params: {
  displayModeStandalone?: boolean;
  navigatorStandalone?: boolean;
  referrer?: string;
}): boolean {
  if (params.displayModeStandalone === true) return true;
  if (params.navigatorStandalone === true) return true;
  if (typeof params.referrer === 'string' && params.referrer.startsWith('android-app://')) {
    return true;
  }
  return false;
}

export function detectIsIosDevice(nav: NavigatorWithStandalone): boolean {
  const ua = nav.userAgent ?? '';
  const platform = nav.platform ?? '';
  const maxTouchPoints = nav.maxTouchPoints ?? 0;
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh in UA with touch points
  if (/MacIntel/i.test(platform) && maxTouchPoints > 1) return true;
  return false;
}

export function detectIsIosSafari(nav: NavigatorWithStandalone): boolean {
  if (!detectIsIosDevice(nav)) return false;
  const ua = nav.userAgent ?? '';
  // Exclude third-party iOS browsers that cannot add true standalone PWAs reliably
  if (/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|Line/i.test(ua)) {
    return false;
  }
  return /Safari/i.test(ua);
}

export function detectInstallPlatform(params: {
  standalone: boolean;
  nav: NavigatorWithStandalone;
  hasBeforeInstallPrompt: boolean;
}): InstallPlatform {
  if (params.standalone) return 'installed';
  if (detectIsIosSafari(params.nav)) return 'ios_safari';
  if (params.hasBeforeInstallPrompt) return 'android_or_desktop';
  return 'unsupported';
}

export function isInstallDismissedRecently(
  dismissedAtRaw: string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!dismissedAtRaw) return false;
  const parsed = Number(dismissedAtRaw);
  if (!Number.isFinite(parsed) || parsed <= 0) return false;
  return nowMs - parsed < INSTALL_DISMISS_COOLDOWN_MS;
}

export function readInstallDismissed(): boolean {
  try {
    return isInstallDismissedRecently(window.localStorage.getItem(INSTALL_DISMISS_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function persistInstallDismissed(nowMs = Date.now()): void {
  try {
    window.localStorage.setItem(INSTALL_DISMISS_STORAGE_KEY, String(nowMs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearInstallDismissed(): void {
  try {
    window.localStorage.removeItem(INSTALL_DISMISS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isCurrentWindowStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const displayModeStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const nav = window.navigator as NavigatorWithStandalone;
  return isStandaloneMode({
    displayModeStandalone,
    navigatorStandalone: nav.standalone === true,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
  });
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

/**
 * Registers the single unified VSG Connect service worker at /sw.js.
 * Safe to call repeatedly — returns the same singleton registration promise.
 * Never registers competing workers (such as firebase-messaging-sw.js).
 */
export function registerUnifiedServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in window.navigator)) {
    return Promise.resolve(null);
  }
  if (!window.isSecureContext && window.location.hostname !== 'localhost') {
    return Promise.resolve(null);
  }
  if (swRegistrationPromise) return swRegistrationPromise;

  swRegistrationPromise = window.navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((registration) => {
      // Periodically trigger silent background update check without interrupting users
      registration.update().catch(() => {});
      return registration;
    })
    .catch((err: unknown) => {
      if (typeof import.meta !== 'undefined' && !import.meta.env?.PROD) {
        console.warn('Service worker registration failed:', err);
      }
      swRegistrationPromise = null;
      return null;
    });

  return swRegistrationPromise;
}

export async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in window.navigator)) {
    return null;
  }
  const existing = await registerUnifiedServiceWorker();
  if (existing) return existing;
  try {
    return await window.navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}
