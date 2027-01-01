import { CheckCircle2, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import type { UsePWAInstallState } from '../hooks/usePWAInstall';
import type { Language } from '../types/vsg';
import { BrandLogo } from './BrandLogo';
import { Button, GlassCard, ModalPortal } from './ui/GlassPrimitives';

interface InstallAppBannerProps {
  install: UsePWAInstallState;
  lang: Language;
}

/**
 * Dismissible install banner shown only when not already running standalone
 * and the platform supports installation (Android/desktop prompt or iOS Safari).
 */
export function InstallAppBanner({ install, lang }: InstallAppBannerProps) {
  if (install.isStandalone || install.dismissed) return null;
  if (install.platform === 'unsupported' || install.platform === 'installed') return null;

  return (
    <div className="mb-5 glass-surface rounded-2xl px-4 py-3 border border-teal-500/25 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="shrink-0 hidden xs:flex">
          <BrandLogo size="sm" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {lang === 'dv' ? 'ވީއެސްޖީ ކަނެކްޓް އިންސްޓޯލްކުރައްވާ' : 'Install VSG Connect'}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 line-clamp-1">
            {install.platform === 'ios_safari'
              ? lang === 'dv'
                ? 'އެޕް ގޮތަށް ބޭނުންކުރުމަށް ހޯމް ސްކްރީނަށް އިތުރުކޮށްލައްވާ.'
                : 'Add to your Home Screen for quick app-like access and alerts.'
              : lang === 'dv'
                ? 'އަވަސްކޮށް ބޭނުންކުރުމަށް ފޯނަށް ނުވަތަ ކޮމްޕިއުޓަރަށް އިންސްޓޯލްކުރައްވާ.'
                : 'Install for instant launch, offline support, and push updates.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          size="sm"
          disabled={install.installing}
          onClick={() => {
            if (install.platform === 'ios_safari') {
              install.setIosGuideOpen(true);
            } else {
              void install.promptInstall();
            }
          }}
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {install.platform === 'ios_safari'
              ? lang === 'dv'
                ? 'ގޮތް ބައްލަވާ'
                : 'How to Install'
              : lang === 'dv'
                ? 'އިންސްޓޯލް'
                : 'Install'}
          </span>
          <span className="sm:hidden">{lang === 'dv' ? 'އިންސްޓޯލް' : 'Install'}</span>
        </Button>
        <button
          type="button"
          aria-label="Dismiss install prompt"
          onClick={install.dismissBanner}
          className="min-w-[34px] min-h-[34px] rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

interface InstallAppSettingsCardProps {
  install: UsePWAInstallState;
  lang: Language;
}

/**
 * Permanent entry point inside Profile / Settings so users who dismissed the
 * banner can still install VSG Connect on Android, desktop, or iOS Safari.
 */
export function InstallAppSettingsCard({ install, lang }: InstallAppSettingsCardProps) {
  return (
    <GlassCard variant="solid" className="p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-4 h-4 text-teal-500 shrink-0" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'dv' ? 'އެޕް އިންސްޓޯލްކުރުން' : 'Install VSG Connect App'}
          </h2>
        </div>
        {install.isStandalone && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-500 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {lang === 'dv' ? 'އިންސްޓޯލްކުރެވިފައި' : 'Installed'}
          </span>
        )}
      </div>

      {install.isStandalone ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {lang === 'dv'
            ? 'ތިޔަ ބޭފުޅާ VSG Connect ބޭނުންކުރައްވަނީ އިންސްޓޯލްކުރެވިފައިވާ އެޕް ގޮތުގައެވެ.'
            : 'You are currently running VSG Connect as an installed app on this device.'}
        </p>
      ) : install.platform === 'ios_safari' ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {lang === 'dv'
              ? 'iPhone ނުވަތަ iPad ގައި Safari މެދުވެރިކޮށް VSG Connect ހޯމް ސްކްރީނަށް އިތުރުކުރެވޭނެއެވެ. iOS ގައި push notification ލިބުމަށްވެސް އެޕް ހޯމް ސްކްރީނަށް އިތުރުކުރަން ޖެހެއެވެ.'
              : 'On iPhone or iPad, install VSG Connect from Safari to your Home Screen. Apple requires Home Screen installation before web push notifications can be enabled (iOS 16.4+).'}
          </p>
          <Button size="sm" onClick={() => install.setIosGuideOpen(true)}>
            <Share className="w-3.5 h-3.5" />
            {lang === 'dv' ? 'އިންސްޓޯލްކުރާނެ ގޮތް' : 'View iPhone / iPad Instructions'}
          </Button>
        </div>
      ) : install.platform === 'android_or_desktop' ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {lang === 'dv'
              ? 'ހޯމް ސްކްރީނުން އަވަހަށް ހުޅުވުމަށާއި އޮފްލައިން ސަޕޯޓް ހޯދުމަށް VSG Connect އިންސްޓޯލްކުރައްވާ.'
              : 'Install VSG Connect on this device for full-screen launch, offline fallback support, and faster access.'}
          </p>
          <Button
            size="sm"
            disabled={install.installing}
            onClick={() => {
              install.resetDismissed();
              void install.promptInstall();
            }}
          >
            <Download className="w-3.5 h-3.5" />
            {install.installing
              ? lang === 'dv'
                ? 'އިންސްޓޯލް ވަނީ...'
                : 'Installing...'
              : lang === 'dv'
                ? 'އެޕް އިންސްޓޯލްކުރައްވާ'
                : 'Install App'}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {lang === 'dv'
            ? 'މި ބްރައުޒާގައި އޮޓޮމެޓިކް އިންސްޓޯލް ޕްރޮމްޕްޓް ނެތެވެ. Chrome، Edge، ނުވަތަ iOS Safari ބޭނުންކުރައްވައިގެން ބްރައުޒާ މެނޫއިން "Install app" ނުވަތަ "Add to Home Screen" ޚިޔާރުކުރައްވާ.'
            : 'Automatic installation is not offered by this browser session. Open VSG Connect in Chrome, Edge, or iOS Safari and use the browser menu ("Install app" or "Add to Home Screen").'}
        </p>
      )}
    </GlassCard>
  );
}

