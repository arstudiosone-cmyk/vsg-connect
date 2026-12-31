import type {
  ApprovalStatus,
  BusinessListing,
  CarouselSizePreset,
  CommunityEvent,
  IslandPlace,
  Language,
  NewsArticle,
  PartnerCarouselSizing,
  PartnerCategory,
  PartnerCategoryFilter,
  PortalView,
  ReviewSubmission,
  SitePartner,
  UserProfile,
} from '../types/vsg.ts';
import {
  getPortalRouteConfig,
  matchesAdminPath,
  matchesBusinessPath,
  matchesStaffPath,
  type PortalRouteConfig,
} from './adminRoute.ts';
import { businessSubmissionSchema, validateWithZod } from './validationSchemas.ts';

export const SUPERADMIN_ALLOWLIST = [
  'arstudiosone@gmail.com',
  'visitshaviyanigoidhoomv@gmail.com',
] as const;

export const SUPERADMIN_EMAIL = SUPERADMIN_ALLOWLIST[0];

export function isPrimaryOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  return (SUPERADMIN_ALLOWLIST as readonly string[]).includes(email.trim().toLowerCase());
}

export function isSuperadminUser(params: {
  serverVerifiedSuperadmin?: boolean;
  profile?: UserProfile | null;
  hasAdminGrant?: boolean;
}): boolean {
  // Primary owners are verified by Firebase Auth / the trusted server endpoint.
  if (params.serverVerifiedSuperadmin === true) return true;

  // A grant alone must never bypass a suspended or demoted user profile.
  return (
    params.hasAdminGrant === true &&
    params.profile?.role === 'superadmin' &&
    params.profile.status === 'active'
  );
}

export type BackendAuthProbeResult = 'json_ok' | 'json_denied' | 'api_absent';

export function classifyBackendAuthResponse(params: {
  status: number;
  contentType?: string | null;
}): BackendAuthProbeResult {
  const ct = (params.contentType ?? '').toLowerCase();
  const isJson = ct.includes('application/json');
  if (params.status >= 200 && params.status < 300) {
    return isJson ? 'json_ok' : 'api_absent';
  }
  if ((params.status === 404 || params.status === 405) && !isJson) {
    return 'api_absent';
  }
  return 'json_denied';
}

export function readJwtAudienceClaim(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (b64.length % 4)) % 4;
    if (padLen === 3) return null;
    const padded = b64 + '='.repeat(padLen);
    const binary = globalThis.atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const payload = JSON.parse(json) as { aud?: unknown };
    return typeof payload.aud === 'string' && payload.aud.trim().length > 0 ? payload.aud : null;
  } catch {
    return null;
  }
}

export function resolvePostLoginPortal(params: {
  currentPortal: PortalView;
  isSuperadmin: boolean;
  isPreviewAsUser: boolean;
  isActiveStaff?: boolean;
  staffUsingPublicView?: boolean;
}): { nextPortal: PortalView; shouldRedirectToAdmin: boolean; shouldRedirectToStaff: boolean } {
  if (params.isSuperadmin && !params.isPreviewAsUser) {
    return {
      nextPortal: 'superadmin',
      shouldRedirectToAdmin: params.currentPortal !== 'superadmin',
      shouldRedirectToStaff: false,
    };
  }
  if (!params.isSuperadmin && params.isActiveStaff && !params.staffUsingPublicView) {
    return {
      nextPortal: 'staff',
      shouldRedirectToAdmin: false,
      shouldRedirectToStaff: params.currentPortal === 'public',
    };
  }
  return {
    nextPortal: params.currentPortal,
    shouldRedirectToAdmin: false,
    shouldRedirectToStaff: false,
  };
}

export function canAccessBusinessDashboard(business?: BusinessListing | null): boolean {
  return Boolean(business && business.status === 'approved');
}

export interface BusinessDashboardAccessState {
  isInspectionMode: boolean;
  canInspectAllTabs: boolean;
  shouldShowEmptyInspection: boolean;
  shouldDefaultToRegistration: boolean;
}

