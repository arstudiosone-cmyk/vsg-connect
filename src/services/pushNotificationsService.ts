import { getApp, getApps } from 'firebase/app';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  collection,
} from 'firebase/firestore';
import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported as isMessagingSupported,
  onMessage,
  type MessagePayload,
  type Messaging,
} from 'firebase/messaging';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  NotificationCategory,
  PushDeviceToken,
  PushNotificationRecord,
  UserNotificationPreferences,
} from '../types/vsg';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  hashTokenForDocId,
  sanitizeNotificationDestination,
  sanitizeNotificationImageUrl,
  shouldDisplayForegroundNotification,
} from '../utils/notifications';
import {
  detectIsIosDevice,
  getActiveServiceWorkerRegistration,
  isCurrentWindowStandalone,
} from '../utils/pwa';

const PREFS_COLLECTION = 'notification_preferences';
const TOKENS_COLLECTION = 'push_tokens';
const NOTIFICATIONS_COLLECTION = 'push_notifications';

export const FIREBASE_VAPID_KEY = (
  (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) ?? ''
).trim();

export interface PushSupportReport {
  supported: boolean;
  vapidConfigured: boolean;
  permission: NotificationPermission | 'unsupported';
  requiresIosInstall: boolean;
  reason?: string;
}

export async function getPushSupportReport(): Promise<PushSupportReport> {
  const vapidConfigured = FIREBASE_VAPID_KEY.length > 0;
  if (typeof window === 'undefined') {
    return {
      supported: false,
      vapidConfigured,
      permission: 'unsupported',
      requiresIosInstall: false,
      reason: 'Browser environment required for push notifications.',
    };
  }

  const isIos = detectIsIosDevice(window.navigator);
  const isStandalone = isCurrentWindowStandalone();
  if (isIos && !isStandalone) {
    return {
      supported: false,
      vapidConfigured,
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      requiresIosInstall: true,
      reason: 'On iPhone & iPad (iOS 16.4+), add VSG Connect to your Home Screen first to enable web push notifications.',
    };
  }

  if (!('serviceWorker' in window.navigator) || !('Notification' in window) || !('PushManager' in window)) {
    return {
      supported: false,
      vapidConfigured,
      permission: 'unsupported',
      requiresIosInstall: false,
      reason: 'This browser does not support Web Push notifications.',
    };
  }

  let messagingOk = false;
  try {
    messagingOk = await isMessagingSupported();
  } catch {
    messagingOk = false;
  }

  if (!messagingOk) {
    return {
      supported: false,
      vapidConfigured,
      permission: Notification.permission,
      requiresIosInstall: false,
      reason: 'Firebase Cloud Messaging is not supported in this browser session.',
    };
  }

  return {
    supported: true,
    vapidConfigured,
    permission: Notification.permission,
    requiresIosInstall: false,
    reason: vapidConfigured
      ? undefined
      : 'Web Push VAPID key (VITE_FIREBASE_VAPID_KEY) is not configured yet.',
  };
}

function resolveTokenPlatform(): PushDeviceToken['platform'] {
  if (typeof window === 'undefined') return 'web';
  const standalone = isCurrentWindowStandalone();
  if (!standalone) return 'web';
  if (detectIsIosDevice(window.navigator)) return 'ios_pwa';
  if (/Android/i.test(window.navigator.userAgent ?? '')) return 'android_pwa';
  return 'desktop_pwa';
}

