import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Info,
  Share,
} from 'lucide-react';
import {
  disablePushForUser,
  enablePushForUser,
  fetchUserNotificationPreferences,
  getPushSupportReport,
  saveUserNotificationPreferences,
  type PushSupportReport,
} from '../services/pushNotificationsService';
import type { Language, NotificationCategory } from '../types/vsg';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_CATEGORIES,
} from '../utils/notifications';
import { handleApiError } from '../utils/errorClassification';
import { Button, GlassCard, StatusIndicator } from './ui/GlassPrimitives';

interface NotificationSettingsSectionProps {
  uid: string;
  lang: Language;
  onOpenIosGuide?: () => void;
}

export function NotificationSettingsSection({
  uid,
  lang,
  onOpenIosGuide,
}: NotificationSettingsSectionProps) {
  const [support, setSupport] = useState<PushSupportReport | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [categories, setCategories] = useState<Record<NotificationCategory, boolean>>({
    ...DEFAULT_NOTIFICATION_PREFERENCES,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [report, prefs] = await Promise.all([
          getPushSupportReport(),
          fetchUserNotificationPreferences(uid).catch(() => null),
        ]);
        if (!active) return;
        setSupport(report);
        if (prefs) {
          setPushEnabled(prefs.pushEnabled && report.permission === 'granted');
          setCategories(prefs.categories);
        } else {
          setPushEnabled(false);
          setCategories({ ...DEFAULT_NOTIFICATION_PREFERENCES });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [uid]);

  const handleEnablePush = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await enablePushForUser(uid, categories);
      const updatedSupport = await getPushSupportReport();
      setSupport(updatedSupport);
      if (result.ok) {
        setPushEnabled(true);
        setNotice({ tone: 'success', text: result.message });
      } else if (result.permission === 'granted') {
        setPushEnabled(true);
        setNotice({ tone: 'warning', text: result.message });
      } else {
        setPushEnabled(false);
        setNotice({ tone: 'danger', text: result.message });
      }
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'notifications.enable',
        fallbackMessage: 'Could not enable notifications right now. Please try again.',
      });
      setNotice({ tone: 'danger', text: userMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePush = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await disablePushForUser(uid, categories);
      setPushEnabled(false);
      setNotice({
        tone: 'success',
        text:
          lang === 'dv'
            ? 'މި ޑިވައިސްއަށް push notification ބަންދުކުރެވިއްޖެ.'
            : 'Push notifications disabled for this device.',
      });
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'notifications.disable',
        fallbackMessage: 'Could not disable notifications right now. Please try again.',
      });
      setNotice({ tone: 'danger', text: userMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCategory = async (key: NotificationCategory) => {
    if (busy) return;
    const nextCategories = {
      ...categories,
      [key]: !categories[key],
    };
    setCategories(nextCategories);
    setBusy(true);
    setNotice(null);
    try {
      await saveUserNotificationPreferences(uid, {
        pushEnabled,
        categories: nextCategories,
        permissionState: support?.permission ?? 'unsupported',
      });
    } catch (err) {
      setCategories(categories);
      const { userMessage } = handleApiError(err, {
        context: 'notifications.savePrefs',
        fallbackMessage: 'Could not save notification preferences.',
      });
      setNotice({ tone: 'danger', text: userMessage });
    } finally {
      setBusy(false);
    }
  };

  const permissionStatus = support?.permission ?? 'unsupported';
  const statusTone =
    pushEnabled && permissionStatus === 'granted'
      ? 'success'
      : permissionStatus === 'denied'
        ? 'danger'
        : 'neutral';
  const statusLabel =
    pushEnabled && permissionStatus === 'granted'
      ? lang === 'dv'
        ? 'ހުޅުވިފައި'
        : 'Enabled'
      : permissionStatus === 'denied'
        ? lang === 'dv'
          ? 'ބްލޮކްކުރެވިފައި'
          : 'Blocked'
        : lang === 'dv'
          ? 'ބަންދު'
          : 'Off';

  return (
    <GlassCard variant="solid" className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-teal-500 shrink-0" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'dv' ? 'ނޮޓިފިކޭޝަން ސެޓިންގްސް' : 'Push Notification Preferences'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'dv'
              ? 'ތިޔަ ބޭފުޅާ ބޭނުންވާ އަޕްޑޭޓްތައް മാത്രം ލިބޭގޮތަށް ސެޓްކުރައްވާ.'
              : 'Choose which official VSG Connect updates you want to receive. We never request permission automatically on page load.'}
          </p>
        </div>
        {!loading && <StatusIndicator tone={statusTone} label={statusLabel} />}
      </div>

      {loading ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Checking notification support on this device...
        </p>
      ) : (
        <>
          {/* iOS Safari non-standalone notice */}
          {support?.requiresIosInstall && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200 space-y-2.5">
              <div className="flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <p className="leading-relaxed">
                  {lang === 'dv'
                    ? 'iPhone ނުވަތަ iPad ގައި push notification ލިބުމަށް Safari އިން VSG Connect ހޯމް ސްކްރީނަށް އިތުރުކުރަން ޖެހެއެވެ (iOS 16.4+).'
                    : 'On iPhone & iPad (iOS 16.4+), Safari requires adding VSG Connect to your Home Screen before push notifications can be enabled.'}
                </p>
              </div>
              {onOpenIosGuide && (
                <Button size="sm" variant="secondary" onClick={onOpenIosGuide}>
                  <Share className="w-3.5 h-3.5" />
                  {lang === 'dv' ? 'ހޯމް ސްކްރީނަށް އިތުރުކުރާނެ ގޮތް' : 'View Install Steps'}
                </Button>
              )}
            </div>
          )}

          {/* Blocked permission instructions */}
          {!support?.requiresIosInstall && permissionStatus === 'denied' && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold">
                  {lang === 'dv' ? 'ބްރައުޒާއިން ނޮޓިފިކޭޝަން ބްލޮކްކޮށްފައި' : 'Notifications are blocked in browser settings'}
                </p>
                <p>
                  Open your browser site settings for VSG Connect, change Notifications from
                  &quot;Block&quot; to &quot;Allow&quot;, then reload this page and enable notifications again.
                </p>
              </div>
            </div>
          )}

          {/* Unsupported or missing VAPID key notice */}
          {!support?.requiresIosInstall && !support?.supported && permissionStatus !== 'denied' && (
            <div className="rounded-xl border border-slate-900/10 dark:border-white/12 bg-slate-900/5 dark:bg-white/5 p-3.5 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
              <p>{support?.reason ?? 'Web Push notifications are not supported in this browser.'}</p>
            </div>
          )}

          {support?.supported && !support.vapidConfigured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              <p className="leading-relaxed">
                You can save your category preferences now, but live push delivery requires the
                administrator to configure <code className="font-mono text-[11px]">VITE_FIREBASE_VAPID_KEY</code> and a backend FCM sender.
              </p>
            </div>
          )}

          {/* Explicit Opt-in / Opt-out Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            {pushEnabled ? (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleDisablePush()}>
                <BellOff className="w-3.5 h-3.5" />
                {busy
                  ? 'Updating...'
                  : lang === 'dv'
                    ? 'ނޮޓިފިކޭޝަން ބަންދުކުރައްވާ'
                    : 'Disable Push Notifications'}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={busy || !support?.supported || permissionStatus === 'denied'}
                onClick={() => void handleEnablePush()}
              >
                <Bell className="w-3.5 h-3.5" />
                {busy
                  ? 'Enabling...'
                  : lang === 'dv'
                    ? 'ނޮޓިފިކޭޝަން ހުޅުއްވާ'
                    : 'Enable Push Notifications'}
              </Button>
            )}
          </div>

          {notice && (
            <div
              role="status"
              className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
                notice.tone === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                  : notice.tone === 'warning'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              }`}
            >
              {notice.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {/* Category Preferences */}
          <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {lang === 'dv' ? 'ނޮޓިފިކޭޝަން ބާވަތްތައް' : 'Notification Categories'}
            </h3>
            <div className="divide-y divide-slate-900/8 dark:divide-white/8">
              {NOTIFICATION_CATEGORIES.map((cat) => {
                const checked = categories[cat.key];
                return (
                  <label
                    key={cat.key}
                    className="py-2.5 flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {lang === 'dv' ? cat.labelDv : cat.labelEn}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lang === 'dv' ? cat.descriptionDv : cat.descriptionEn}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy}
                      onChange={() => void handleToggleCategory(cat.key)}
                      className="w-4 h-4 accent-teal-500 shrink-0 cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </>
      )}
    </GlassCard>
  );
}
