import { useState } from 'react';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildConsentState,
  savePrivacyConsent,
  type PrivacyConsentState,
} from '../utils/privacyConsent';
import { syncAnalyticsConsent } from '../lib/firebase';
import type { PolicySlug } from '../utils/legalPolicies';
import { Button, ModalPortal } from './ui/GlassPrimitives';

interface PrivacyConsentManagerProps {
  consent: PrivacyConsentState | null;
  preferencesOpen: boolean;
  onConsentSaved: (next: PrivacyConsentState) => void;
  onOpenPreferences: () => void;
  onClosePreferences: () => void;
  onOpenPolicy: (slug: PolicySlug) => void;
}

export function PrivacyConsentManager({
  consent,
  preferencesOpen,
  onConsentSaved,
  onOpenPreferences,
  onClosePreferences,
  onOpenPolicy,
}: PrivacyConsentManagerProps) {
  const [functionalDraft, setFunctionalDraft] = useState<boolean>(consent?.functional ?? true);
  const [analyticsDraft, setAnalyticsDraft] = useState<boolean>(consent?.analytics ?? false);

  const commit = (choices: { functional: boolean; analytics: boolean }, source: 'banner' | 'preferences') => {
    const next = buildConsentState(choices, source);
    savePrivacyConsent(next);
    void syncAnalyticsConsent(next.analytics);
    onConsentSaved(next);
    onClosePreferences();
  };

  const openModalWithCurrent = () => {
    setFunctionalDraft(consent?.functional ?? true);
    setAnalyticsDraft(consent?.analytics ?? false);
    onOpenPreferences();
  };

  return (
    <>
      {/* Non-deceptive Liquid Glass Consent Banner (shown only before user chooses) */}
      <AnimatePresence>
        {!consent && !preferencesOpen && (
          <motion.aside
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Cookie and privacy preferences"
            className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 inset-x-3 sm:inset-x-6 z-50 pointer-events-none"
          >
            <div className="pointer-events-auto max-w-4xl mx-auto rounded-2xl glass-elevated liquid-specular p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl glass-control flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                  <Cookie className="w-4 h-4" />
                </span>
                <div className="space-y-1 text-xs sm:text-[13px] leading-relaxed">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Your Privacy Choices
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    VSG Connect uses essential browser storage for sign-in and security. Optional
                    analytics stay off unless you choose to enable them. Review our{' '}
                    <button
                      type="button"
                      onClick={() => onOpenPolicy('cookie-policy')}
                      className="text-teal-700 dark:text-teal-300 underline hover:opacity-80 cursor-pointer"
                    >
                      Cookie Policy
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => onOpenPolicy('privacy-policy')}
                      className="text-teal-700 dark:text-teal-300 underline hover:opacity-80 cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                    .
                  </p>
                </div>
              </div>

              {/* Equal visual weight: Reject Optional, Manage Preferences, Accept Optional */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => commit({ functional: false, analytics: false }, 'banner')}
                  className="flex-1 sm:flex-none whitespace-nowrap"
                >
                  Reject Optional
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={openModalWithCurrent}
                  className="flex-1 sm:flex-none whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Preferences
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => commit({ functional: true, analytics: true }, 'banner')}
                  className="w-full sm:w-auto whitespace-nowrap"
                >
                  Accept Optional
                </Button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Accessible Privacy Preferences Modal */}
      <ModalPortal>
        <AnimatePresence>
          {preferencesOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-label="Manage cookie and storage preferences"
              onClick={(e) => {
                if (e.target === e.currentTarget) onClosePreferences();
              }}
              className="fixed inset-0 z-[90] bg-slate-950/75 flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="glass-elevated liquid-specular w-full max-w-xl rounded-3xl p-6 space-y-5 max-h-[90svh] overflow-y-auto no-scrollbar"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-teal-600 dark:text-teal-400">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Privacy Controls</span>
                    </div>
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                      Cookie & Storage Preferences
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Choose which optional categories VSG Connect may use on this browser. You can
                      update these choices anytime from the footer.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close privacy preferences"
                    onClick={onClosePreferences}
                    className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3">
                  {/* Essential */}
                  <div className="rounded-2xl glass-dashboard p-4 flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Essential Storage & Security
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Required for Firebase Authentication sessions, security tokens, lazy-module
                        stability, and remembering your privacy preference.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                      Always Active
                    </span>
                  </div>

                  {/* Functional */}
                  <label className="rounded-2xl glass-dashboard p-4 flex items-start justify-between gap-4 cursor-pointer">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Functional Preferences
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Remembers non-essential conveniences such as when you dismiss the Install
                        App prompt.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={functionalDraft}
                      onChange={(e) => setFunctionalDraft(e.target.checked)}
                      className="mt-1 h-5 w-5 accent-teal-600 rounded cursor-pointer shrink-0"
                    />
                  </label>

                  {/* Analytics */}
                  <label className="rounded-2xl glass-dashboard p-4 flex items-start justify-between gap-4 cursor-pointer">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Optional Analytics (Firebase / Google Analytics)
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Off by default. When enabled, helps us measure aggregate visits and page
                        performance so we can improve VSG Connect.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={analyticsDraft}
                      onChange={(e) => setAnalyticsDraft(e.target.checked)}
                      className="mt-1 h-5 w-5 accent-teal-600 rounded cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/10 dark:border-white/10">
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        onClosePreferences();
                        onOpenPolicy('cookie-policy');
                      }}
                      className="text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                    >
                      Cookie Policy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClosePreferences();
                        onOpenPolicy('privacy-policy');
                      }}
                      className="text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => commit({ functional: false, analytics: false }, 'preferences')}
                    >
                      Reject Optional
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        commit(
                          { functional: functionalDraft, analytics: analyticsDraft },
                          'preferences',
                        )
                      }
                    >
                      Save Preferences
                    </Button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </>
  );
}
