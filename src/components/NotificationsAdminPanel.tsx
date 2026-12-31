import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Info,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  deleteNotificationRecordAdmin,
  fetchAllNotificationPreferencesAdmin,
  fetchAllPushTokensAdmin,
  fetchNotificationHistoryAdmin,
  FIREBASE_VAPID_KEY,
  saveNotificationRecordAdmin,
  updateNotificationStatusAdmin,
} from '../services/pushNotificationsService';
import type {
  NotificationAudienceType,
  NotificationCategory,
  PushDeviceToken,
  PushNotificationRecord,
  UserNotificationPreferences,
  UserProfile,
  UserRole,
} from '../types/vsg';
import { handleApiError } from '../utils/errorClassification';
import {
  buildNotificationIdempotencyKey,
  estimateEligibleRecipientCount,
  formatDeliveryStatusMeta,
  getCategoryLabel,
  NOTIFICATION_CATEGORIES,
  PRESET_NOTIFICATION_DESTINATIONS,
  validateNotificationDraft,
} from '../utils/notifications';
import { classifyBackendAuthResponse } from '../utils/vsgLogic';
import { BrandLogo } from './BrandLogo';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  ModalPortal,
  StatusIndicator,
} from './ui/GlassPrimitives';

interface NotificationsAdminPanelProps {
  currentUser: { uid: string; email: string; displayName: string };
  users: UserProfile[];
  getIdToken?: () => Promise<string | null>;
  adminSessionToken?: string | null;
  onStatus?: (message: string) => void;
  onError?: (message: string) => void;
}

interface BackendSenderStatus {
  checked: boolean;
  available: boolean;
  fcmSenderConfigured: boolean;
  vapidConfigured: boolean;
  message: string;
}

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: 'resident', label: 'Residents' },
  { value: 'business_owner', label: 'Business Owners' },
  { value: 'moderator', label: 'Moderators / Staff' },
  { value: 'superadmin', label: 'Superadmins' },
];