export function resolveBusinessDashboardAccess(params: {
  isSuperadmin?: boolean;
  isPreviewMode?: boolean;
  activeBusiness?: BusinessListing | null;
  visibleBusinessesCount: number;
}): BusinessDashboardAccessState {
  const isInspectionMode = Boolean(params.isSuperadmin || params.isPreviewMode);
  const canInspectAllTabs = isInspectionMode || canAccessBusinessDashboard(params.activeBusiness);
  return {
    isInspectionMode,
    canInspectAllTabs,
    shouldShowEmptyInspection: isInspectionMode && !params.activeBusiness,
    shouldDefaultToRegistration: !isInspectionMode && params.visibleBusinessesCount === 0,
  };
}

export interface BusinessPortalModeState {
  isAdminManagementMode: boolean;
  isReadOnlyPreview: boolean;
  isInspectionMode: boolean;
  canManageActiveBusiness: boolean;
  canViewEnquiries: boolean;
  canModerateListing: boolean;
  canRegisterBusiness: boolean;
}

export function resolveBusinessPortalMode(params: {
  isSuperadmin?: boolean;
  isPreviewMode?: boolean;
  activeBusiness?: BusinessListing | null;
  currentUserUid?: string | null;
}): BusinessPortalModeState {
  const isAdminManagementMode = Boolean(params.isSuperadmin);
  const isReadOnlyPreview = Boolean(params.isPreviewMode && !params.isSuperadmin);
  const isInspectionMode = isAdminManagementMode || isReadOnlyPreview;
  const isApprovedOwner = Boolean(
    !isInspectionMode &&
      params.activeBusiness &&
      params.activeBusiness.status === 'approved' &&
      params.currentUserUid &&
      params.activeBusiness.ownerUid === params.currentUserUid,
  );
  return {
    isAdminManagementMode,
    isReadOnlyPreview,
    isInspectionMode,
    canManageActiveBusiness: Boolean(
      (isAdminManagementMode && params.activeBusiness) || isApprovedOwner,
    ),
    canViewEnquiries: Boolean(isAdminManagementMode || isApprovedOwner),
    canModerateListing: Boolean(isAdminManagementMode && params.activeBusiness),
    canRegisterBusiness: !isInspectionMode,
  };
}

export function mergeUniqueBusinesses(
  primary: BusinessListing[],
  secondary: BusinessListing[],
): BusinessListing[] {
  const byId = new Map<string, BusinessListing>();
  for (const biz of primary) {
    if (biz?.id) byId.set(biz.id, biz);
  }
  for (const biz of secondary) {
    if (biz?.id && !byId.has(biz.id)) {
      byId.set(biz.id, biz);
    }
  }
  return Array.from(byId.values());
}