interface IosInstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
}

export function IosInstallGuideModal({ open, onClose, lang }: IosInstallGuideModalProps) {
  if (!open) return null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lang === 'dv' ? 'ހޯމް ސްކްރީނަށް އިތުރުކުރުން' : 'Install VSG Connect on iPhone and iPad'}
        className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-2.5 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-md max-h-[90svh] overflow-y-auto no-scrollbar glass-panel-strong rounded-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 text-slate-900 dark:text-slate-100 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold">
              {lang === 'dv' ? 'ހޯމް ސްކްރީނަށް އިތުރުކުރުން' : 'Install VSG Connect on iPhone & iPad'}
            </h3>
            <button
              type="button"
              aria-label="Close modal"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        <div className="flex items-center gap-3 pb-2 border-b border-slate-900/10 dark:border-white/10">
          <BrandLogo size="sm" />
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">VSG Connect</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'dv' ? 'Safari މެދުވެރިކޮށް އިންސްޓޯލްކުރައްވާ' : 'Add from Safari in 3 quick steps'}
            </p>
          </div>
        </div>

        <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-teal-500/15 text-teal-600 dark:text-teal-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <span className="flex-1">
              {lang === 'dv' ? (
                <>Safari ގެ ތިރީގައި ހުންނަ <strong>Share</strong> އައިކަންއަށް ފިތާލައްވާ.</>
              ) : (
                <>
                  Tap the <strong className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 inline text-teal-500" /> Share</strong> button in Safari&apos;s toolbar.
                </>
              )}
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-teal-500/15 text-teal-600 dark:text-teal-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <span className="flex-1">
              {lang === 'dv' ? (
                <>ތިރިއަށް ސްކްރޯލްކޮށް <strong>Add to Home Screen</strong> ޚިޔާރުކުރައްވާ.</>
              ) : (
                <>
                  Scroll down and tap <strong className="inline-flex items-center gap-1"><PlusSquare className="w-3.5 h-3.5 inline text-teal-500" /> Add to Home Screen</strong>.
                </>
              )}
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-6 h-6 rounded-full bg-teal-500/15 text-teal-600 dark:text-teal-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <span className="flex-1">
              {lang === 'dv' ? (
                <>މަތީ ކަނާތްފަރާތުގައި ހުންނަ <strong>Add</strong> އަށް ފިތާލައްވާ.</>
              ) : (
                <>
                  Tap <strong>Add</strong> in the top-right corner to place VSG Connect on your Home Screen.
                </>
              )}
            </span>
          </li>
        </ol>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-1 border-t border-slate-900/10 dark:border-white/10">
          {lang === 'dv'
            ? 'ނޯޓް: iOS 16.4 ނުވަތަ އެއަށްވުރެ ފަހުގެ ވާޝަންތަކުގައި، ހޯމް ސްކްރީނުން އެޕް ހުޅުވުމަށްފަހު ޕްރޮފައިލް ސެޓިންގްސްއިން push notification އޮން ކުރެވޭނެއެވެ.'
            : 'Note: On iOS 16.4+, once launched from your Home Screen, you can opt in to push notifications inside Profile & Settings.'}
        </p>

          <div className="flex justify-end">
            <Button size="sm" onClick={onClose}>
              {lang === 'dv' ? 'ހަމަޖެހުނު' : 'Got it'}
            </Button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