function getUserAgentSummary(): string {
  if (typeof window === 'undefined') return 'Unknown browser';
  const ua = window.navigator.userAgent ?? '';
  if (/iPhone|iPad/i.test(ua)) return 'iOS Safari';
  if (/Android/i.test(ua) && /Chrome/i.test(ua)) return 'Android Chrome';
  if (/Edg\//i.test(ua)) return 'Microsoft Edge';
  if (/Chrome/i.test(ua)) return 'Chrome';
  if (/Firefox/i.test(ua)) return 'Firefox';
  if (/Safari/i.test(ua)) return 'Safari';
  return 'Web Browser';
}

async function getMessagingInstance(): Promise<Messaging | null> {
  if (typeof window === 'undefined' || !getApps().length) return null;
  try {
    const ok = await isMessagingSupported();
    if (!ok) return null;
    return getMessaging(getApp());
  } catch {
    return null;
  }
}

export async function fetchUserNotificationPreferences(
  uid: string,
): Promise<UserNotificationPreferences | null> {
  try {
    const snap = await getDoc(doc(db, PREFS_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      uid: String(data.uid ?? uid),
      pushEnabled: Boolean(data.pushEnabled),
      categories: {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        ...(typeof data.categories === 'object' && data.categories !== null
          ? (data.categories as Partial<Record<NotificationCategory, boolean>>)
          : {}),
      },
      permissionState:
        (data.permissionState as UserNotificationPreferences['permissionState']) ?? 'default',
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${PREFS_COLLECTION}/${uid}`);
  }
}

export async function saveUserNotificationPreferences(
  uid: string,
  params: {
    pushEnabled: boolean;
    categories: Record<NotificationCategory, boolean>;
    permissionState: UserNotificationPreferences['permissionState'];
  },
): Promise<void> {
  const ref = doc(db, PREFS_COLLECTION, uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        pushEnabled: params.pushEnabled,
        categories: params.categories,
        permissionState: params.permissionState,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        pushEnabled: params.pushEnabled,
        categories: params.categories,
        permissionState: params.permissionState,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${PREFS_COLLECTION}/${uid}`);
  }
}

export async function enablePushForUser(
  uid: string,
  categories: Record<NotificationCategory, boolean>,
): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  tokenSaved: boolean;
  message: string;
}> {
  const support = await getPushSupportReport();
  if (!support.supported) {
    return {
      ok: false,
      permission: support.permission,
      tokenSaved: false,
      message: support.reason ?? 'Push notifications are not supported on this device.',
    };
  }

  // Must ONLY be called from an explicit user click handler
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    await saveUserNotificationPreferences(uid, {
      pushEnabled: false,
      categories,
      permissionState: permission,
    }).catch(() => {});
    return {
      ok: false,
      permission,
      tokenSaved: false,
      message:
        permission === 'denied'
          ? 'Notifications are blocked in your browser settings. Allow notifications for VSG Connect to receive alerts.'
          : 'Notification permission was dismissed.',
    };
  }

  if (!FIREBASE_VAPID_KEY) {
    await saveUserNotificationPreferences(uid, {
      pushEnabled: true,
      categories,
      permissionState: 'granted',
    });
    return {
      ok: false,
      permission: 'granted',
      tokenSaved: false,
      message:
        'Browser permission granted and preferences saved, but FCM device registration needs VITE_FIREBASE_VAPID_KEY configured by the administrator.',
    };
  }

  const registration = await getActiveServiceWorkerRegistration();
  if (!registration) {
    return {
      ok: false,
      permission: 'granted',
      tokenSaved: false,
      message: 'Service worker is not ready yet. Refresh the page and try again.',
    };
  }

  const messaging = await getMessagingInstance();
  if (!messaging) {
    return {
      ok: false,
      permission: 'granted',
      tokenSaved: false,
      message: 'Firebase Cloud Messaging could not be initialized on this browser.',
    };
  }

  const fcmToken = await getToken(messaging, {
    vapidKey: FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });

  if (!fcmToken) {
    return {
      ok: false,
      permission: 'granted',
      tokenSaved: false,
      message: 'Could not retrieve a push registration token from Firebase Cloud Messaging.',
    };
  }

  const tokenDocId = hashTokenForDocId(fcmToken);
  try {
    const tokenRef = doc(db, TOKENS_COLLECTION, tokenDocId);
    const existing = await getDoc(tokenRef);
    const payload = {
      uid,
      token: fcmToken,
      platform: resolveTokenPlatform(),
      userAgentSummary: getUserAgentSummary(),
      isActive: true,
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(tokenRef, payload);
    } else {
      await setDoc(tokenRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${TOKENS_COLLECTION}/${tokenDocId}`);
  }

  await saveUserNotificationPreferences(uid, {
    pushEnabled: true,
    categories,
    permissionState: 'granted',
  });

  return {
    ok: true,
    permission: 'granted',
    tokenSaved: true,
    message: 'Push notifications enabled for this device.',
  };
}

export async function disablePushForUser(
  uid: string,
  categories: Record<NotificationCategory, boolean>,
): Promise<void> {
  try {
    if (FIREBASE_VAPID_KEY) {
      const messaging = await getMessagingInstance();
      const registration = await getActiveServiceWorkerRegistration();
      if (messaging && registration) {
        const currentToken = await getToken(messaging, {
          vapidKey: FIREBASE_VAPID_KEY,
          serviceWorkerRegistration: registration,
        }).catch(() => '');
        if (currentToken) {
          const tokenDocId = hashTokenForDocId(currentToken);
          await deleteDoc(doc(db, TOKENS_COLLECTION, tokenDocId)).catch(() => {});
          await deleteToken(messaging).catch(() => {});
        }
      }
    }
  } catch {
    // Still disable user preferences cleanly even if token deletion fails
  }

  await saveUserNotificationPreferences(uid, {
    pushEnabled: false,
    categories,
    permissionState:
      typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  });
}

export interface ForegroundPushEvent {
  notificationId: string;
  title: string;
  body: string;
  category: NotificationCategory;
  url: string;
  image?: string;
}

const seenForegroundIds = new Set<string>();

/**
 * Subscribes to both Firebase Messaging foreground payloads and service-worker
 * relay messages, deduplicating by notificationId so users never see double alerts.
 */
export async function subscribeForegroundPush(
  onReceive: (event: ForegroundPushEvent) => void,
  onClick?: (url: string) => void,
): Promise<() => void> {
  const cleanups: (() => void)[] = [];

  if (typeof window !== 'undefined' && 'serviceWorker' in window.navigator) {
    const swHandler = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'VSG_PUSH_RECEIVED' && msg.payload) {
        const p = msg.payload as {
          notificationId?: string;
          title?: string;
          body?: string;
          category?: NotificationCategory;
          url?: string;
          image?: string;
          displayedBySw?: boolean;
        };
        if (shouldDisplayForegroundNotification(seenForegroundIds, p.notificationId, p.displayedBySw)) {
          onReceive({
            notificationId: p.notificationId ?? '',
            title: p.title ?? 'VSG Connect',
            body: p.body ?? '',
            category: p.category ?? 'system',
            url: sanitizeNotificationDestination(p.url) ?? '/',
            image: sanitizeNotificationImageUrl(p.image) ?? undefined,
          });
        }
      } else if (msg.type === 'VSG_NOTIFICATION_CLICKED' && msg.payload && onClick) {
        const p = msg.payload as { url?: string };
        const safeUrl = sanitizeNotificationDestination(p.url) ?? '/';
        onClick(safeUrl);
      }
    };
    window.navigator.serviceWorker.addEventListener('message', swHandler);
    cleanups.push(() => window.navigator.serviceWorker.removeEventListener('message', swHandler));
  }

  const messaging = await getMessagingInstance();
  if (messaging) {
    const unsub = onMessage(messaging, (payload: MessagePayload) => {
      const data = payload.data ?? {};
      const notif = payload.notification ?? {};
      const notificationId = data.notificationId ?? data.id ?? payload.messageId ?? '';
      if (!shouldDisplayForegroundNotification(seenForegroundIds, notificationId, false)) {
        return;
      }
      onReceive({
        notificationId,
        title: data.title ?? notif.title ?? 'VSG Connect',
        body: data.body ?? notif.body ?? '',
        category: (data.category as NotificationCategory) ?? 'system',
        url: sanitizeNotificationDestination(data.url ?? data.destination) ?? '/',
        image: sanitizeNotificationImageUrl(data.image ?? notif.image) ?? undefined,
      });
    });
    cleanups.push(unsub);
  }

  return () => {
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}

// ── Admin / Superadmin Firestore helpers ────────────────────────────────────

export async function fetchAllNotificationPreferencesAdmin(): Promise<UserNotificationPreferences[]> {
  try {
    const snap = await getDocs(collection(db, PREFS_COLLECTION));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: String(data.uid ?? d.id),
        pushEnabled: Boolean(data.pushEnabled),
        categories: {
          ...DEFAULT_NOTIFICATION_PREFERENCES,
          ...(typeof data.categories === 'object' && data.categories !== null
            ? (data.categories as Partial<Record<NotificationCategory, boolean>>)
            : {}),
        },
        permissionState:
          (data.permissionState as UserNotificationPreferences['permissionState']) ?? 'default',
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, PREFS_COLLECTION);
  }
}

export async function fetchAllPushTokensAdmin(): Promise<PushDeviceToken[]> {
  try {
    const snap = await getDocs(
      query(collection(db, TOKENS_COLLECTION), where('isActive', '==', true)),
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: String(data.uid ?? ''),
        token: '', // Never expose raw FCM tokens to admin browser UI
        platform: (data.platform as PushDeviceToken['platform']) ?? 'web',
        userAgentSummary: typeof data.userAgentSummary === 'string' ? data.userAgentSummary : undefined,
        isActive: Boolean(data.isActive),
        lastError: typeof data.lastError === 'string' ? data.lastError : undefined,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, TOKENS_COLLECTION);
  }
}

export async function fetchNotificationHistoryAdmin(): Promise<PushNotificationRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, NOTIFICATIONS_COLLECTION), orderBy('updatedAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => mapPushRecord(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, NOTIFICATIONS_COLLECTION);
  }
}

function mapPushRecord(id: string, data: Record<string, unknown>): PushNotificationRecord {
  const statsRaw =
    typeof data.stats === 'object' && data.stats !== null
      ? (data.stats as Record<string, unknown>)
      : {};
  return {
    id,
    title: String(data.title ?? ''),
    body: String(data.body ?? ''),
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
    category: (data.category as NotificationCategory) ?? 'system',
    destination: String(data.destination ?? '/'),
    audienceType: (data.audienceType as PushNotificationRecord['audienceType']) ?? 'all_subscribed',
    targetRoles: Array.isArray(data.targetRoles)
      ? (data.targetRoles as PushNotificationRecord['targetRoles'])
      : undefined,
    targetUserUids: Array.isArray(data.targetUserUids)
      ? (data.targetUserUids as string[])
      : undefined,
    status: (data.status as PushNotificationRecord['status']) ?? 'draft',
    idempotencyKey: String(data.idempotencyKey ?? id),
    scheduledFor: typeof data.scheduledFor === 'string' ? data.scheduledFor : undefined,
    sentAt: data.sentAt,
    createdByUid: String(data.createdByUid ?? ''),
    createdByEmail: String(data.createdByEmail ?? ''),
    stats: {
      estimatedEligible: Number(statsRaw.estimatedEligible ?? 0),
      targetTokens: Number(statsRaw.targetTokens ?? 0),
      acceptedByFcm: Number(statsRaw.acceptedByFcm ?? 0),
      failedCount: Number(statsRaw.failedCount ?? 0),
      deliveredCount:
        typeof statsRaw.deliveredCount === 'number' ? statsRaw.deliveredCount : undefined,
      openedCount: typeof statsRaw.openedCount === 'number' ? statsRaw.openedCount : undefined,
    },
    errorSummary: typeof data.errorSummary === 'string' ? data.errorSummary : undefined,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export async function saveNotificationRecordAdmin(params: {
  existingId?: string;
  title: string;
  body: string;
  imageUrl?: string;
  category: NotificationCategory;
  destination: string;
  audienceType: PushNotificationRecord['audienceType'];
  targetRoles?: PushNotificationRecord['targetRoles'];
  targetUserUids?: string[];
  status: PushNotificationRecord['status'];
  idempotencyKey: string;
  scheduledFor?: string;
  createdByUid: string;
  createdByEmail: string;
  estimatedEligible: number;
  targetTokens: number;
  errorSummary?: string;
}): Promise<string> {
  const docId = params.existingId || doc(collection(db, NOTIFICATIONS_COLLECTION)).id;
  const ref = doc(db, NOTIFICATIONS_COLLECTION, docId);
  const payload: Record<string, unknown> = {
    title: params.title.trim(),
    body: params.body.trim(),
    category: params.category,
    destination: params.destination,
    audienceType: params.audienceType,
    status: params.status,
    idempotencyKey: params.idempotencyKey,
    createdByUid: params.createdByUid,
    createdByEmail: params.createdByEmail,
    stats: {
      estimatedEligible: params.estimatedEligible,
      targetTokens: params.targetTokens,
      acceptedByFcm: 0,
      failedCount: 0,
    },
    updatedAt: serverTimestamp(),
  };

  if (params.imageUrl) payload.imageUrl = params.imageUrl;
  if (params.targetRoles && params.targetRoles.length > 0) {
    payload.targetRoles = params.targetRoles;
  }
  if (params.targetUserUids && params.targetUserUids.length > 0) {
    payload.targetUserUids = params.targetUserUids;
  }
  if (params.scheduledFor) payload.scheduledFor = params.scheduledFor;
  if (params.errorSummary) payload.errorSummary = params.errorSummary;

  try {
    if (params.existingId) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${NOTIFICATIONS_COLLECTION}/${docId}`);
  }
}

export async function updateNotificationStatusAdmin(
  notifId: string,
  status: PushNotificationRecord['status'],
  updates?: {
    errorSummary?: string;
    acceptedByFcm?: number;
    failedCount?: number;
  },
): Promise<void> {
  const ref = doc(db, NOTIFICATIONS_COLLECTION, notifId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const prevStats =
      typeof snap.data().stats === 'object' && snap.data().stats !== null
        ? (snap.data().stats as Record<string, unknown>)
        : {};
    const patch: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (updates?.errorSummary !== undefined) {
      patch.errorSummary = updates.errorSummary;
    }
    if (updates?.acceptedByFcm !== undefined || updates?.failedCount !== undefined) {
      patch.stats = {
        ...prevStats,
        acceptedByFcm: updates.acceptedByFcm ?? Number(prevStats.acceptedByFcm ?? 0),
        failedCount: updates.failedCount ?? Number(prevStats.failedCount ?? 0),
      };
    }
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${NOTIFICATIONS_COLLECTION}/${notifId}`);
  }
}

export async function deleteNotificationRecordAdmin(notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${NOTIFICATIONS_COLLECTION}/${notifId}`);
  }
}