export function resolvePortalFromLocation(
  pathname: string,
  hash: string,
  search: string,
  routeConfig: PortalRouteConfig = getPortalRouteConfig(),
): PortalView {
  const cleanPath = pathname.replace(/\/+$/, '').toLowerCase();
  const cleanHash = hash.replace(/^#\/?/, '').toLowerCase();
  const params = new URLSearchParams(search);
  const portalParam = params.get('portal')?.toLowerCase();

  const isHashPrefix = (prefix: string) =>
    cleanHash === prefix || cleanHash.startsWith(`${prefix}/`);

  if (
    matchesAdminPath(cleanPath, routeConfig) ||
    (!routeConfig.isCustomAdminPath &&
      (isHashPrefix('superadmin') || isHashPrefix('admin') || portalParam === 'superadmin'))
  ) {
    return 'superadmin';
  }
  if (
    matchesStaffPath(cleanPath, routeConfig) ||
    (!routeConfig.isCustomStaffPath && (isHashPrefix('staff') || portalParam === 'staff'))
  ) {
    return 'staff';
  }
  if (matchesBusinessPath(cleanPath) || isHashPrefix('business') || portalParam === 'business') {
    return 'business';
  }
  return 'public';
}

export function getDirectionForLanguage(lang: Language): 'ltr' | 'rtl' {
  return lang === 'dv' ? 'rtl' : 'ltr';
}

export function pickLocalizedText(
  lang: Language,
  enText?: string | null,
  dvText?: string | null,
): string {
  if (lang === 'dv' && dvText && dvText.trim().length > 0) {
    return dvText.trim();
  }
  return (enText ?? '').trim();
}

export function sanitizeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s<>"']/.test(trimmed)) return null;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
      return null;
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatWhatsAppUrl(phoneOrWa?: string | null, message?: string): string | null {
  if (!phoneOrWa) return null;
  const digits = phoneOrWa.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  const base = `https://wa.me/${digits}`;
  if (message && message.trim()) {
    return `${base}?text=${encodeURIComponent(message.trim())}`;
  }
  return base;
}

export function formatTelephoneHref(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (cleaned.replace(/\+/g, '').length < 7) return null;
  return `tel:${cleaned}`;
}

export function sanitizeMailtoHref(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 180 || /[\r\n\s<>]/.test(trimmed)) return null;
  if (!/^[^\s@<>()[\]\\,;:"']+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
    return null;
  }
  return `mailto:${trimmed}`;
}

export function filterBusinesses(
  businesses: BusinessListing[],
  options: {
    query?: string;
    categorySlug?: string;
    onlyApproved?: boolean;
  },
): BusinessListing[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const cat = options.categorySlug ?? 'all';
  const onlyApproved = options.onlyApproved ?? true;

  return businesses.filter((b) => {
    if (onlyApproved && b.status !== 'approved') return false;
    if (cat !== 'all' && b.categorySlug !== cat) return false;
    if (!q) return true;
    const haystack = [
      b.nameEn,
      b.nameDv ?? '',
      b.taglineEn ?? '',
      b.descriptionEn,
      b.addressEn ?? '',
      ...(b.productsServices ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export interface GlobalSearchResults {
  businesses: BusinessListing[];
  places: IslandPlace[];
  news: NewsArticle[];
  events: CommunityEvent[];
}

export function searchPlatformContent(
  query: string,
  data: {
    businesses: BusinessListing[];
    places: IslandPlace[];
    news: NewsArticle[];
    events: CommunityEvent[];
  },
): GlobalSearchResults {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { businesses: [], places: [], news: [], events: [] };
  }

  return {
    businesses: filterBusinesses(data.businesses, { query: q, onlyApproved: true }),
    places: data.places.filter((p) =>
      [p.nameEn, p.nameDv ?? '', p.summaryEn, p.summaryDv ?? '', p.category]
        .join(' ')
        .toLowerCase()
        .includes(q),
    ),
    news: data.news.filter(
      (n) =>
        n.isPublished &&
        [n.titleEn, n.titleDv ?? '', n.summaryEn ?? '', n.bodyEn]
          .join(' ')
          .toLowerCase()
          .includes(q),
    ),
    events: data.events.filter(
      (e) =>
        e.isPublished &&
        [e.titleEn, e.titleDv ?? '', e.locationEn, e.descriptionEn ?? '']
          .join(' ')
          .toLowerCase()
          .includes(q),
    ),
  };
}

export function computeVerifiedRatingSummary(
  reviews: ReviewSubmission[],
  targetId: string,
): { count: number; average: number | null } {
  const approved = reviews.filter(
    (r) => r.status === 'approved' && r.targetId === targetId && r.rating >= 1 && r.rating <= 5,
  );
  if (approved.length === 0) {
    return { count: 0, average: null };
  }
  const sum = approved.reduce((acc, r) => acc + r.rating, 0);
  return {
    count: approved.length,
    average: Math.round((sum / approved.length) * 10) / 10,
  };
}

export interface BusinessFormValidationInput {
  nameEn: string;
  nameDv?: string;
  categorySlug: string;
  taglineEn?: string;
  taglineDv?: string;
  descriptionEn: string;
  descriptionDv?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  addressEn?: string;
  openingHours?: string;
  accommodationDetails?: string;
  latitude: number;
  longitude: number;
  coverImageUrl?: string;
  logoUrl?: string;
  galleryUrls?: string[];
  productsServices?: string[];
}

export function validateBusinessSubmission(
  input: BusinessFormValidationInput,
): { valid: boolean; errors: string[] } {
  const parsed = validateWithZod(businessSubmissionSchema, {
    ...input,
    nameEn: input.nameEn,
    nameDv: input.nameDv,
    categorySlug: input.categorySlug,
    descriptionEn: input.descriptionEn,
    coverImageUrl: input.coverImageUrl,
    logoUrl: input.logoUrl,
    galleryUrls: input.galleryUrls,
    productsServices: input.productsServices,
  });
  return parsed.valid ? { valid: true, errors: [] } : { valid: false, errors: parsed.errors };
}

export function isValidFirestoreDocId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function getStatusLabel(status: ApprovalStatus, lang: Language): string {
  const map: Record<ApprovalStatus, { en: string; dv: string }> = {
    pending: { en: 'Pending Review', dv: 'ބަލަމުންދަނީ' },
    approved: { en: 'Approved', dv: 'ޤަބޫލުކުރެވިފައި' },
    suspended: { en: 'Suspended', dv: 'ސަސްޕެންޑްކުރެވިފައި' },
    rejected: { en: 'Rejected', dv: 'ބާޠިލުކުރެވިފައި' },
  };
  return map[status][lang];
}

// ── Sponsors & Partners Carousel Pure Logic ────────────────────────────────

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function sanitizePartnerLogoUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120000) return null;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

export function filterAndSortActivePartners(
  partners: SitePartner[],
  categoryFilter: PartnerCategoryFilter = 'all',
): SitePartner[] {
  return [...partners]
    .filter((p) => p.is_active && (categoryFilter === 'all' || p.category === categoryFilter))
    .sort((a, b) => a.display_order - b.display_order);
}

export function buildInfiniteMarqueeSequence<T>(items: T[], minPerHalf = 8): T[] {
  if (items.length === 0) return [];
  const out: T[] = [];
  while (out.length < minPerHalf) {
    out.push(...items);
  }
  return out;
}

export function reorderPartnerList(
  list: SitePartner[],
  fromIndex: number,
  toIndex: number,
): SitePartner[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((item, idx) => ({ ...item, display_order: idx }));
}

export const PARTNER_RELATIONSHIP_PRESETS = [
  'Official Partner',
  'Technology Partner',
  'Strategic Partner',
  'Media Partner',
  'Community Partner',
  'Official Sponsor',
  'Event Sponsor',
  'Supporting Sponsor',
] as const;

export const MAX_PARTNER_RELATIONSHIP_LABEL_LENGTH = 48;

export function sanitizePartnerRelationshipLabel(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return undefined;
  return collapsed.slice(0, MAX_PARTNER_RELATIONSHIP_LABEL_LENGTH).trim() || undefined;
}

export function validatePartnerSubmission(input: {
  name: string;
  logo_url: string;
  website_url?: string;
  category: PartnerCategory;
  relationship_label?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const cleanName = input.name.trim();
  if (cleanName.length < 1 || cleanName.length > 120) {
    errors.push('Organization name must be between 1 and 120 characters.');
  }
  if (!sanitizePartnerLogoUrl(input.logo_url)) {
    errors.push('Please provide a valid logo image URL or upload a PNG, JPG, WebP, or SVG logo.');
  }
  if (input.website_url && input.website_url.trim() && !sanitizeExternalUrl(input.website_url)) {
    errors.push('Website URL must start with https:// or http://.');
  }
  if (input.category !== 'sponsors' && input.category !== 'partners') {
    errors.push('Category must be either Sponsors or Partners.');
  }
  if (input.relationship_label !== undefined) {
    const collapsedLabel = input.relationship_label.replace(/\s+/g, ' ').trim();
    if (collapsedLabel.length > MAX_PARTNER_RELATIONSHIP_LABEL_LENGTH) {
      errors.push(`Relationship label must be ${MAX_PARTNER_RELATIONSHIP_LABEL_LENGTH} characters or fewer.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function formatFirebaseAuthErrorMessage(err: unknown, hostname = ''): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const combined = `${code} ${msg}`.toLowerCase();

  if (combined.includes('auth/unauthorized-domain')) {
    return hostname
      ? `Sign-in is not yet enabled for "${hostname}". Contact an administrator.`
      : 'Sign-in is not yet enabled for this domain. Contact an administrator.';
  }
  if (combined.includes('auth/invalid-credential') || combined.includes('auth/wrong-password') || combined.includes('auth/user-not-found')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (combined.includes('auth/user-disabled')) {
    return 'This account is currently unavailable. Contact an administrator.';
  }
  if (combined.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (combined.includes('auth/weak-password')) {
    return 'Please choose a stronger password with at least 8 characters.';
  }
  if (combined.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (combined.includes('auth/operation-not-allowed') || combined.includes('password_login_disabled')) {
    if (combined.includes('totp') || combined.includes('mfa') || combined.includes('multi-factor') || combined.includes('second factor')) {
      return 'Google Authenticator verification is handled independently by the VSG Connect server. Please complete setup after signing in.';
    }
    return 'This sign-in method is not enabled yet. Please use Continue with Google instead.';
  }
  if (combined.includes('auth/requires-recent-login')) {
    return 'For your security, please re-authenticate before changing authenticator settings.';
  }
  if (combined.includes('auth/unverified-email')) {
    return 'Please verify your email address before setting up Google Authenticator.';
  }
  if (combined.includes('auth/totp-challenge-failed')) {
    return 'Google Authenticator verification failed. Check your device clock and enter the newest 6-digit code.';
  }
  if (combined.includes('auth/multi-factor-info-not-found')) {
    return 'No matching authenticator app was found on this account.';
  }
  if (combined.includes('auth/maximum-second-factor-count-exceeded')) {
    return 'This account has reached the maximum number of linked authenticator devices.';
  }
  if (combined.includes('auth/unsupported-first-factor')) {
    return 'This sign-in method cannot be used for two-factor verification. Sign in with Google or Email/Password.';
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (combined.includes('auth/popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing sign-in. Please try again.';
  }
  if (combined.includes('auth/cancelled-popup-request')) {
    return 'A previous sign-in window is still closing. Please click Sign In again.';
  }
  if (combined.includes('auth/network-request-failed')) {
    return 'Network error while signing in. Please check your connection and try again.';
  }
  if (combined.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a few minutes before trying again.';
  }
  if (combined.includes('auth/account-exists-with-different-credential')) {
    return 'An account already exists with this email using a different sign-in method.';
  }
  if (combined.includes('auth/invalid-verification-code')) {
    return 'That 6-digit code is invalid. Check Google Authenticator and enter the newest code.';
  }
  if (combined.includes('auth/code-expired')) {
    return 'That 6-digit code has expired. Please enter the newest code from Google Authenticator.';
  }
  return 'Sign-in could not complete. Please try again.';
}

export const DEFAULT_CAROUSEL_SIZING: PartnerCarouselSizing = {
  logoHeightPx: 36,
  logoMaxWidthPx: 164,
  itemGapPx: 48,
  stripPaddingPx: 20,
};

export const PARTNER_CAROUSEL_SIZE_PRESETS: Record<
  Exclude<CarouselSizePreset, 'custom'>,
  PartnerCarouselSizing & { label: string }
> = {
  compact: {
    label: 'Compact',
    logoHeightPx: 26,
    logoMaxWidthPx: 124,
    itemGapPx: 28,
    stripPaddingPx: 12,
  },
  standard: {
    label: 'Standard',
    logoHeightPx: 36,
    logoMaxWidthPx: 164,
    itemGapPx: 48,
    stripPaddingPx: 20,
  },
  large: {
    label: 'Large',
    logoHeightPx: 50,
    logoMaxWidthPx: 220,
    itemGapPx: 60,
    stripPaddingPx: 28,
  },
  showcase: {
    label: 'Showcase',
    logoHeightPx: 68,
    logoMaxWidthPx: 280,
    itemGapPx: 72,
    stripPaddingPx: 34,
  },
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizePartnerCarouselSizing(
  input?: Partial<PartnerCarouselSizing> | null,
): PartnerCarouselSizing {
  return {
    logoHeightPx: clampInt(input?.logoHeightPx, 20, 96, DEFAULT_CAROUSEL_SIZING.logoHeightPx),
    logoMaxWidthPx: clampInt(input?.logoMaxWidthPx, 80, 340, DEFAULT_CAROUSEL_SIZING.logoMaxWidthPx),
    itemGapPx: clampInt(input?.itemGapPx, 16, 96, DEFAULT_CAROUSEL_SIZING.itemGapPx),
    stripPaddingPx: clampInt(input?.stripPaddingPx, 8, 48, DEFAULT_CAROUSEL_SIZING.stripPaddingPx),
  };
}

export function detectCarouselSizePreset(
  sizing: Partial<PartnerCarouselSizing>,
): CarouselSizePreset {
  const normalized = normalizePartnerCarouselSizing(sizing);
  const keys: Exclude<CarouselSizePreset, 'custom'>[] = [
    'compact',
    'standard',
    'large',
    'showcase',
  ];
  for (const key of keys) {
    const preset = PARTNER_CAROUSEL_SIZE_PRESETS[key];
    if (
      normalized.logoHeightPx === preset.logoHeightPx &&
      normalized.logoMaxWidthPx === preset.logoMaxWidthPx &&
      normalized.itemGapPx === preset.itemGapPx &&
      normalized.stripPaddingPx === preset.stripPaddingPx
    ) {
      return key;
    }
  }
  return 'custom';
}

export function computeParallaxCapability(
  reducedMotion: boolean,
  viewportWidth: number,
): { enabled: boolean; scaleFactor: number } {
  if (reducedMotion) {
    return { enabled: false, scaleFactor: 0 };
  }
  if (!Number.isFinite(viewportWidth) || viewportWidth < 640) {
    return { enabled: true, scaleFactor: 0.45 };
  }
  return { enabled: true, scaleFactor: 1 };
}

export function formatCategorySlugLabel(slug?: string | null): string {
  if (!slug) return '';
  return slug
    .trim()
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export function formatUserRoleLabel(role?: string | null, lang: Language = 'en'): string {
  const normalized = (role ?? 'resident').trim().toLowerCase();
  if (lang === 'dv') {
    if (normalized === 'superadmin') return 'ސުޕަރއެޑްމިން';
    if (normalized === 'admin' || normalized === 'moderator') return 'މޮޑަރޭޓަރު';
    if (normalized === 'business_owner') return 'ވިޔަފާރިވެރިޔާ';
    return 'ރައްޔިތު';
  }
  if (normalized === 'superadmin') return 'Superadmin';
  if (normalized === 'admin') return 'Admin';
  if (normalized === 'moderator') return 'Moderator';
  if (normalized === 'business_owner') return 'Business Owner';
  return 'Resident';
}

export function formatApprovalStatusLabel(status?: string | null, lang: Language = 'en'): string {
  const normalized = (status ?? 'pending').trim().toLowerCase();
  if (lang === 'dv') {
    if (normalized === 'approved' || normalized === 'active') return 'ހުއްދަ ލިބިފައި';
    if (normalized === 'rejected' || normalized === 'suspended') return 'ރިޖެކްޓް / ބަންދު';
    if (normalized === 'pending') return 'ރިވިއުކުރަނީ';
    return status ?? '';
  }
  if (normalized === 'approved') return 'Approved';
  if (normalized === 'active') return 'Active';
  if (normalized === 'rejected') return 'Rejected';
  if (normalized === 'suspended') return 'Suspended';
  if (normalized === 'pending') return 'Pending Review';
  return formatCategorySlugLabel(status);
}

