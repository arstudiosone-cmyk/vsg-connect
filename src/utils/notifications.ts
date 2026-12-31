import type {
  MainSection,
  NotificationAudienceType,
  NotificationCategory,
  NotificationDeliveryStatus,
  PushNotificationRecord,
  UserNotificationPreferences,
  UserRole,
} from '../types/vsg';
import {
  getPortalRouteConfig,
  matchesAdminPath,
  matchesStaffPath,
} from './adminRoute';

export interface NotificationCategoryMeta {
  key: NotificationCategory;
  labelEn: string;
  labelDv: string;
  descriptionEn: string;
  descriptionDv: string;
}

export const NOTIFICATION_CATEGORIES: readonly NotificationCategoryMeta[] = [
  {
    key: 'news',
    labelEn: 'News & Announcements',
    labelDv: 'ޚަބަރާއި އިޢުލާނުތައް',
    descriptionEn: 'Official island updates, public notices, and community bulletins.',
    descriptionDv: 'ރަށުގެ ރަސްމީ ޚަބަރުތަކާއި އާންމު އިޢުލާނުތައް.',
  },
  {
    key: 'marketplace',
    labelEn: 'Marketplace Updates',
    labelDv: 'މާކެޓްޕްލޭސް އަޕްޑޭޓްތައް',
    descriptionEn: 'New verified local businesses, offers, and directory changes.',
    descriptionDv: 'އަލަށް ރަޖިސްޓްރީކުރާ ވިޔަފާރިތަކާއި އޮފާތައް.',
  },
  {
    key: 'bookings',
    labelEn: 'Bookings & Enquiries',
    labelDv: 'ބުކިންގ އަދި ސުވާލުތައް',
    descriptionEn: 'Replies and status updates on your business enquiries and bookings.',
    descriptionDv: 'ތިޔަ ބޭފުޅާ ފޮނުއްވާ ބުކިންގ އަދި ސުވާލުތަކުގެ ޖަވާބު.',
  },
  {
    key: 'events',
    labelEn: 'Events & Island Activities',
    labelDv: 'އިވެންޓްތަކާއި ހަރަކާތްތައް',
    descriptionEn: 'Upcoming community gatherings, sports, and cultural events.',
    descriptionDv: 'ރަށުގައި ބާއްވާ އިވެންޓްތަކާއި އިޖުތިމާޢީ ހަރަކާތްތައް.',
  },
  {
    key: 'system',
    labelEn: 'System Notifications',
    labelDv: 'ސިސްޓަމް ނޮޓިފިކޭޝަންތައް',
    descriptionEn: 'Important account, security, and platform maintenance alerts.',
    descriptionDv: 'އެކައުންޓް، ސެކިއުރިޓީ އަދި ޕްލެޓްފޯމްގެ މުހިންމު އަޕްޑޭޓްތައް.',
  },
] as const;

export const NOTIFICATION_CATEGORY_KEYS: readonly NotificationCategory[] =
  NOTIFICATION_CATEGORIES.map((c) => c.key);

export const DEFAULT_NOTIFICATION_PREFERENCES: Record<NotificationCategory, boolean> = {
  news: true,
  marketplace: true,
  bookings: true,
  events: true,
  system: true,
};

export interface NotificationDestinationOption {
  label: string;
  value: string;
  section?: MainSection;
}

export const PRESET_NOTIFICATION_DESTINATIONS: readonly NotificationDestinationOption[] = [
  { label: 'Home', value: '/?section=home', section: 'home' },
  { label: 'Marketplace', value: '/?section=marketplace', section: 'marketplace' },
  { label: 'Gallery & Reviews', value: '/?section=gallery', section: 'gallery' },
  { label: 'About & Island Guide', value: '/?section=about', section: 'about' },
  { label: 'Profile & Settings', value: '/?section=profile', section: 'profile' },
  { label: 'Business Portal', value: '/business' },
] as const;

function getAllowedPortalPaths(): Set<string> {
  const cfg = getPortalRouteConfig();
  const paths = new Set<string>(['/', '/business', cfg.adminPath, cfg.staffPath]);
  if (!cfg.isCustomAdminPath) {
    paths.add('/admin');
    paths.add('/superadmin');
  }
  if (!cfg.isCustomStaffPath) {
    paths.add('/staff');
  }
  return paths;
}
const ALLOWED_SECTIONS = new Set<string>(['home', 'marketplace', 'gallery', 'about', 'profile']);

/**
 * Strictly validates and normalizes an internal VSG Connect notification destination.
 * Rejects javascript:, data:, external origins, protocol-relative URLs, and whitespace.
 * Returns null if invalid.
 */
