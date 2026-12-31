export const PRIVACY_CONSENT_STORAGE_KEY = 'vsg_privacy_consent_v1';
export const CURRENT_CONSENT_VERSION = '2026-12-28';

export type ConsentSource = 'banner' | 'preferences';

export interface PrivacyConsentState {
  version: string;
  essential: true;
  functional: boolean;
  analytics: boolean;
  updatedAt: string;
  source: ConsentSource;
}

const OPTIONAL_FUNCTIONAL_KEYS = ['vsg_pwa_install_dismissed_at'] as const;

export function buildConsentState(
  choices: { functional: boolean; analytics: boolean },
  source: ConsentSource,
  nowIso: string = new Date().toISOString(),
): PrivacyConsentState {
  return {
    version: CURRENT_CONSENT_VERSION,
    essential: true,
    functional: Boolean(choices.functional),
    analytics: Boolean(choices.analytics),
    updatedAt: nowIso,
    source,
  };
}

export function parsePrivacyConsent(raw: string | null | undefined): PrivacyConsentState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PrivacyConsentState>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.functional !== 'boolean' || typeof parsed.analytics !== 'boolean') {
      return null;
    }
    if (typeof parsed.version !== 'string' || typeof parsed.updatedAt !== 'string') {
      return null;
    }
    if (parsed.version !== CURRENT_CONSENT_VERSION) {
      return null;
    }
    return {
      version: parsed.version,
      essential: true,
      functional: parsed.functional,
      analytics: parsed.analytics,
      updatedAt: parsed.updatedAt,
      source: parsed.source === 'preferences' ? 'preferences' : 'banner',
    };
  } catch {
    return null;
  }
}

function getSafeLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPrivacyConsent(
  storage?: Pick<Storage, 'getItem'> | null,
): PrivacyConsentState | null {
  const target = storage === undefined ? getSafeLocalStorage() : storage;
  if (!target) return null;
  try {
    return parsePrivacyConsent(target.getItem(PRIVACY_CONSENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function savePrivacyConsent(
  state: PrivacyConsentState,
  storage?: Pick<Storage, 'setItem' | 'removeItem'> | null,
): boolean {
  const target = storage === undefined ? getSafeLocalStorage() : storage;
  if (!target) return false;
  try {
    target.setItem(PRIVACY_CONSENT_STORAGE_KEY, JSON.stringify(state));
    if (!state.functional) {
      for (const key of OPTIONAL_FUNCTIONAL_KEYS) {
        target.removeItem(key);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function hasOptionalAnalyticsConsent(
  storage?: Pick<Storage, 'getItem'> | null,
): boolean {
  const consent = readPrivacyConsent(storage);
  return consent?.analytics === true;
}