export function NotificationsAdminPanel({
  currentUser,
  users,
  getIdToken,
  adminSessionToken,
  onStatus,
  onError,
}: NotificationsAdminPanelProps) {
  const [history, setHistory] = useState<PushNotificationRecord[]>([]);
  const [prefs, setPrefs] = useState<UserNotificationPreferences[]>([]);
  const [tokens, setTokens] = useState<PushDeviceToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<BackendSenderStatus>({
    checked: false,
    available: false,
    fcmSenderConfigured: false,
    vapidConfigured: FIREBASE_VAPID_KEY.length > 0,
    message: 'Checking notification backend sender status...',
  });

  // Composer state (never prefilled with fake production messages)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('news');
  const [destinationMode, setDestinationMode] = useState<string>('/?section=home');
  const [customDestination, setCustomDestination] = useState('');
  const [audienceType, setAudienceType] = useState<NotificationAudienceType>('all_subscribed');
  const [targetRoles, setTargetRoles] = useState<UserRole[]>(['resident']);
  const [targetUserUids, setTargetUserUids] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState<'send_now' | 'schedule' | null>(null);
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string>('');
  const submitLockRef = useRef(false);

  const onStatusRef = useRef(onStatus);
  const onErrorRef = useRef(onError);
  const getIdTokenRef = useRef(getIdToken);
  useEffect(() => {
    onStatusRef.current = onStatus;
    onErrorRef.current = onError;
    getIdTokenRef.current = getIdToken;
  }, [onStatus, onError, getIdToken]);

  const effectiveDestination =
    destinationMode === '__custom__' ? customDestination.trim() : destinationMode;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [hist, prefList, tokenList] = await Promise.all([
        fetchNotificationHistoryAdmin(),
        fetchAllNotificationPreferencesAdmin(),
        fetchAllPushTokensAdmin(),
      ]);
      setHistory(hist);
      setPrefs(prefList);
      setTokens(tokenList);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'admin.notifications.load',
        fallbackMessage: 'Could not load notification records from Firestore.',
      });
      setLoadError(userMessage);
      onErrorRef.current?.(userMessage);
    } finally {
      setLoading(false);
    }
  }, []);

  const checkBackendStatus = useCallback(async () => {
    try {
      const idToken = getIdTokenRef.current ? await getIdTokenRef.current() : null;
      if (!idToken) {
        setBackendStatus({
          checked: true,
          available: false,
          fcmSenderConfigured: false,
          vapidConfigured: FIREBASE_VAPID_KEY.length > 0,
          message: 'Sign in with a verified Superadmin account to check backend FCM sender status.',
        });
        return;
      }
      const headers: Record<string, string> = { Authorization: `Bearer ${idToken}` };
      if (adminSessionToken) headers['X-Admin-Session'] = adminSessionToken;

      const resp = await fetch('/api/admin/notifications/status', { headers });
      const probe = classifyBackendAuthResponse({
        status: resp.status,
        contentType: resp.headers.get('content-type'),
      });
      if (probe === 'api_absent') {
        setBackendStatus({
          checked: true,
          available: false,
          fcmSenderConfigured: false,
          vapidConfigured: FIREBASE_VAPID_KEY.length > 0,
          message:
            'Static hosting detected (no /api/* backend). Drafts, scheduling records, and audiences save in Firestore; live FCM push dispatch requires a Firebase Cloud Function or backend sender.',
        });
        return;
      }
      if (probe !== 'json_ok') {
        setBackendStatus({
          checked: true,
          available: false,
          fcmSenderConfigured: false,
          vapidConfigured: FIREBASE_VAPID_KEY.length > 0,
          message: 'Backend notification status endpoint could not be verified.',
        });
        return;
      }
      const data = (await resp.json()) as {
        fcmSenderConfigured?: boolean;
        vapidConfigured?: boolean;
        message?: string;
      };
      setBackendStatus({
        checked: true,
        available: true,
        fcmSenderConfigured: Boolean(data.fcmSenderConfigured),
        vapidConfigured: Boolean(data.vapidConfigured || FIREBASE_VAPID_KEY.length > 0),
        message:
          data.message ??
          'Backend sender status retrieved.',
      });
    } catch {
      setBackendStatus({
        checked: true,
        available: false,
        fcmSenderConfigured: false,
        vapidConfigured: FIREBASE_VAPID_KEY.length > 0,
        message: 'Could not reach notification sender status endpoint.',
      });
    }
  }, [adminSessionToken]);

  useEffect(() => {
    void loadAll();
    void checkBackendStatus();
  }, [loadAll, checkBackendStatus]);

  const activeTokenUserUids = useMemo(
    () => new Set(tokens.filter((t) => t.isActive).map((t) => t.uid)),
    [tokens],
  );

  const userRolesByUid = useMemo(() => {
    const map = new Map<string, UserRole>();
    for (const u of users) map.set(u.uid, u.role);
    return map;
  }, [users]);

  const audienceEstimate = useMemo(
    () =>
      estimateEligibleRecipientCount({
        preferences: prefs,
        activeTokenUserUids,
        userRolesByUid,
        category,
        audienceType,
        targetRoles,
        targetUserUids,
      }),
    [prefs, activeTokenUserUids, userRolesByUid, category, audienceType, targetRoles, targetUserUids],
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users.slice(0, 30);
    return users
      .filter(
        (u) =>
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [users, userSearch]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setImageUrl('');
    setCategory('news');
    setDestinationMode('/?section=home');
    setCustomDestination('');
    setAudienceType('all_subscribed');
    setTargetRoles(['resident']);
    setTargetUserUids([]);
    setScheduledFor('');
    setFormErrors({});
    setConfirmOpen(null);
    setPendingIdempotencyKey('');
  };

  const loadRecordIntoComposer = (rec: PushNotificationRecord) => {
    setEditingId(rec.status === 'draft' || rec.status === 'scheduled' ? rec.id : null);
    setTitle(rec.title);
    setBody(rec.body);
    setImageUrl(rec.imageUrl ?? '');
    setCategory(rec.category);
    const matchesPreset = PRESET_NOTIFICATION_DESTINATIONS.some((p) => p.value === rec.destination);
    if (matchesPreset) {
      setDestinationMode(rec.destination);
      setCustomDestination('');
    } else {
      setDestinationMode('__custom__');
      setCustomDestination(rec.destination);
    }
    setAudienceType(rec.audienceType);
    setTargetRoles(rec.targetRoles ?? ['resident']);
    setTargetUserUids(rec.targetUserUids ?? []);
    setScheduledFor(rec.scheduledFor ?? '');
    setFormErrors({});
  };

  const openConfirmModal = (mode: 'send_now' | 'schedule') => {
    const result = validateNotificationDraft(
      {
        title,
        body,
        imageUrl,
        category,
        destination: effectiveDestination,
        audienceType,
        targetRoles,
        targetUserUids,
        scheduledFor,
      },
      mode,
    );
    setFormErrors(result.errors);
    if (!result.valid) return;

    const nonce =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 12)
        : String(Date.now());
    setPendingIdempotencyKey(
      buildNotificationIdempotencyKey(currentUser.uid, title, category, nonce),
    );
    setConfirmOpen(mode);
  };

  const handleSaveDraft = async () => {
    if (busy || submitLockRef.current) return;
    const validation = validateNotificationDraft(
      {
        title,
        body,
        imageUrl,
        category,
        destination: effectiveDestination,
        audienceType,
        targetRoles,
        targetUserUids,
      },
      'draft',
    );
    setFormErrors(validation.errors);
    if (!validation.valid || !validation.sanitizedDestination) return;

    submitLockRef.current = true;
    setBusy(true);
    try {
      const idemp = buildNotificationIdempotencyKey(
        currentUser.uid,
        title,
        category,
        `draft_${Date.now()}`,
      );
      await saveNotificationRecordAdmin({
        existingId: editingId ?? undefined,
        title,
        body,
        imageUrl: validation.sanitizedImageUrl ?? undefined,
        category,
        destination: validation.sanitizedDestination,
        audienceType,
        targetRoles: audienceType === 'role_group' ? targetRoles : undefined,
        targetUserUids: audienceType === 'specific_users' ? targetUserUids : undefined,
        status: 'draft',
        idempotencyKey: idemp,
        createdByUid: currentUser.uid,
        createdByEmail: currentUser.email,
        estimatedEligible: audienceEstimate.matchingPreferences,
        targetTokens: audienceEstimate.subscribedWithToken,
      });
      await loadAll();
      resetForm();
      onStatusRef.current?.('Notification draft saved.');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'admin.notifications.saveDraft',
        fallbackMessage: 'Could not save notification draft.',
      });
      onErrorRef.current?.(userMessage);
    } finally {
      setBusy(false);
      submitLockRef.current = false;
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmOpen || busy || submitLockRef.current) return;
    const mode = confirmOpen;
    const validation = validateNotificationDraft(
      {
        title,
        body,
        imageUrl,
        category,
        destination: effectiveDestination,
        audienceType,
        targetRoles,
        targetUserUids,
        scheduledFor,
      },
      mode,
    );
    if (!validation.valid || !validation.sanitizedDestination) {
      setFormErrors(validation.errors);
      setConfirmOpen(null);
      return;
    }

    submitLockRef.current = true;
    setBusy(true);
    try {
      if (mode === 'schedule') {
        await saveNotificationRecordAdmin({
          existingId: editingId ?? undefined,
          title,
          body,
          imageUrl: validation.sanitizedImageUrl ?? undefined,
          category,
          destination: validation.sanitizedDestination,
          audienceType,
          targetRoles: audienceType === 'role_group' ? targetRoles : undefined,
          targetUserUids: audienceType === 'specific_users' ? targetUserUids : undefined,
          status: 'scheduled',
          idempotencyKey: pendingIdempotencyKey,
          scheduledFor: new Date(scheduledFor).toISOString(),
          createdByUid: currentUser.uid,
          createdByEmail: currentUser.email,
          estimatedEligible: audienceEstimate.matchingPreferences,
          targetTokens: audienceEstimate.subscribedWithToken,
        });
        await loadAll();
        resetForm();
        onStatusRef.current?.(
          'Notification scheduled in Firestore. A backend scheduler/Cloud Function is required to dispatch at the scheduled time.',
        );
        return;
      }

      // Send Now: persist record first as awaiting_sender, then attempt backend dispatch if configured.
      // NEVER fake "delivered" or "accepted_by_fcm" without a real FCM response.
      const notifId = await saveNotificationRecordAdmin({
        existingId: editingId ?? undefined,
        title,
        body,
        imageUrl: validation.sanitizedImageUrl ?? undefined,
        category,
        destination: validation.sanitizedDestination,
        audienceType,
        targetRoles: audienceType === 'role_group' ? targetRoles : undefined,
        targetUserUids: audienceType === 'specific_users' ? targetUserUids : undefined,
        status: 'awaiting_sender',
        idempotencyKey: pendingIdempotencyKey,
        createdByUid: currentUser.uid,
        createdByEmail: currentUser.email,
        estimatedEligible: audienceEstimate.matchingPreferences,
        targetTokens: audienceEstimate.subscribedWithToken,
      });

      let dispatchMessage =
        'Notification saved with status "Queued (Needs Backend Sender)". Live push delivery requires a configured Firebase Cloud Function / FCM backend sender and VAPID key.';

      const idToken = getIdTokenRef.current ? await getIdTokenRef.current() : null;
      if (idToken) {
        try {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          };
          if (adminSessionToken) headers['X-Admin-Session'] = adminSessionToken;

          const resp = await fetch('/api/admin/notifications/send', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              notificationId: notifId,
              idempotencyKey: pendingIdempotencyKey,
              title: title.trim(),
              body: body.trim(),
              imageUrl: validation.sanitizedImageUrl ?? undefined,
              category,
              destination: validation.sanitizedDestination,
              audienceType,
              targetRoles: audienceType === 'role_group' ? targetRoles : undefined,
              targetUserUids: audienceType === 'specific_users' ? targetUserUids : undefined,
            }),
          });

          const probe = classifyBackendAuthResponse({
            status: resp.status,
            contentType: resp.headers.get('content-type'),
          });

          if (probe === 'json_ok') {
            const payload = (await resp.json()) as {
              status?: PushNotificationRecord['status'];
              acceptedByFcm?: number;
              failedCount?: number;
              message?: string;
            };
            await updateNotificationStatusAdmin(notifId, payload.status ?? 'accepted_by_fcm', {
              acceptedByFcm: payload.acceptedByFcm,
              failedCount: payload.failedCount,
              errorSummary: payload.message,
            });
            dispatchMessage =
              payload.message ??
              'Firebase Cloud Messaging accepted the dispatch request.';
          } else if (resp.status === 503) {
            const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
            const reason =
              errBody.error ??
              'Server-side FCM sender is not configured yet (requires Firebase Cloud Functions or IAM credentials).';
            await updateNotificationStatusAdmin(notifId, 'awaiting_sender', {
              errorSummary: reason,
            });
            dispatchMessage = reason;
          } else if (probe === 'api_absent') {
            await updateNotificationStatusAdmin(notifId, 'awaiting_sender', {
              errorSummary:
                'Static hosting (no /api/* server). Deploy a Firebase Cloud Function to dispatch push notifications.',
            });
          } else {
            const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
            const reason = errBody.error ?? `Backend returned HTTP ${resp.status}.`;
            await updateNotificationStatusAdmin(notifId, 'failed', {
              errorSummary: reason,
            });
            onErrorRef.current?.(reason);
            await loadAll();
            resetForm();
            return;
          }
        } catch {
          await updateNotificationStatusAdmin(notifId, 'awaiting_sender', {
            errorSummary: 'Network error while contacting backend sender. Record remains queued.',
          });
        }
      }

      await loadAll();
      resetForm();
      onStatusRef.current?.(dispatchMessage);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'admin.notifications.confirm',
        fallbackMessage: 'Could not save notification record.',
      });
      onErrorRef.current?.(userMessage);
    } finally {
      setBusy(false);
      submitLockRef.current = false;
      setConfirmOpen(null);
    }
  };

  const handleCancelScheduled = async (rec: PushNotificationRecord) => {
    if (busy) return;
    setBusy(true);
    try {
      await updateNotificationStatusAdmin(rec.id, 'cancelled', {
        errorSummary: `Cancelled by ${currentUser.email}`,
      });
      await loadAll();
      onStatusRef.current?.('Notification cancelled.');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'admin.notifications.cancel',
        fallbackMessage: 'Could not cancel notification.',
      });
      onErrorRef.current?.(userMessage);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRecord = async (rec: PushNotificationRecord) => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteNotificationRecordAdmin(rec.id);
      if (editingId === rec.id) resetForm();
      await loadAll();
      onStatusRef.current?.('Notification record deleted.');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'admin.notifications.delete',
        fallbackMessage: 'Could not delete notification record.',
      });
      onErrorRef.current?.(userMessage);
    } finally {
      setBusy(false);
    }
  };

  const toggleRole = (role: UserRole) => {
    setTargetRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const toggleSpecificUser = (uid: string) => {
    setTargetUserUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const optedInCount = prefs.filter((p) => p.pushEnabled).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Bell className="w-5 h-5 text-teal-500" />
            Push Notifications
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Compose, preview, draft, schedule, and track Firebase Cloud Messaging alerts. Superadmin only.
          </p>
        </div>
        <Button size="sm" variant="secondary" disabled={loading} onClick={() => void Promise.all([loadAll(), checkBackendStatus()])}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Honest Backend & VAPID Configuration Status */}
      {backendStatus.checked && (
        <div
          className={`rounded-2xl border p-4 text-xs flex items-start gap-3 ${
            backendStatus.fcmSenderConfigured && backendStatus.vapidConfigured
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-100'
          }`}
        >
          {backendStatus.fcmSenderConfigured && backendStatus.vapidConfigured ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold">
              {backendStatus.fcmSenderConfigured && backendStatus.vapidConfigured
                ? 'Live FCM Sender Ready'
                : 'Needs Configuration for Live Push Delivery'}
            </p>
            <p>{backendStatus.message}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] opacity-90">
              <span>VAPID key: {backendStatus.vapidConfigured ? 'Configured' : 'Missing (VITE_FIREBASE_VAPID_KEY)'}</span>
              <span>Backend sender: {backendStatus.fcmSenderConfigured ? 'Configured' : 'Not configured'}</span>
              <span>Opted-in users: {optedInCount}</span>
              <span>Active device tokens: {tokens.length}</span>
            </div>
          </div>
        </div>
      )}

      {loadError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Composer Form */}
        <GlassCard variant="solid" className="xl:col-span-7 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit Notification' : 'Compose Notification'}
            </h3>
            {editingId && (
              <Button size="sm" variant="ghost" onClick={resetForm}>
                Cancel Edit
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="notif-title" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Notification Title
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">{title.length}/90</span>
            </div>
            <FieldInput
              id="notif-title"
              placeholder="Write a clear headline..."
              value={title}
              maxLength={90}
              onChange={(e) => {
                setTitle(e.target.value);
                if (formErrors.title) setFormErrors((p) => ({ ...p, title: '' }));
              }}
            />
            {formErrors.title && <p className="text-xs text-rose-500">{formErrors.title}</p>}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="notif-body" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Message Body
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">{body.length}/260</span>
            </div>
            <FieldTextarea
              id="notif-body"
              rows={3}
              placeholder="Write the message recipients will see..."
              value={body}
              maxLength={260}
              onChange={(e) => {
                setBody(e.target.value);
                if (formErrors.body) setFormErrors((p) => ({ ...p, body: '' }));
              }}
            />
            {formErrors.body && <p className="text-xs text-rose-500">{formErrors.body}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="notif-category" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Category
              </label>
              <FieldSelect
                id="notif-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as NotificationCategory)}
              >
                {NOTIFICATION_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.labelEn}
                  </option>
                ))}
              </FieldSelect>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="notif-dest" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Tap Destination (Internal Route)
              </label>
              <FieldSelect
                id="notif-dest"
                value={destinationMode}
                onChange={(e) => {
                  setDestinationMode(e.target.value);
                  if (formErrors.destination) setFormErrors((p) => ({ ...p, destination: '' }));
                }}
              >
                {PRESET_NOTIFICATION_DESTINATIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label} ({d.value})
                  </option>
                ))}
                <option value="__custom__">Custom internal route...</option>
              </FieldSelect>
            </div>
          </div>

          {destinationMode === '__custom__' && (
            <div className="space-y-1.5">
              <label htmlFor="notif-custom-dest" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Custom Internal Path
              </label>
              <FieldInput
                id="notif-custom-dest"
                placeholder="/?section=marketplace"
                value={customDestination}
                onChange={(e) => setCustomDestination(e.target.value)}
              />
            </div>
          )}
          {formErrors.destination && <p className="text-xs text-rose-500">{formErrors.destination}</p>}

          <div className="space-y-1.5">
            <label htmlFor="notif-image" className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Optional Image URL (HTTPS or local /path)
            </label>
            <FieldInput
              id="notif-image"
              placeholder="https://... (optional)"
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                if (formErrors.imageUrl) setFormErrors((p) => ({ ...p, imageUrl: '' }));
              }}
            />
            {formErrors.imageUrl && <p className="text-xs text-rose-500">{formErrors.imageUrl}</p>}
          </div>

          {/* Audience Targeting */}
          <div className="space-y-2.5 pt-2 border-t border-slate-900/10 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="notif-audience" className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-teal-500" />
                Target Audience
              </label>
              <span className="text-[11px] font-medium text-teal-600 dark:text-teal-300 tabular-nums">
                Est. eligible: {audienceEstimate.matchingPreferences} opted in ({audienceEstimate.subscribedWithToken} with active token)
              </span>
            </div>

            <FieldSelect
              id="notif-audience"
              value={audienceType}
              onChange={(e) => setAudienceType(e.target.value as NotificationAudienceType)}
            >
              <option value="all_subscribed">All subscribed users (category enabled)</option>
              <option value="role_group">Specific role groups</option>
              <option value="specific_users">Selected users</option>
            </FieldSelect>

            {audienceType === 'role_group' && (
              <div className="flex flex-wrap gap-2 pt-1">
                {ROLE_OPTIONS.map((role) => {
                  const active = targetRoles.includes(role.value);
                  return (
                    <button
                      key={role.value}
                      type="button"
                      onClick={() => toggleRole(role.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-teal-500/20 border-teal-500/50 text-teal-700 dark:text-teal-200'
                          : 'border-slate-900/12 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
                      }`}
                    >
                      {role.label}
                    </button>
                  );
                })}
              </div>
            )}

            {audienceType === 'specific_users' && (
              <div className="space-y-2 pt-1">
                <FieldInput
                  placeholder="Filter users by name or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-900/10 dark:border-white/12 divide-y divide-slate-900/8 dark:divide-white/8">
                  {filteredUsers.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">No matching users found.</p>
                  ) : (
                    filteredUsers.map((u) => {
                      const checked = targetUserUids.includes(u.uid);
                      return (
                        <label
                          key={u.uid}
                          className="px-3 py-2 flex items-center justify-between gap-3 text-xs cursor-pointer hover:bg-slate-900/4 dark:hover:bg-white/5"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {u.displayName}
                            </p>
                            <p className="text-slate-500 dark:text-slate-400 truncate">{u.email}</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSpecificUser(u.uid)}
                            className="w-4 h-4 accent-teal-500 shrink-0"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Selected: {targetUserUids.length} user{targetUserUids.length === 1 ? '' : 's'}
                </p>
              </div>
            )}
            {formErrors.audience && <p className="text-xs text-rose-500">{formErrors.audience}</p>}
          </div>

          {/* Optional Scheduling */}
          <div className="space-y-1.5 pt-2 border-t border-slate-900/10 dark:border-white/10">
            <label htmlFor="notif-schedule" className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-teal-500" />
              Schedule Date & Time (required only when clicking Schedule)
            </label>
            <FieldInput
              id="notif-schedule"
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => {
                setScheduledFor(e.target.value);
                if (formErrors.scheduledFor) setFormErrors((p) => ({ ...p, scheduledFor: '' }));
              }}
            />
            {formErrors.scheduledFor && (
              <p className="text-xs text-rose-500">{formErrors.scheduledFor}</p>
            )}
          </div>

          {/* Composer Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => openConfirmModal('send_now')}
            >
              <Send className="w-3.5 h-3.5" />
              {backendStatus.fcmSenderConfigured ? 'Send Now' : 'Queue for Send'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => openConfirmModal('schedule')}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              Schedule
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void handleSaveDraft()}
            >
              <Save className="w-3.5 h-3.5" />
              Save Draft
            </Button>
          </div>
        </GlassCard>

        {/* Live Mobile Notification Preview */}
        <GlassCard variant="solid" className="xl:col-span-5 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-teal-500" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Live Mobile Preview
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Approximate banner appearance on Android and iOS lock screens. Actual layout varies by OS.
          </p>

          <div className="rounded-3xl bg-slate-950 p-5 border border-white/10 shadow-inner space-y-4">
            <div className="flex items-center justify-between text-[10px] font-medium text-slate-400 px-1">
              <span>VSG Connect Preview</span>
              <span>now</span>
            </div>

            <div className="rounded-2xl bg-white/12 backdrop-blur-xl border border-white/18 p-3.5 text-slate-100 space-y-2.5 shadow-xl">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#0a1924] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden p-1">
                  <BrandLogo size="sm" surface="dark" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-teal-300 uppercase tracking-wide truncate">
                      {getCategoryLabel(category)}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">now</span>
                  </div>
                  <p className="text-sm font-semibold text-white leading-snug break-words mt-0.5">
                    {title.trim() || 'Notification title appears here'}
                  </p>
                  <p className="text-xs text-slate-200/90 leading-relaxed break-words mt-0.5">
                    {body.trim() || 'Your notification message preview updates as you type.'}
                  </p>
                </div>
              </div>

              {imageUrl.trim() && (
                <div className="rounded-xl overflow-hidden border border-white/10 bg-black/30">
                  <img
                    src={imageUrl.trim()}
                    alt="Notification attachment preview"
                    className="w-full h-36 object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-400 px-1">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Opens: {effectiveDestination || '/'}</span>
            </div>
          </div>
        </GlassCard>
      </div>

      {/* History & Accurate Status Table */}
      <GlassCard variant="solid" className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Notification History ({history.length})
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            FCM acceptance is tracked separately from actual device delivery.
          </span>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Loading notification history...</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            No notifications created yet. Compose a draft or announcement above to get started.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-900/10 dark:border-white/10 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pe-4 font-semibold">Message</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold">Audience</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Metrics</th>
                  <th className="py-2.5 ps-3 font-semibold text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/8 dark:divide-white/8">
                {history.map((rec) => {
                  const meta = formatDeliveryStatusMeta(rec.status);
                  return (
                    <tr key={rec.id} className="align-top">
                      <td className="py-3 pe-4 max-w-[260px]">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {rec.title}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 break-words">
                          {rec.body}
                        </p>
                        {rec.scheduledFor && (
                          <p className="text-[11px] text-sky-600 dark:text-sky-300 mt-1">
                            Scheduled: {new Date(rec.scheduledFor).toLocaleString()}
                          </p>
                        )}
                        {rec.errorSummary && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1 break-words">
                            {rec.errorSummary}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {getCategoryLabel(rec.category)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {rec.audienceType === 'all_subscribed'
                          ? 'All subscribed'
                          : rec.audienceType === 'role_group'
                            ? `Roles (${rec.targetRoles?.length ?? 0})`
                            : `Selected (${rec.targetUserUids?.length ?? 0})`}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusIndicator tone={meta.tone} label={meta.label} />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300 tabular-nums space-y-0.5">
                        <div>Eligible: {rec.stats.estimatedEligible}</div>
                        <div>Tokens: {rec.stats.targetTokens}</div>
                        <div>FCM accepted: {rec.stats.acceptedByFcm}</div>
                        <div>Failed: {rec.stats.failedCount}</div>
                      </td>
                      <td className="py-3 ps-3 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {(rec.status === 'draft' || rec.status === 'scheduled') && (
                            <button
                              type="button"
                              title="Edit notification"
                              onClick={() => loadRecordIntoComposer(rec)}
                              className="p-1.5 rounded-lg hover:bg-slate-900/10 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {rec.status === 'scheduled' && (
                            <button
                              type="button"
                              title="Cancel scheduled notification"
                              disabled={busy}
                              onClick={() => void handleCancelScheduled(rec)}
                              className="p-1.5 rounded-lg hover:bg-amber-500/15 text-amber-600 dark:text-amber-300 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Delete record"
                            disabled={busy}
                            onClick={() => void handleDeleteRecord(rec)}
                            className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-600 dark:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      {/* Send / Schedule Confirmation Dialog */}
      {confirmOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm push notification"
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
            onClick={(e) => {
              if (!busy && e.target === e.currentTarget) setConfirmOpen(null);
            }}
          >
            <div className="w-full max-w-lg glass-panel-strong rounded-2xl p-5 sm:p-6 space-y-4 text-sm text-slate-900 dark:text-slate-100 shadow-2xl">
              <h3 className="text-base font-semibold">
                {confirmOpen === 'schedule'
                  ? 'Confirm Scheduled Notification'
                  : backendStatus.fcmSenderConfigured
                    ? 'Confirm Push Notification Send'
                    : 'Confirm Notification Queue'}
              </h3>
            <div className="rounded-xl border border-slate-900/10 dark:border-white/12 bg-slate-900/4 dark:bg-white/5 p-3.5 space-y-1.5">
              <p className="font-semibold text-slate-900 dark:text-slate-100">{title.trim()}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {body.trim()}
              </p>
              <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Category: {getCategoryLabel(category)}</span>
                <span>Destination: {effectiveDestination}</span>
                <span>
                  Estimated eligible: {audienceEstimate.matchingPreferences} opted in /{' '}
                  {audienceEstimate.subscribedWithToken} active tokens
                </span>
              </div>
              {confirmOpen === 'schedule' && scheduledFor && (
                <p className="text-xs text-sky-600 dark:text-sky-300 pt-1">
                  Scheduled for: {new Date(scheduledFor).toLocaleString()}
                </p>
              )}
              <p className="text-[11px] font-mono text-slate-400 pt-1 break-all">
                Idempotency ID: {pendingIdempotencyKey}
              </p>
            </div>

            {!backendStatus.fcmSenderConfigured && confirmOpen === 'send_now' && (
              <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                Live FCM delivery is not configured on this environment yet. Confirming will store
                this notification as <strong>Queued (Needs Backend Sender)</strong> in Firestore —
                no devices will receive a push until the Cloud Function / backend sender is connected.
              </p>
            )}

              <div className="flex items-center justify-end gap-2">
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmOpen(null)}>
                  Cancel
                </Button>
                <Button size="sm" disabled={busy} onClick={() => void handleConfirmAction()}>
                  {busy
                    ? 'Processing...'
                    : confirmOpen === 'schedule'
                      ? 'Confirm Schedule'
                      : backendStatus.fcmSenderConfigured
                        ? 'Confirm & Send'
                        : 'Confirm & Queue'}
                </Button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