export function sanitizeNotificationDestination(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '/';
  if (trimmed.length > 260) return null;
  if (/[\s<>"]/.test(trimmed)) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  if (trimmed.startsWith('//')) return null;

  // Reject any explicit scheme/host so notifications can only route internally
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return null;
  if (!trimmed.startsWith('/')) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'https://vsg-connect.local');
  } catch {
    return null;
  }

  if (parsed.origin !== 'https://vsg-connect.local') return null;
  if (!getAllowedPortalPaths().has(parsed.pathname)) return null;

  const section = parsed.searchParams.get('section');
  if (section && !ALLOWED_SECTIONS.has(section)) return null;

  return parsed.pathname + parsed.search + parsed.hash;
}

export function resolveNotificationSectionFromUrl(rawUrl: string | undefined | null): {
  portal?: 'public' | 'business' | 'superadmin' | 'staff';
  section?: MainSection;
} {
  const safe = sanitizeNotificationDestination(rawUrl);
  if (!safe) return { portal: 'public', section: 'home' };

  const cfg = getPortalRouteConfig();
  const parsed = new URL(safe, 'https://vsg-connect.local');
  if (parsed.pathname === '/business') return { portal: 'business' };
  if (matchesAdminPath(parsed.pathname, cfg)) {
    return { portal: 'superadmin' };
  }
  if (matchesStaffPath(parsed.pathname, cfg)) return { portal: 'staff' };

  const sectionParam = parsed.searchParams.get('section');
  if (sectionParam && ALLOWED_SECTIONS.has(sectionParam)) {
    return { portal: 'public', section: sectionParam as MainSection };
  }
  return { portal: 'public', section: 'home' };
}

export function sanitizeNotificationImageUrl(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) return null;
  if (/[\s<>"]/.test(trimmed)) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export interface NotificationDraftInput {
  title: string;
  body: string;
  imageUrl?: string;
  category: NotificationCategory;
  destination: string;
  audienceType: NotificationAudienceType;
  targetRoles?: UserRole[];
  targetUserUids?: string[];
  scheduledFor?: string;
}

export interface NotificationValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  sanitizedDestination: string | null;
  sanitizedImageUrl: string | null;
}

export function validateNotificationDraft(
  input: NotificationDraftInput,
  mode: 'draft' | 'send_now' | 'schedule',
  nowMs = Date.now(),
): NotificationValidationResult {
  const errors: Record<string, string> = {};

  const title = input.title.trim();
  const body = input.body.trim();

  if (title.length < 3) {
    errors.title = 'Enter a notification title (at least 3 characters).';
  } else if (title.length > 90) {
    errors.title = 'Title must be 90 characters or fewer so it fits cleanly on mobile.';
  }

  if (body.length < 5) {
    errors.body = 'Enter a notification message (at least 5 characters).';
  } else if (body.length > 260) {
    errors.body = 'Message must be 260 characters or fewer for reliable mobile display.';
  }

  if (!NOTIFICATION_CATEGORY_KEYS.includes(input.category)) {
    errors.category = 'Choose a valid notification category.';
  }

  const sanitizedDestination = sanitizeNotificationDestination(input.destination);
  if (!sanitizedDestination) {
    errors.destination =
      'Destination must be a valid internal route (for example /?section=marketplace or /business).';
  }

  let sanitizedImageUrl: string | null = null;
  if (input.imageUrl && input.imageUrl.trim()) {
    sanitizedImageUrl = sanitizeNotificationImageUrl(input.imageUrl);
    if (!sanitizedImageUrl) {
      errors.imageUrl = 'Image URL must use HTTPS or a valid local path (starting with /).';
    }
  }

  if (input.audienceType === 'role_group') {
    if (!input.targetRoles || input.targetRoles.length === 0) {
      errors.audience = 'Select at least one role group.';
    }
  } else if (input.audienceType === 'specific_users') {
    if (!input.targetUserUids || input.targetUserUids.length === 0) {
      errors.audience = 'Select at least one recipient user.';
    }
  }

  if (mode === 'schedule') {
    if (!input.scheduledFor || !input.scheduledFor.trim()) {
      errors.scheduledFor = 'Choose a future date and time for scheduled delivery.';
    } else {
      const scheduledMs = Date.parse(input.scheduledFor);
      if (!Number.isFinite(scheduledMs)) {
        errors.scheduledFor = 'Enter a valid scheduled date and time.';
      } else if (scheduledMs <= nowMs + 60_000) {
        errors.scheduledFor = 'Scheduled time must be at least 1 minute in the future.';
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitizedDestination,
    sanitizedImageUrl,
  };
}

export function buildNotificationIdempotencyKey(
  actorUid: string,
  title: string,
  category: NotificationCategory,
  nonce: string,
): string {
  const safeActor = actorUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'admin';
  const safeNonce = nonce.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || '0';
  const safeTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 16);
  return `vsg_${safeActor}_${category}_${safeTitle || 'msg'}_${safeNonce}`;
}

export function estimateEligibleRecipientCount(params: {
  preferences: UserNotificationPreferences[];
  activeTokenUserUids: Set<string>;
  userRolesByUid: Map<string, UserRole>;
  category: NotificationCategory;
  audienceType: NotificationAudienceType;
  targetRoles?: UserRole[];
  targetUserUids?: string[];
}): { subscribedWithToken: number; matchingPreferences: number } {
  const roleFilter = new Set(params.targetRoles ?? []);
  const uidFilter = new Set(params.targetUserUids ?? []);
  let subscribedWithToken = 0;
  let matchingPreferences = 0;

  for (const pref of params.preferences) {
    if (!pref.pushEnabled) continue;
    const categoryOn = pref.categories?.[params.category] === true;
    if (!categoryOn) continue;

    if (params.audienceType === 'role_group') {
      const role = params.userRolesByUid.get(pref.uid);
      if (!role || !roleFilter.has(role)) continue;
    } else if (params.audienceType === 'specific_users') {
      if (!uidFilter.has(pref.uid)) continue;
    }

    matchingPreferences += 1;
    if (params.activeTokenUserUids.has(pref.uid)) {
      subscribedWithToken += 1;
    }
  }

  return { subscribedWithToken, matchingPreferences };
}

export function shouldDisplayForegroundNotification(
  seenNotificationIds: Set<string>,
  notificationId: string | undefined | null,
  displayedBySw?: boolean,
): boolean {
  if (displayedBySw === true) return false;
  const trimmed = typeof notificationId === 'string' ? notificationId.trim() : '';
  if (!trimmed) return true;
  if (seenNotificationIds.has(trimmed)) return false;
  seenNotificationIds.add(trimmed);
  return true;
}

export function formatDeliveryStatusMeta(status: NotificationDeliveryStatus): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  description: string;
} {
  switch (status) {
    case 'draft':
      return {
        label: 'Draft',
        tone: 'neutral',
        description: 'Saved in Firestore only — not queued or sent.',
      };
    case 'scheduled':
      return {
        label: 'Scheduled',
        tone: 'info',
        description: 'Saved for future dispatch by the backend scheduler.',
      };
    case 'awaiting_sender':
      return {
        label: 'Queued (Needs Backend Sender)',
        tone: 'warning',
        description:
          'Record saved securely. Live FCM delivery requires a configured Firebase Cloud Function or backend sender with VAPID keys.',
      };
    case 'sending':
      return {
        label: 'Sending',
        tone: 'info',
        description: 'Dispatch is in progress.',
      };
    case 'accepted_by_fcm':
      return {
        label: 'Accepted by FCM',
        tone: 'success',
        description:
          'Firebase Cloud Messaging accepted the request. Actual device delivery depends on recipient connectivity and OS permissions.',
      };
    case 'partial_failure':
      return {
        label: 'Partial Failure',
        tone: 'warning',
        description: 'FCM accepted some targets while others returned errors or stale tokens.',
      };
    case 'failed':
      return {
        label: 'Failed',
        tone: 'danger',
        description: 'FCM dispatch failed. Review error details before retrying.',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        tone: 'neutral',
        description: 'Cancelled before dispatch.',
      };
  }
}

export function getCategoryLabel(category: NotificationCategory, lang: 'en' | 'dv' = 'en'): string {
  const found = NOTIFICATION_CATEGORIES.find((c) => c.key === category);
  if (!found) return category;
  return lang === 'dv' ? found.labelDv : found.labelEn;
}

export function isRecordVisibleToUser(
  record: PushNotificationRecord,
  uid: string,
  userRole: UserRole | undefined,
  prefs: Record<NotificationCategory, boolean>,
): boolean {
  if (
    record.status !== 'accepted_by_fcm' &&
    record.status !== 'partial_failure'
  ) {
    return false;
  }
  if (!prefs[record.category]) return false;
  if (record.audienceType === 'all_subscribed') return true;
  if (record.audienceType === 'role_group') {
    return Boolean(userRole && record.targetRoles?.includes(userRole));
  }
  if (record.audienceType === 'specific_users') {
    return Boolean(record.targetUserUids?.includes(uid));
  }
  return false;
}

export function hashTokenForDocId(token: string): string {
  // Deterministic non-cryptographic FNV-1a double hash (64-bit hex) to avoid storing raw FCM tokens as Firestore doc IDs
  let h1 = 0xdeadbeef ^ token.length;
  let h2 = 0x41c6ce57 ^ token.length;
  for (let i = 0; i < token.length; i += 1) {
    const ch = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const p1 = (h2 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h1 >>> 0).toString(16).padStart(8, '0');
  return `tok_${p1}${p2}`;
}
