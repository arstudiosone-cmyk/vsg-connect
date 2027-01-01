import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  Edit3,
  Eye,
  Handshake,
  Image,
  Inbox,
  LayoutDashboard,
  LayoutList,
  Lock,
  LogOut,
  Megaphone,
  Newspaper,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Shield,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AUTHENTIC_IMAGES,
  DEFAULT_PAGE_CONFIGURATIONS,
  DEFAULT_SITE_CONFIG,
  GOIDHOO_COORDS,
} from '../data/goidhooAuthentic';
import { testConnection } from '../lib/firebase';
import {
  adminModerateBusiness,
  adminSaveGalleryItem,
  adminSaveReviewItem,
  adminUpdateBusiness,
  adminUpdateUserRoleAndStatus,
  deleteAdAdmin,
  deleteBusinessAdmin,
  deleteCategoryAdmin,
  deleteEnquiryAdmin,
  deleteEventAdmin,
  deleteGalleryItem,
  deleteNewsAdmin,
  deletePlaceAdmin,
  deleteReviewItem,
  discardCmsDraftAdmin,
  fetchAllAdsAdmin,
  fetchAllBusinessesAdmin,
  fetchAllEnquiriesAdmin,
  fetchAllEventsAdmin,
  fetchAllGalleryAdmin,
  fetchAllNewsAdmin,
  fetchAllPartnersAdmin,
  fetchAllReviewsAdmin,
  fetchAllUsersForAdmin,
  fetchAuditLogsAdmin,
  fetchCmsDraftAdmin,
  fetchStaffActivityLogsAdmin,
  fetchStaffMembershipsAdmin,
  fetchStaffRolesAdmin,
  fetchTeamApplicationsAdmin,
  moderateGalleryItem,
  moderateReviewItem,
  publishFullSiteConfigLive,
  recordStaffActivity,
  resetSiteConfigToDefault,
  saveAdAdmin,
  saveCategoryAdmin,
  saveCmsDraftAdmin,
  saveEventAdmin,
  saveNewsAdmin,
  savePlaceAdmin,
  saveSiteConfigSection,
  submitNewBusiness,
  toggleEventPublishedAdmin,
  toggleNewsPublishedAdmin,
  updateEnquiryStatus,
} from '../services/firestoreService';
import type {
  AccountStatus,
  AdvertisementItem,
  AuditLogEntry,
  BusinessListing,
  CategoryItem,
  CommunityEvent,
  EnquiryItem,
  EnquiryStatus,
  GallerySubmission,
  IslandPlace,
  Language,
  MainSection,
  NewsArticle,
  PageId,
  PageSectionConfig,
  PermissionLevel,
  PermissionModule,
  PlaceCategory,
  ReviewSubmission,
  SiteConfigPayload,
  SitePartner,
  StaffActivityLog,
  StaffMembership,
  StaffRoleDefinition,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../types/vsg';
import {
  formatPermissionSummary,
  getAuthorizedConsoleTabs,
  hasStaffPermission,
  isActiveStaffMember,
  type ConsoleTabId,
} from '../utils/staffPermissions';
import { handleApiError } from '../utils/errorClassification';
import { classifyBackendAuthResponse, isPrimaryOwnerEmail } from '../utils/vsgLogic';
import { AboutAndTeamAdminPanel } from './AboutAndTeamAdminPanel';
import { AuthPanel } from './AuthPanel';
import { BrandLogo } from './BrandLogo';
import {
  AdEditorModal,
  BusinessEditorModal,
  EventEditorModal,
  GalleryEditorModal,
  NewsEditorModal,
  PlaceEditorModal,
  ReviewEditorModal,
} from './ConsoleCrudEditors';
import { LegalPoliciesAdminPanel } from './LegalPoliciesAdminPanel';
import { NotificationsAdminPanel } from './NotificationsAdminPanel';
import { PageOrderBuilderPanel } from './PageOrderBuilderPanel';
import { PartnersAdminPanel, type PartnersDraftPayload } from './PartnersAdminPanel';
import { PasskeySecurityCard } from './PasskeySecurityCard';
import { StaffManagementPanel } from './StaffManagementPanel';
import { TeamApplicationsAdminPanel } from './TeamApplicationsAdminPanel';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  StatusIndicator,
} from './ui/GlassPrimitives';
import { useToast } from './ui/ToastProvider';

export interface CmsDraftPayload {
  config: SiteConfigPayload;
  dirty: boolean;
  hasSavedDraft: boolean;
}

export type AdminTab = ConsoleTabId;

interface SuperadminPortalViewProps {
  currentUser: { uid: string; displayName: string; email: string; emailVerified?: boolean } | null;
  isSuperadmin: boolean;
  staffMembership?: StaffMembership | null;
  portalMode?: 'superadmin' | 'staff';
  adminSessionToken?: string | null;
  getIdToken?: () => Promise<string | null>;
  siteConfig: SiteConfigPayload;
  categories: CategoryItem[];
  places: IslandPlace[];
  activeTab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  cmsDraftState?: CmsDraftPayload | null;
  onCmsDraftChange?: (next: CmsDraftPayload) => void;
  partnersDraftState?: PartnersDraftPayload | null;
  onPartnersDraftChange?: (next: PartnersDraftPayload | null) => void;
  pageConfigs?: Record<PageId, PageSectionConfig[]>;
  pageConfigDrafts?: Partial<Record<PageId, PageSectionConfig[]>>;
  onPageConfigDraftsChange?: (next: Partial<Record<PageId, PageSectionConfig[]>>) => void;
  onPreviewAsUser?: (override?: {
    cms?: CmsDraftPayload;
    partners?: PartnersDraftPayload;
    pageDrafts?: Partial<Record<PageId, PageSectionConfig[]>>;
    targetSection?: MainSection;
  }) => void;
  onPreviewBusinessPortal?: () => void;
  onSwitchToPublicSite?: () => void;
  onSignIn?: () => Promise<boolean | void>;
  onPasskeySignIn?: (email?: string) => Promise<boolean | void>;
  onEmailSignIn?: (email: string, password: string) => Promise<boolean | void>;
  onEmailSignUp?: (email: string, password: string) => Promise<boolean | void>;
  onPasswordReset?: (email: string) => Promise<boolean | void>;
  onResendVerification?: () => Promise<void>;
  onSignOut?: () => Promise<void>;
  authError?: string | null;
  signInBusy?: boolean;
  onBackToSite: () => void;
  onRefreshAll: () => Promise<void>;
}

export function SuperadminPortalView({
  currentUser,
  isSuperadmin,
  staffMembership = null,
  portalMode = 'superadmin',
  adminSessionToken,
  getIdToken,
  siteConfig,
  categories,
  places,
  activeTab,
  onTabChange,
  cmsDraftState,
  onCmsDraftChange,
  partnersDraftState,
  onPartnersDraftChange,
  pageConfigs = DEFAULT_PAGE_CONFIGURATIONS,
  pageConfigDrafts = {},
  onPageConfigDraftsChange,
  onPreviewAsUser,
  onPreviewBusinessPortal,
  onSwitchToPublicSite,
  onSignIn,
  onPasskeySignIn,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onResendVerification,
  onSignOut,
  authError,
  signInBusy,
  onBackToSite,
  onRefreshAll,
}: SuperadminPortalViewProps) {
  const toast = useToast();
  const isAuthorizedStaff = isActiveStaffMember(staffMembership, isSuperadmin);
  const hasConsoleAccess = isSuperadmin || isAuthorizedStaff;

  const authorizedTabs = useMemo(
    () => getAuthorizedConsoleTabs({ isSuperadmin, membership: staffMembership }),
    [isSuperadmin, staffMembership],
  );

  const [tab, setTab] = useState<AdminTab>(activeTab ?? 'overview');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [businesses, setBusinesses] = useState<BusinessListing[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryItem[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [gallery, setGallery] = useState<GallerySubmission[]>([]);
  const [reviews, setReviews] = useState<ReviewSubmission[]>([]);
  const [ads, setAds] = useState<AdvertisementItem[]>([]);
  const [partners, setPartners] = useState<SitePartner[]>([]);
  const [staffMemberships, setStaffMemberships] = useState<StaffMembership[]>([]);
  const [staffRoles, setStaffRoles] = useState<StaffRoleDefinition[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [activityLogs, setActivityLogs] = useState<StaffActivityLog[]>([]);
  const [teamAppNewCount, setTeamAppNewCount] = useState(0);

  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const requiresPrimaryServerSession = Boolean(
    currentUser && isSuperadmin && isPrimaryOwnerEmail(currentUser.email),
  );
  const [serverSessionVerified, setServerSessionVerified] = useState(false);
  const [verifyingServerSession, setVerifyingServerSession] = useState(() =>
    Boolean(currentUser && isSuperadmin && isPrimaryOwnerEmail(currentUser.email) && getIdToken),
  );
  const [serverSessionFailed, setServerSessionFailed] = useState(false);
  const [serverSessionError, setServerSessionError] = useState('');
  const [isPermanentOwnerSession, setIsPermanentOwnerSession] = useState(false);
  const [firestoreOnline, setFirestoreOnline] = useState<boolean | null>(null);

  // Create news state
  const [newsTitleEn, setNewsTitleEn] = useState('');
  const [newsTitleDv, setNewsTitleDv] = useState('');
  const [newsSummaryEn, setNewsSummaryEn] = useState('');
  const [newsBodyEn, setNewsBodyEn] = useState('');
  const [newsImageUrl, setNewsImageUrl] = useState('');
  const [newsImageCredit, setNewsImageCredit] = useState('');
  const [newsKind, setNewsKind] = useState<'news' | 'announcement'>('news');
  const [newsPriority, setNewsPriority] = useState<'normal' | 'important'>('normal');
  const [newsPublishNow, setNewsPublishNow] = useState(true);

  // Create event state
  const [evTitleEn, setEvTitleEn] = useState('');
  const [evTitleDv, setEvTitleDv] = useState('');
  const [evLocationEn, setEvLocationEn] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evTime, setEvTime] = useState('');
  const [evDescEn, setEvDescEn] = useState('');
  const [evPublishNow, setEvPublishNow] = useState(true);

  // Create business directly
  const [newBizNameEn, setNewBizNameEn] = useState('');
  const [newBizCat, setNewBizCat] = useState(categories[0]?.slug ?? 'guesthouses');
  const [newBizDesc, setNewBizDesc] = useState('');
  const [newBizPhone, setNewBizPhone] = useState('');
  const [newBizAddress, setNewBizAddress] = useState('');

  // Create gallery item directly
  const [newGalTitleEn, setNewGalTitleEn] = useState('');
  const [newGalCategory, setNewGalCategory] = useState<'scenery' | 'culture' | 'food' | 'activities'>('scenery');
  const [newGalMediaType, setNewGalMediaType] = useState<'photo' | 'video'>('photo');
  const [newGalMediaUrl, setNewGalMediaUrl] = useState('');
  const [newGalCaptionEn, setNewGalCaptionEn] = useState('');

  // Category editor
  const [catSlug, setCatSlug] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catNameDv, setCatNameDv] = useState('');
  const [catDescEn, setCatDescEn] = useState('');
  const [catSortOrder, setCatSortOrder] = useState('1');

  // Ad editor
  const [adTitleEn, setAdTitleEn] = useState('');
  const [adSponsor, setAdSponsor] = useState('');
  const [adPlacement, setAdPlacement] = useState<'home_banner' | 'marketplace_top' | 'sidebar'>('home_banner');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adTargetUrl, setAdTargetUrl] = useState('');

  // Place editor
  const [placeNameEn, setPlaceNameEn] = useState('');
  const [placeNameDv, setPlaceNameDv] = useState('');
  const [placeCat, setPlaceCat] = useState<PlaceCategory>('nature');
  const [placeSummary, setPlaceSummary] = useState('');
  const [placeImageUrl, setPlaceImageUrl] = useState<string>(AUTHENTIC_IMAGES.reefLagoon);
  const [placeImageCredit, setPlaceImageCredit] = useState<string>(
    'Maldives Virtual Tour (maldivesvirtualtour.com)',
  );
  const [placeLat, setPlaceLat] = useState(String(GOIDHOO_COORDS.lat));
  const [placeLng, setPlaceLng] = useState(String(GOIDHOO_COORDS.lng));

  // Modal Editors (Full CRUD)
  const [editingBusiness, setEditingBusiness] = useState<BusinessListing | null>(null);
  const [editingNews, setEditingNews] = useState<NewsArticle | null>(null);
  const [editingEvent, setEditingEvent] = useState<CommunityEvent | null>(null);
  const [editingGallery, setEditingGallery] = useState<GallerySubmission | null>(null);
  const [editingReview, setEditingReview] = useState<ReviewSubmission | null>(null);
  const [editingPlace, setEditingPlace] = useState<IslandPlace | null>(null);
  const [editingAd, setEditingAd] = useState<AdvertisementItem | null>(null);

  // Local CMS draft + preview + reset state
  const [cmsDraft, setCmsDraft] = useState<SiteConfigPayload>(
    () => cmsDraftState?.config ?? siteConfig,
  );
  const [cmsHasSavedDraft, setCmsHasSavedDraft] = useState(
    () => Boolean(cmsDraftState?.hasSavedDraft),
  );
  const [cmsDirty, setCmsDirty] = useState(() => Boolean(cmsDraftState?.dirty));
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [cmsBusy, setCmsBusy] = useState(false);
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const loadSeqRef = useRef(0);
  const formBusyRef = useRef(false);
  const getIdTokenRef = useRef(getIdToken);
  const mountedRef = useRef(true);

  useEffect(() => {
    getIdTokenRef.current = getIdToken;
  }, [getIdToken]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
    };
  }, []);

  const notify = useCallback((msg: string) => {
    if (!mountedRef.current) return;
    setActionError(null);
    setStatusNote(msg);
    toast.success(msg);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) {
        setStatusNote(null);
      }
      statusTimerRef.current = null;
    }, 3500);
  }, [toast]);

  const notifyError = useCallback((err: unknown, fallback: string) => {
    if (!mountedRef.current) return;
    const { normalized, userMessage } = handleApiError(err, {
      context: 'admin.action',
      fallbackMessage: fallback,
    });
    if (normalized.category === 'NETWORK_ERROR') {
      setFirestoreOnline(false);
      const offlineMsg =
        'Connection problem. Please check your internet and try again.';
      setActionError(offlineMsg);
      toast.error(offlineMsg);
      return;
    }
    setActionError(userMessage);
    toast.error(userMessage);
  }, [toast]);

  const handleTeamAppCountChange = useCallback((newCount: number) => {
    if (mountedRef.current) setTeamAppNewCount(newCount);
  }, []);

  const runInlineMutation = async (fn: () => Promise<void>, fallbackMessage: string) => {
    try {
      await fn();
    } catch (err) {
      notifyError(err, fallbackMessage);
    }
  };

  const can = (module: PermissionModule, level: PermissionLevel = 'view') =>
    hasStaffPermission({ isSuperadmin, membership: staffMembership }, module, level);

  const logStaffOp = async (
    module: PermissionModule,
    action: PermissionLevel,
    summary: string,
    targetId?: string,
  ) => {
    if (!currentUser || isSuperadmin || !isAuthorizedStaff) return;
    await recordStaffActivity({
      staffUid: currentUser.uid,
      staffEmail: currentUser.email,
      staffName: currentUser.displayName,
      module,
      action,
      targetId,
      summary,
    });
  };

  useEffect(() => {
    if (activeTab && authorizedTabs.includes(activeTab)) {
      setTab(activeTab);
    } else if (authorizedTabs.length > 0 && !authorizedTabs.includes(tab)) {
      setTab(authorizedTabs[0]);
    }
  }, [activeTab, authorizedTabs, tab]);

  const handleUploadHeroImage = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setActionError('Please upload a JPG, PNG, or WebP image file.');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read uploaded image.'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Invalid image file.'));
        el.src = dataUrl;
      });
      const maxW = 1280;
      const scale = Math.min(1, maxW / (img.width || maxW));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL('image/jpeg', 0.82);
      if (compressed.length > 260000) {
        setActionError('Uploaded hero image is too large; please use a smaller file or paste an image URL.');
        return;
      }
      setCmsDirty(true);
      setCmsDraft((d) => ({ ...d, home: { ...d.home, heroImageUrl: compressed } }));
      notify(`Loaded hero image "${file.name}" into draft.`);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'cms.heroImageUpload',
        fallbackMessage: 'Hero image upload failed. Please try a different image or paste an HTTPS URL.',
      });
      setActionError(userMessage);
    } finally {
      if (heroFileInputRef.current) heroFileInputRef.current.value = '';
    }
  };

  const selectAdminTab = (next: AdminTab) => {
    if (!authorizedTabs.includes(next)) return;
    setTab(next);
    onTabChange?.(next);
  };

  useEffect(() => {
    if (!cmsDirty && !cmsHasSavedDraft) {
      setCmsDraft(siteConfig);
    }
  }, [siteConfig, cmsDirty, cmsHasSavedDraft]);

  useEffect(() => {
    onCmsDraftChange?.({
      config: cmsDraft,
      dirty: cmsDirty,
      hasSavedDraft: cmsHasSavedDraft,
    });
  }, [cmsDraft, cmsDirty, cmsHasSavedDraft, onCmsDraftChange]);

  const currentUserUid = currentUser?.uid ?? null;
  const currentUserEmail = currentUser?.email ?? '';
  const currentUserEmailVerified = currentUser?.emailVerified ?? false;

  useEffect(() => {
    let active = true;
    const verifyOnServer = async () => {
      const tokenGetter = getIdTokenRef.current;
      if (!currentUserUid || !isSuperadmin || !tokenGetter) {
        if (active) {
          setServerSessionVerified(false);
          setIsPermanentOwnerSession(false);
          setVerifyingServerSession(false);
          setServerSessionFailed(false);
        }
        return;
      }
      if (active) {
        setVerifyingServerSession(true);
        setServerSessionFailed(false);
      }
      try {
        const idToken = await tokenGetter();
        if (!idToken) {
          if (active) {
            setServerSessionVerified(false);
            setIsPermanentOwnerSession(false);
            setServerSessionFailed(isPrimaryOwnerEmail(currentUserEmail));
          }
          return;
        }
        const headers: Record<string, string> = {
          Authorization: `Bearer ${idToken}`,
        };
        if (adminSessionToken) {
          headers['X-Admin-Session'] = adminSessionToken;
        }
        const resp = await fetch('/api/admin/session', { headers });
        if (!active) return;
        const probe = classifyBackendAuthResponse({
          status: resp.status,
          contentType: resp.headers.get('content-type'),
        });
        if (!resp.ok && probe === 'json_ok') {
          const failure = (await resp.json().catch(() => ({}))) as {
            error?: string;
            code?: string;
            missing?: string[];
          };
          const detail = [
            failure.error,
            Array.isArray(failure.missing) && failure.missing.length
              ? `Missing Cloudflare secrets: ${failure.missing.join(', ')}.`
              : '',
            failure.code ? `Reference: ${failure.code}.` : '',
          ].filter(Boolean).join(' ');
          setServerSessionError(detail || `Server verification failed (HTTP ${resp.status}).`);
          setServerSessionVerified(false);
          setIsPermanentOwnerSession(false);
          setServerSessionFailed(isPrimaryOwnerEmail(currentUserEmail));
          return;
        }
        if (probe === 'api_absent' || probe !== 'json_ok') {
          setServerSessionVerified(false);
          setIsPermanentOwnerSession(false);
          setServerSessionError(probe === 'api_absent' ? 'The server verification endpoint is unavailable in this deployment.' : `Server verification returned an unexpected response (HTTP ${resp.status}).`);
          setServerSessionFailed(isPrimaryOwnerEmail(currentUserEmail));
          return;
        }
        const data = (await resp.json()) as {
          authorized?: boolean;
          isPermanentOwner?: boolean;
        };
        if (active) {
          const ok = Boolean(data.authorized);
          setServerSessionVerified(ok);
          setServerSessionError(ok ? '' : 'This account is not authorized as a verified Superadmin.');
          setIsPermanentOwnerSession(Boolean(data.isPermanentOwner));
          setServerSessionFailed(!ok && isPrimaryOwnerEmail(currentUserEmail));
        }
      } catch {
        if (active) {
          setServerSessionError('Could not contact the server verification endpoint. Check the deployment and try again.');
          setServerSessionVerified(false);
          setIsPermanentOwnerSession(false);
          setServerSessionFailed(isPrimaryOwnerEmail(currentUserEmail));
        }
      } finally {
        if (active) {
          setVerifyingServerSession(false);
        }
      }
    };
    verifyOnServer();
    return () => {
      active = false;
    };
  }, [currentUserUid, currentUserEmail, currentUserEmailVerified, isSuperadmin, adminSessionToken]);

  const primaryGatePending = requiresPrimaryServerSession && verifyingServerSession;
  const primaryGateBlocked =
    requiresPrimaryServerSession &&
    !verifyingServerSession &&
    (!serverSessionVerified || serverSessionFailed);

  const loadAdminData = async () => {
    if (!hasConsoleAccess || primaryGatePending || primaryGateBlocked) return;
    const seq = ++loadSeqRef.current;
    const failedSections: string[] = [];
    let sawNetworkError = false;

    const safeLoad = async <T,>(label: string, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> => {
      try {
        const value = await fn();
        return { ok: true, value };
      } catch (err) {
        const { normalized } = handleApiError(err, {
          context: `admin.load.${label}`,
          fallbackMessage: `Could not load ${label}.`,
        });
        if (normalized.category === 'NETWORK_ERROR') {
          sawNetworkError = true;
        }
        failedSections.push(label);
        return { ok: false };
      }
    };

    const [
      u,
      b,
      enq,
      n,
      ev,
      g,
      r,
      a,
      p,
      savedDraft,
      sMembers,
      sRoles,
      audits,
      activities,
      teamApps,
    ] = await Promise.all([
      can('users', 'view') || isSuperadmin ? safeLoad('users', fetchAllUsersForAdmin) : Promise.resolve({ ok: true as const, value: [] as UserProfile[] }),
      can('businesses', 'view') ? safeLoad('businesses', fetchAllBusinessesAdmin) : Promise.resolve({ ok: true as const, value: [] as BusinessListing[] }),
      can('enquiries', 'view') ? safeLoad('enquiries', fetchAllEnquiriesAdmin) : Promise.resolve({ ok: true as const, value: [] as EnquiryItem[] }),
      can('news', 'view') ? safeLoad('news', fetchAllNewsAdmin) : Promise.resolve({ ok: true as const, value: [] as NewsArticle[] }),
      can('events', 'view') ? safeLoad('events', fetchAllEventsAdmin) : Promise.resolve({ ok: true as const, value: [] as CommunityEvent[] }),
      can('gallery', 'view') ? safeLoad('gallery', fetchAllGalleryAdmin) : Promise.resolve({ ok: true as const, value: [] as GallerySubmission[] }),
      can('reviews', 'view') ? safeLoad('reviews', fetchAllReviewsAdmin) : Promise.resolve({ ok: true as const, value: [] as ReviewSubmission[] }),
      can('ads', 'view') ? safeLoad('ads', fetchAllAdsAdmin) : Promise.resolve({ ok: true as const, value: [] as AdvertisementItem[] }),
      can('partners', 'view') ? safeLoad('partners', fetchAllPartnersAdmin) : Promise.resolve({ ok: true as const, value: [] as SitePartner[] }),
      can('cms', 'view') ? safeLoad('CMS draft', fetchCmsDraftAdmin) : Promise.resolve({ ok: true as const, value: null }),
      isSuperadmin ? safeLoad('staff', fetchStaffMembershipsAdmin) : Promise.resolve({ ok: true as const, value: [] as StaffMembership[] }),
      safeLoad('staff roles', fetchStaffRolesAdmin),
      isSuperadmin || can('audit', 'view') ? safeLoad('audit logs', fetchAuditLogsAdmin) : Promise.resolve({ ok: true as const, value: [] as AuditLogEntry[] }),
      isSuperadmin || can('audit', 'view')
        ? safeLoad('activity logs', () => fetchStaffActivityLogsAdmin())
        : currentUser
          ? safeLoad('activity logs', () => fetchStaffActivityLogsAdmin(currentUser.uid))
          : Promise.resolve({ ok: true as const, value: [] as StaffActivityLog[] }),
      isSuperadmin ? safeLoad('team applications', fetchTeamApplicationsAdmin) : Promise.resolve({ ok: true as const, value: [] }),
    ]);

    if (!mountedRef.current || seq !== loadSeqRef.current) return;

    if (u.ok) setUsers(u.value);
    if (b.ok) setBusinesses(b.value);
    if (enq.ok) setEnquiries(enq.value);
    if (n.ok) setNews(n.value);
    if (ev.ok) setEvents(ev.value);
    if (g.ok) setGallery(g.value);
    if (r.ok) setReviews(r.value);
    if (a.ok) setAds(a.value);
    if (p.ok) setPartners(p.value);
    if (sMembers.ok) setStaffMemberships(sMembers.value);
    if (sRoles.ok) setStaffRoles(sRoles.value);
    if (audits.ok) setAuditLogs(audits.value);
    if (activities.ok) setActivityLogs(activities.value);
    if (teamApps.ok) {
      setTeamAppNewCount(teamApps.value.filter((app) => app.status === 'new').length);
    }

    if (savedDraft.ok) {
      if (savedDraft.value && !cmsDirty) {
        setCmsDraft(savedDraft.value);
        setCmsHasSavedDraft(true);
      } else if (!savedDraft.value && !cmsDirty) {
        setCmsHasSavedDraft(false);
      }
    }

    if (sawNetworkError) {
      setFirestoreOnline(false);
      setActionError(
        'Cloud Firestore is temporarily unavailable. Click Retry Connection to check access again.',
      );
    } else if (failedSections.length > 0) {
      setActionError(
        `Some dashboard sections could not load: ${failedSections.join(', ')}. Please verify permissions or refresh.`,
      );
    }
  };

  useEffect(() => {
    setUsers([]);
    setBusinesses([]);
    setEnquiries([]);
    setNews([]);
    setEvents([]);
    setGallery([]);
    setReviews([]);
    setAds([]);
    setPartners([]);
    setStaffMemberships([]);
    setStaffRoles([]);
    setAuditLogs([]);
    setActivityLogs([]);
    setTeamAppNewCount(0);
    setActionError(null);
    setStatusNote(null);
    setFirestoreOnline(null);
    loadSeqRef.current += 1;
  }, [currentUserUid, hasConsoleAccess]);

  useEffect(() => {
    let active = true;
    loadAdminData();
    if (hasConsoleAccess && !primaryGatePending && !primaryGateBlocked) {
      testConnection()
        .then((ok) => {
          if (active && mountedRef.current) setFirestoreOnline(ok);
        })
        .catch(() => {
          if (active && mountedRef.current) setFirestoreOnline(false);
        });
    }
    return () => {
      active = false;
    };
  }, [
    currentUserUid,
    hasConsoleAccess,
    isSuperadmin,
    staffMembership?.uid,
    staffMembership?.status,
    primaryGatePending,
    primaryGateBlocked,
  ]);

  if (!currentUser || !hasConsoleAccess || primaryGatePending || primaryGateBlocked) {
    return (
      <div className="relative isolate min-h-[100svh] w-full overflow-x-clip bg-[#f2f6f5] dark:bg-[#050d16] text-slate-900 dark:text-slate-100 p-6">
        <div aria-hidden="true" className="vsg-aurora-bg" />
        <div className="relative z-10 max-w-lg mx-auto pt-12 space-y-5">
          {!currentUser && onSignIn ? (
            <>
              <AuthPanel
                title={portalMode === 'staff' ? 'Staff Dashboard Sign In' : 'Superadmin Sign In'}
                subtitle={
                  portalMode === 'staff'
                    ? 'Sign in with your registered VSG Connect account to open your authorized Staff Workspace.'
                    : 'Sign in with your verified administrator account to access VSG Connect platform management.'
                }
                onGoogleSignIn={onSignIn}
                onPasskeySignIn={onPasskeySignIn}
                onEmailSignIn={onEmailSignIn}
                onEmailSignUp={onEmailSignUp}
                onPasswordReset={onPasswordReset}
                externalError={authError}
                signInBusy={signInBusy}
              />
              <div className="flex justify-center">
                <Button variant="ghost" size="sm" onClick={onBackToSite}>
                  <ArrowLeft className="w-4 h-4" />
                  Return to Public Website
                </Button>
              </div>
            </>
          ) : currentUser && currentUser.emailVerified === false ? (
            <>
              <AuthPanel
                pendingVerificationEmail={currentUser.email}
                onGoogleSignIn={onSignIn ?? (async () => {})}
                onVerificationRefreshed={onRefreshAll}
                onResendVerification={onResendVerification}
                onSignOut={onSignOut}
              />
              <div className="flex justify-center">
                <Button variant="ghost" size="sm" onClick={onBackToSite}>
                  <ArrowLeft className="w-4 h-4" />
                  Return to Public Website
                </Button>
              </div>
            </>
          ) : primaryGatePending ? (
            <GlassCard className="p-8 text-center space-y-4 rounded-3xl">
              <div className="flex justify-center">
                <BrandLogo size="md" />
              </div>
              <h1 className="text-xl font-semibold">Verifying Superadmin Session</h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Confirming server authorization before opening administrator controls.
              </p>
            </GlassCard>
          ) : (
            <GlassCard className="p-8 text-center space-y-4 rounded-3xl">
              <div className="flex justify-center">
                <BrandLogo size="md" />
              </div>
              <h1 className="text-xl font-semibold">
                {primaryGateBlocked
                  ? 'Administrator Session Required'
                  : staffMembership?.status === 'suspended'
                    ? 'Staff Access Suspended'
                    : portalMode === 'staff'
                      ? 'Restricted Staff Workspace'
                      : 'Restricted Superadmin Dashboard'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {primaryGateBlocked
                  ? (serverSessionError || 'Server session verification did not complete for this administrator account. Sign in again or return to the public site.')
                  : staffMembership?.status === 'suspended'
                    ? 'Your staff privileges are currently suspended. Your personal VSG Connect user account remains active on the public site.'
                    : 'Only authorized Shaviyani Goidhoo Superadmins or appointed VSG Connect staff can access this workspace.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {onSignOut && (
                  <Button variant="secondary" onClick={onSignOut}>
                    Sign Out
                  </Button>
                )}
                <Button onClick={onBackToSite}>
                  <ArrowLeft className="w-4 h-4" />
                  Return to Public Website
                </Button>
              </div>
            </GlassCard>
          )}
        </div>
      </div>
    );
  }

  const handleCreateNews = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = true;
    try {
      const shouldPublish = can('news', 'publish') ? newsPublishNow : false;
      const id = await saveNewsAdmin({
        titleEn: newsTitleEn,
        titleDv: newsTitleDv,
        summaryEn: newsSummaryEn,
        bodyEn: newsBodyEn,
        imageUrl: newsImageUrl,
        imageCredit: newsImageCredit,
        kind: newsKind,
        priority: newsPriority,
        isPublished: shouldPublish,
        authorUid: currentUser.uid,
      });
      await logStaffOp('news', 'create', `Created news article "${newsTitleEn}"`, id);
      setNewsTitleEn('');
      setNewsTitleDv('');
      setNewsSummaryEn('');
      setNewsBodyEn('');
      setNewsImageUrl('');
      setNewsImageCredit('');
      await loadAdminData();
      await onRefreshAll();
      notify(shouldPublish ? 'News / announcement published.' : 'News / announcement saved as draft.');
    } catch (err) {
      notifyError(err, 'Could not save news item.');
    } finally {
      formBusyRef.current = false;
    }
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = true;
    try {
      const shouldPublish = can('events', 'publish') ? evPublishNow : false;
      const id = await saveEventAdmin({
        titleEn: evTitleEn,
        titleDv: evTitleDv,
        locationEn: evLocationEn,
        eventDate: evDate,
        startTime: evTime,
        descriptionEn: evDescEn,
        category: 'Community',
        isPublished: shouldPublish,
        authorUid: currentUser.uid,
      });
      await logStaffOp('events', 'create', `Created event "${evTitleEn}"`, id);
      setEvTitleEn('');
      setEvTitleDv('');
      setEvLocationEn('');
      setEvDate('');
      setEvTime('');
      setEvDescEn('');
      await loadAdminData();
      await onRefreshAll();
      notify(shouldPublish ? 'Event published.' : 'Event saved as draft.');
    } catch (err) {
      notifyError(err, 'Could not save event.');
    } finally {
      formBusyRef.current = false;
    }
  };

  const handleCreateBusinessAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = true;
    try {
      const autoApprove = can('businesses', 'approve');
      const id = await submitNewBusiness(
        currentUser.uid,
        {
          nameEn: newBizNameEn,
          categorySlug: newBizCat,
          descriptionEn: newBizDesc,
          phone: newBizPhone,
          addressEn: newBizAddress,
          latitude: GOIDHOO_COORDS.lat,
          longitude: GOIDHOO_COORDS.lng,
          coverImageUrl: AUTHENTIC_IMAGES.harbourJetty,
        },
        autoApprove,
      );
      await logStaffOp('businesses', 'create', `Created business listing "${newBizNameEn}"`, id);
      setNewBizNameEn('');
      setNewBizDesc('');
      setNewBizPhone('');
      setNewBizAddress('');
      await loadAdminData();
      await onRefreshAll();
      notify(autoApprove ? 'Verified business listing published.' : 'Business listing submitted.');
    } catch (err) {
      notifyError(err, 'Could not publish business listing.');
    } finally {
      formBusyRef.current = false;
    }
  };

  const handleCreateGalleryAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = true;
    try {
      const status = can('gallery', 'approve') ? 'approved' : 'pending';
      const id = await adminSaveGalleryItem({
        authorUid: currentUser.uid,
        authorName: currentUser.displayName,
        titleEn: newGalTitleEn,
        captionEn: newGalCaptionEn,
        category: newGalCategory,
        mediaType: newGalMediaType,
        mediaUrl: newGalMediaUrl,
        status,
      });
      await logStaffOp('gallery', 'create', `Added gallery submission "${newGalTitleEn}"`, id);
      setNewGalTitleEn('');
      setNewGalMediaUrl('');
      setNewGalCaptionEn('');
      await loadAdminData();
      await onRefreshAll();
      notify('Gallery item saved.');
    } catch (err) {
      notifyError(err, 'Could not save gallery item.');
    } finally {
      formBusyRef.current = false;
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = true;
    try {
      await saveCategoryAdmin({
        slug: catSlug,
        nameEn: catNameEn,
        nameDv: catNameDv || catNameEn,
        descriptionEn: catDescEn,
        sortOrder: Number(catSortOrder) || categories.length + 1,
        isActive: true,
      });
      await logStaffOp('categories', 'edit', `Saved category "${catNameEn}"`, catSlug);
      setCatSlug('');
      setCatNameEn('');
      setCatNameDv('');
      setCatDescEn('');
      setCatSortOrder(String(categories.length + 2));
      await onRefreshAll();
      notify('Marketplace category saved.');
    } catch (err) {
      notifyError(err, 'Could not save category.');
    } finally {
      formBusyRef.current = false;
    }
  };

  const handleCreateAd = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = true;
    try {
      const active = can('ads', 'publish');
      await saveAdAdmin({
        titleEn: adTitleEn,
        sponsorName: adSponsor,
        placement: adPlacement,
        imageUrl: adImageUrl,
        targetUrl: adTargetUrl,
        isActive: active,
      });
      await logStaffOp('ads', 'create', `Saved ad "${adTitleEn}"`);
      setAdTitleEn('');
      setAdSponsor('');
      setAdImageUrl('');
      setAdTargetUrl('');
      await loadAdminData();
      await onRefreshAll();
      notify('Advertisement placement saved.');
    } catch (err) {
      notifyError(err, 'Could not save advertisement.');
    } finally {
      formBusyRef.current = false;
    }
  };

  const handleSavePlace = async (e: FormEvent) => {
    e.preventDefault();
    if (formBusyRef.current) return;
    formBusyRef.current = true;
    try {
      await savePlaceAdmin({
        nameEn: placeNameEn,
        nameDv: placeNameDv,
        category: placeCat,
        summaryEn: placeSummary,
        latitude: Number(placeLat) || GOIDHOO_COORDS.lat,
        longitude: Number(placeLng) || GOIDHOO_COORDS.lng,
        imageUrl: placeImageUrl || AUTHENTIC_IMAGES.reefLagoon,
        imageCredit: placeImageCredit || 'Maldives Virtual Tour (maldivesvirtualtour.com)',
        isFeatured: true,
        sortOrder: places.length + 1,
      });
      await logStaffOp('places', 'create', `Added landmark "${placeNameEn}"`);
      setPlaceNameEn('');
      setPlaceNameDv('');
      setPlaceSummary('');
      await onRefreshAll();
      notify('Island landmark saved.');
    } catch (err) {
      notifyError(err, 'Could not save landmark.');
    } finally {
      formBusyRef.current = false;
    }
  };

  const handleSaveCms = async (section: keyof SiteConfigPayload) => {
    if (cmsBusy) return;
    setCmsBusy(true);
    try {
      if (can('cms', 'publish')) {
        await saveSiteConfigSection(section, cmsDraft[section], currentUser.email);
        setCmsDirty(false);
        await logStaffOp('cms', 'publish', `Published CMS section "${section}"`);
        await onRefreshAll();
        notify(`Saved ${section} configuration live.`);
      } else {
        await saveCmsDraftAdmin(cmsDraft, currentUser.email);
        setCmsDirty(false);
        setCmsHasSavedDraft(true);
        await logStaffOp('cms', 'edit', `Saved CMS draft for "${section}"`);
        notify('Saved CMS draft for Superadmin review & publishing.');
      }
    } catch (err) {
      notifyError(err, `Could not save ${section} configuration.`);
    } finally {
      setCmsBusy(false);
    }
  };

  const handleSaveCmsDraft = async () => {
    if (cmsBusy) return;
    setCmsBusy(true);
    try {
      await saveCmsDraftAdmin(cmsDraft, currentUser.email);
      setCmsDirty(false);
      setCmsHasSavedDraft(true);
      await logStaffOp('cms', 'edit', 'Saved website CMS draft');
      notify('Website CMS draft saved safely (live site unchanged).');
    } catch (err) {
      notifyError(err, 'Could not save CMS draft.');
    } finally {
      setCmsBusy(false);
    }
  };

  const handleDiscardCmsDraft = async () => {
    if (cmsBusy) return;
    setCmsBusy(true);
    try {
      await discardCmsDraftAdmin();
      setCmsDraft(siteConfig);
      setCmsDirty(false);
      setCmsHasSavedDraft(false);
      notify('CMS draft discarded; restored live configuration.');
    } catch (err) {
      notifyError(err, 'Could not discard CMS draft.');
    } finally {
      setCmsBusy(false);
    }
  };

  const handlePublishAllCmsLive = async () => {
    if (cmsBusy) return;
    setCmsBusy(true);
    try {
      await publishFullSiteConfigLive(cmsDraft, currentUser.email);
      setCmsDirty(false);
      setCmsHasSavedDraft(false);
      await logStaffOp('cms', 'publish', 'Published full CMS configuration live');
      await onRefreshAll();
      notify('All Website CMS, branding, and settings published live!');
    } catch (err) {
      notifyError(err, 'Could not publish CMS live.');
    } finally {
      setCmsBusy(false);
    }
  };

  const handleResetCmsToDefault = async () => {
    if (cmsBusy) return;
    setCmsBusy(true);
    try {
      await resetSiteConfigToDefault(currentUser.email);
      setCmsDraft(DEFAULT_SITE_CONFIG);
      setCmsDirty(false);
      setCmsHasSavedDraft(false);
      setConfirmResetOpen(false);
      await onRefreshAll();
      notify('Website content, branding, and settings reset to defaults.');
    } catch (err) {
      notifyError(err, 'Could not reset CMS to defaults.');
    } finally {
      setCmsBusy(false);
    }
  };

  const pendingBusinessesCount = businesses.filter((b) => b.status === 'pending').length;
  const pendingGalleryCount = gallery.filter((g) => g.status === 'pending').length;
  const pendingReviewsCount = reviews.filter((r) => r.status === 'pending').length;
  const newEnquiriesCount = enquiries.filter((eq) => eq.status === 'new').length;

  const allSidebarItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'businesses', label: `Businesses (${pendingBusinessesCount} pending)`, icon: Store },
    { id: 'enquiries', label: `Enquiries (${newEnquiriesCount} new)`, icon: Inbox },
    { id: 'applications', label: `Team Applications (${teamAppNewCount} new)`, icon: UserCheck },
    { id: 'users', label: `Users & Roles (${users.length})`, icon: Users },
    { id: 'staff', label: `Staff Management (${staffMemberships.length})`, icon: Shield },
    { id: 'team_about', label: 'Team & About Us CMS', icon: Users },
    { id: 'page_builder', label: 'Page Order & Builder', icon: LayoutList },
    { id: 'editorial', label: 'News & Events', icon: Newspaper },
    {
      id: 'moderation',
      label: `Moderation (${pendingGalleryCount + pendingReviewsCount})`,
      icon: Image,
    },
    { id: 'partners', label: `Sponsors & Partners (${partners.length})`, icon: Handshake },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'structure', label: 'Categories, Places & Ads', icon: Megaphone },
    { id: 'cms', label: 'Website CMS & Design', icon: Palette },
    { id: 'policies', label: 'Policies & Legal', icon: Scale },
  ];
  const sidebarItems = allSidebarItems.filter((item) => authorizedTabs.includes(item.id));

  return (
    <div className="relative isolate min-h-[100svh] w-full overflow-x-clip bg-[#f2f6f5] dark:bg-[#050d16] text-slate-900 dark:text-slate-100">
      <div aria-hidden="true" className="vsg-aurora-bg" />

      {/* Floating Liquid Glass Header */}
      <header className="sticky top-3 z-30 px-4 sm:px-6 pt-3">
        <div className="max-w-7xl mx-auto rounded-2xl glass-nav liquid-specular px-5 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo size="nav" />
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-base sm:text-lg font-bold tracking-tight block leading-tight">
                  {isSuperadmin ? 'Superadmin Console' : 'Staff Workspace'}
                </span>
                {isSuperadmin && serverSessionVerified && (
                  <StatusIndicator
                    tone="success"
                    label={isPermanentOwnerSession ? 'Permanent Owner' : 'Server Verified'}
                  />
                )}
                {!isSuperadmin && staffMembership && (
                  <StatusIndicator
                    tone="info"
                    label={staffMembership.roleNames.join(' · ') || staffMembership.primaryRoleName}
                  />
                )}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block leading-tight">
                VSG Connect{' '}
                <span className="font-semibold uppercase tracking-[0.08em] text-teal-600 dark:text-teal-400">
                  Beta
                </span>{' '}
                · {currentUser.email}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {statusNote && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 px-3 py-1 rounded-xl glass-control">
                {statusNote}
              </span>
            )}
            {onPreviewBusinessPortal && (
              <Button variant="secondary" size="sm" onClick={onPreviewBusinessPortal}>
                <Store className="w-4 h-4" />
                Preview Business Portal
              </Button>
            )}
            {isSuperadmin ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  onPreviewAsUser
                    ? onPreviewAsUser({
                        cms: {
                          config: cmsDraft,
                          dirty: cmsDirty,
                          hasSavedDraft: cmsHasSavedDraft,
                        },
                        partners: partnersDraftState ?? undefined,
                      })
                    : onBackToSite()
                }
              >
                <Eye className="w-4 h-4" />
                Preview as User
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => (onSwitchToPublicSite ? onSwitchToPublicSite() : onBackToSite())}
              >
                <ArrowLeft className="w-4 h-4" />
                Switch to Public Website
              </Button>
            )}
            {onSignOut && (
              <Button variant="ghost" size="sm" onClick={onSignOut}>
                <LogOut className="w-4 h-4" />
                Sign Out
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-7 grid grid-cols-1 lg:grid-cols-12 gap-7">
        {/* Responsive Mobile Horizontal Nav Strip */}
        <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const isActive = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectAdminTab(item.id)}
                className={`relative px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-white bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] shadow-sm'
                    : 'glass-surface text-slate-700 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <aside className="hidden lg:block lg:col-span-3">
          <GlassCard className="p-2.5 space-y-1 sticky top-24">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectAdminTab(item.id)}
                  className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[42px] rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/5'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="admin-tab-pill"
                      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-xl bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] shadow-[0_8px_18px_-6px_var(--accent-shadow),inset_0_1px_0_rgba(255,255,255,0.28)]"
                    />
                  )}
                  <Icon className="relative z-10 w-4 h-4 shrink-0" />
                  <span className="relative z-10 truncate">{item.label}</span>
                </button>
              );
            })}
          </GlassCard>
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {actionError && (
            <GlassCard className="p-4 border-rose-500/35 bg-rose-500/10 flex items-center justify-between gap-3">
              <p className="text-xs text-rose-600 dark:text-rose-300">{actionError}</p>
              <Button size="sm" variant="ghost" onClick={() => setActionError(null)}>
                Dismiss
              </Button>
            </GlassCard>
          )}
          {firestoreOnline === false && (
            <GlassCard className="p-5 border-amber-500/35 bg-amber-500/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                    Cloud Firestore is currently unreachable
                  </h2>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    The database service did not respond to the connection check. Click Retry Connection to re-verify access.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void runInlineMutation(async () => {
                      const ok = await testConnection();
                      setFirestoreOnline(ok);
                      if (ok) {
                        await loadAdminData();
                        await onRefreshAll();
                        notify('Firestore connected.');
                      }
                    }, 'Could not reconnect to Cloud Firestore.')
                  }
                >
                  Retry Connection
                </Button>
              </div>
            </GlassCard>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      isSuperadmin || can('users', 'view')
                        ? { label: 'Registered Users', val: users.length }
                        : null,
                      can('businesses', 'view')
                        ? { label: 'Businesses (Total)', val: businesses.length }
                        : null,
                      can('businesses', 'view') || can('gallery', 'view') || can('reviews', 'view')
                        ? { label: 'Pending Approvals', val: pendingBusinessesCount + pendingGalleryCount + pendingReviewsCount }
                        : null,
                      can('news', 'view') || can('events', 'view')
                        ? { label: 'News & Events', val: news.length + events.length }
                        : null,
                      isSuperadmin
                        ? { label: 'Active Staff', val: staffMemberships.filter((s) => s.status === 'active').length }
                        : null,
                      isSuperadmin
                        ? { label: 'New Team Applications', val: teamAppNewCount }
                        : null,
                    ]
                      .filter((x): x is { label: string; val: number } => Boolean(x))
                      .map((stat) => (
                        <GlassCard key={stat.label} variant="dashboard" className="p-5 space-y-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</p>
                          <p className="text-2xl font-semibold tabular-nums">{stat.val}</p>
                        </GlassCard>
                      ))}
                  </div>

                  {isSuperadmin && (
                    <GlassCard variant="dashboard" className="p-6 space-y-3">
                      <h2 className="text-base font-semibold">Platform &amp; Editorial Quick Controls</h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Manage voluntary team applications, update About Us stories and team profiles, or reorder and customize public page sections.
                      </p>
                      <div className="flex flex-wrap gap-2.5">
                        <Button size="sm" variant="secondary" onClick={() => selectAdminTab('applications')}>
                          <UserCheck className="w-3.5 h-3.5" />
                          Team Applications ({teamAppNewCount} new)
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => selectAdminTab('team_about')}>
                          <Users className="w-3.5 h-3.5" />
                          Edit Team &amp; About Us
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => selectAdminTab('page_builder')}>
                          <LayoutList className="w-3.5 h-3.5" />
                          Page Order &amp; Section Builder
                        </Button>
                      </div>
                    </GlassCard>
                  )}

                  {!isSuperadmin && staffMembership && (
                    <GlassCard variant="dashboard" className="p-6 space-y-3">
                      <h2 className="text-base font-semibold">
                        Your Authorized Staff Permissions ({staffMembership.roleNames.join(', ')})
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Your workspace tabs and database actions are enforced server-side according to your appointed roles. You can switch back to the public website anytime using the header button.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {formatPermissionSummary(staffMembership.permissions).map((line) => (
                          <span
                            key={line}
                            className="text-xs px-3 py-1.5 rounded-xl glass-control text-slate-700 dark:text-slate-200"
                          >
                            {line}
                          </span>
                        ))}
                      </div>
                    </GlassCard>
                  )}

                  {(isSuperadmin || Boolean(staffMembership)) && (
                    <PasskeySecurityCard
                      getIdToken={getIdToken}
                      onNotify={notify}
                      onError={notifyError}
                    />
                  )}
                </div>
              )}

              {tab === 'applications' && isSuperadmin && (
                <TeamApplicationsAdminPanel
                  onNotify={notify}
                  onError={notifyError}
                  onCountChange={handleTeamAppCountChange}
                />
              )}

              {tab === 'policies' && isSuperadmin && (
                <LegalPoliciesAdminPanel
                  siteConfig={siteConfig}
                  adminEmail={currentUser.email}
                  onRefreshData={onRefreshAll}
                  onNotify={notify}
                />
              )}

              {tab === 'team_about' && isSuperadmin && (
                <AboutAndTeamAdminPanel
                  cmsDraft={cmsDraft}
                  cmsDirty={cmsDirty}
                  cmsHasSavedDraft={cmsHasSavedDraft}
                  cmsBusy={cmsBusy}
                  onUpdateAbout={(updater) => {
                    setCmsDirty(true);
                    setCmsDraft((d) => ({ ...d, about: updater(d.about) }));
                  }}
                  onSaveDraft={handleSaveCmsDraft}
                  onDiscardDraft={handleDiscardCmsDraft}
                  onPublishLive={handlePublishAllCmsLive}
                  onPreviewAsUser={
                    onPreviewAsUser
                      ? () =>
                          onPreviewAsUser({
                            cms: {
                              config: cmsDraft,
                              dirty: cmsDirty,
                              hasSavedDraft: cmsHasSavedDraft,
                            },
                            partners: partnersDraftState ?? undefined,
                            targetSection: 'about',
                          })
                      : undefined
                  }
                  onRefreshAll={onRefreshAll}
                  onNotify={notify}
                  onError={notifyError}
                />
              )}

              {tab === 'page_builder' && isSuperadmin && (
                <PageOrderBuilderPanel
                  adminEmail={currentUser.email}
                  livePageConfigs={pageConfigs}
                  draftPageConfigs={pageConfigDrafts}
                  onDraftsChange={(nextDrafts) => onPageConfigDraftsChange?.(nextDrafts)}
                  onPreviewPage={
                    onPreviewAsUser
                      ? (pageId, draftSections) =>
                          onPreviewAsUser({
                            cms: {
                              config: cmsDraft,
                              dirty: cmsDirty,
                              hasSavedDraft: cmsHasSavedDraft,
                            },
                            partners: partnersDraftState ?? undefined,
                            pageDrafts: {
                              ...pageConfigDrafts,
                              [pageId]: draftSections,
                            },
                            targetSection: pageId,
                          })
                      : undefined
                  }
                  onRefreshAll={onRefreshAll}
                  onNotify={notify}
                  onError={notifyError}
                />
              )}

              {tab === 'staff' && isSuperadmin && (
                <StaffManagementPanel
                  currentUser={{
                    uid: currentUser.uid,
                    email: currentUser.email,
                    displayName: currentUser.displayName,
                  }}
                  users={users}
                  staffMemberships={staffMemberships}
                  staffRoles={staffRoles}
                  auditLogs={auditLogs}
                  activityLogs={activityLogs}
                  onRefresh={loadAdminData}
                  onNotify={notify}
                  onError={notifyError}
                />
              )}

              {tab === 'businesses' && can('businesses', 'view') && (
                <div className="space-y-6">
                  {can('businesses', 'create') && (
                    <GlassCard variant="dashboard" className="p-6 space-y-4">
                      <h2 className="text-lg font-semibold">Add Business Listing</h2>
                      <form onSubmit={handleCreateBusinessAdmin} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <FieldInput
                          placeholder="Business Name (EN)"
                          value={newBizNameEn}
                          onChange={(e) => setNewBizNameEn(e.target.value)}
                          required
                        />
                        <FieldSelect
                          value={newBizCat}
                          onChange={(e) => setNewBizCat(e.target.value)}
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.slug}>
                              {c.nameEn}
                            </option>
                          ))}
                        </FieldSelect>
                        <FieldInput
                          placeholder="Phone (optional)"
                          value={newBizPhone}
                          onChange={(e) => setNewBizPhone(e.target.value)}
                        />
                        <FieldInput
                          placeholder="Address / Magu (optional)"
                          value={newBizAddress}
                          onChange={(e) => setNewBizAddress(e.target.value)}
                        />
                        <FieldInput
                          className="sm:col-span-2"
                          placeholder="Verified description (min 10 chars)"
                          value={newBizDesc}
                          onChange={(e) => setNewBizDesc(e.target.value)}
                          required
                        />
                        <div className="sm:col-span-2">
                          <Button type="submit" size="sm">
                            <Plus className="w-3.5 h-3.5" />
                            {can('businesses', 'approve') ? 'Create & Approve Listing' : 'Create Business Listing'}
                          </Button>
                        </div>
                      </form>
                    </GlassCard>
                  )}

                  <GlassCard variant="dashboard" className="p-6 space-y-4">
                    <h2 className="text-lg font-semibold">All Business Accounts ({businesses.length})</h2>
                    {businesses.length === 0 ? (
                      <p className="text-sm text-slate-500">No business applications yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {businesses.map((b) => (
                          <div
                            key={b.id}
                            className="p-4 rounded-2xl glass-control flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div>
                              <p className="text-sm font-semibold">{b.nameEn}</p>
                              <p className="text-xs text-slate-500">
                                {b.categorySlug} · Status: {b.status} · Featured: {b.isFeatured ? 'Yes' : 'No'}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {can('businesses', 'edit') && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => setEditingBusiness(b)}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </Button>
                              )}
                              {can('businesses', 'approve') && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await adminModerateBusiness(b.id, 'approved', b.isFeatured);
                                      await logStaffOp('businesses', 'approve', `Approved business "${b.nameEn}"`, b.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(`Approved ${b.nameEn}.`);
                                    }, 'Could not approve business listing.')
                                  }
                                >
                                  Approve
                                </Button>
                              )}
                              {can('businesses', 'manage') && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await adminModerateBusiness(b.id, b.status, !b.isFeatured);
                                      await logStaffOp('businesses', 'manage', `Toggled featured for "${b.nameEn}"`, b.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(b.isFeatured ? `Removed featured status from ${b.nameEn}.` : `Featured ${b.nameEn}.`);
                                    }, 'Could not update featured status.')
                                  }
                                >
                                  {b.isFeatured ? 'Unfeature' : 'Feature'}
                                </Button>
                              )}
                              {can('businesses', 'approve') && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await adminModerateBusiness(b.id, 'suspended', false);
                                      await logStaffOp('businesses', 'approve', `Suspended business "${b.nameEn}"`, b.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(`Suspended ${b.nameEn}.`);
                                    }, 'Could not suspend business listing.')
                                  }
                                >
                                  Suspend
                                </Button>
                              )}
                              {can('businesses', 'delete') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Delete ${b.nameEn}`}
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await deleteBusinessAdmin(b.id);
                                      await logStaffOp('businesses', 'delete', `Deleted business "${b.nameEn}"`, b.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(`Deleted ${b.nameEn}.`);
                                    }, 'Could not delete business listing.')
                                  }
                                >
                                  <Trash2 className="w-4 h-4 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </GlassCard>
                </div>
              )}

              {tab === 'enquiries' && can('enquiries', 'view') && (
                <GlassCard variant="dashboard" className="p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <Inbox className="w-5 h-5 text-teal-500" />
                    <h2 className="text-lg font-semibold">Support Requests & Customer Enquiries ({enquiries.length})</h2>
                  </div>
                  {enquiries.length === 0 ? (
                    <p className="text-sm text-slate-500">No enquiries or support messages found.</p>
                  ) : (
                    <div className="space-y-3">
                      {enquiries.map((eq) => (
                        <div key={eq.id} className="p-4 rounded-2xl glass-control space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold">{eq.subject} — {eq.businessName}</p>
                              <p className="text-xs text-slate-500">
                                From {eq.senderName} ({eq.senderContact}) · Status: <span className="capitalize font-medium">{eq.status}</span>
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {can('enquiries', 'edit') && (
                                <FieldSelect
                                  value={eq.status}
                                  onChange={(e) => {
                                    const next = e.target.value as EnquiryStatus;
                                    void runInlineMutation(async () => {
                                      await updateEnquiryStatus(eq.id, next);
                                      await logStaffOp('enquiries', 'edit', `Updated enquiry "${eq.subject}" to ${next}`, eq.id);
                                      await loadAdminData();
                                      notify('Enquiry status updated.');
                                    }, 'Could not update enquiry status.');
                                  }}
                                  className="px-2.5 py-1.5 min-h-[34px] text-xs"
                                >
                                  <option value="new">New</option>
                                  <option value="replied">Replied</option>
                                  <option value="archived">Archived</option>
                                </FieldSelect>
                              )}
                              {can('enquiries', 'delete') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await deleteEnquiryAdmin(eq.id);
                                      await logStaffOp('enquiries', 'delete', `Deleted enquiry "${eq.subject}"`, eq.id);
                                      await loadAdminData();
                                      notify('Enquiry deleted.');
                                    }, 'Could not delete enquiry.')
                                  }
                                >
                                  <Trash2 className="w-4 h-4 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300">{eq.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </GlassCard>
              )}

              {tab === 'users' && (isSuperadmin || can('users', 'view')) && (
                <GlassCard variant="dashboard" className="p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">User Accounts & Role Assignments</h2>
                    {!isSuperadmin && (
                      <span className="text-xs text-slate-500">Read-only staff view</span>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs text-slate-500 border-b border-slate-900/10 dark:border-white/10">
                        <tr>
                          <th className="py-2 pe-4">Name</th>
                          <th className="py-2 pe-4">Email</th>
                          <th className="py-2 pe-4">Role</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/10 dark:divide-white/10">
                        {users.map((u) => {
                          const isOwnerRow = isPrimaryOwnerEmail(u.email);
                          return (
                            <tr key={u.id}>
                              <td className="py-3 pe-4 font-medium">
                                <div className="flex items-center gap-2">
                                  <span>{u.displayName}</span>
                                  {isOwnerRow && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border border-teal-500/35 bg-teal-500/12 text-teal-600 dark:text-teal-300">
                                      <Lock className="w-2.5 h-2.5" />
                                      Permanent Owner
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 pe-4 text-slate-500">{u.email}</td>
                              <td className="py-3 pe-4">
                                <FieldSelect
                                  value={u.role}
                                  disabled={!isSuperadmin || isOwnerRow}
                                  onChange={(e) => {
                                    const nextRole = e.target.value as UserRole;
                                    void runInlineMutation(async () => {
                                      await adminUpdateUserRoleAndStatus(
                                        u.id,
                                        nextRole,
                                        u.status,
                                        currentUser.email,
                                      );
                                      await loadAdminData();
                                      notify(`Updated role for ${u.displayName}`);
                                    }, `Could not update role for ${u.displayName}.`);
                                  }}
                                  className="px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs disabled:opacity-60"
                                >
                                  <option value="resident">Resident</option>
                                  <option value="business_owner">Business Owner</option>
                                  <option value="moderator">Moderator</option>
                                  <option value="superadmin">Superadmin</option>
                                </FieldSelect>
                              </td>
                              <td className="py-3">
                                <FieldSelect
                                  value={u.status}
                                  disabled={!isSuperadmin || isOwnerRow}
                                  onChange={(e) => {
                                    const nextStatus = e.target.value as AccountStatus;
                                    void runInlineMutation(async () => {
                                      await adminUpdateUserRoleAndStatus(
                                        u.id,
                                        u.role,
                                        nextStatus,
                                        currentUser.email,
                                      );
                                      await loadAdminData();
                                      notify(`Updated status for ${u.displayName}`);
                                    }, `Could not update status for ${u.displayName}.`);
                                  }}
                                  className="px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs disabled:opacity-60"
                                >
                                  <option value="active">Active</option>
                                  <option value="suspended">Suspended</option>
                                </FieldSelect>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </GlassCard>
              )}

              {tab === 'editorial' && (can('news', 'view') || can('events', 'view')) && (
                <div className="space-y-6">
                  {can('news', 'view') && (
                    <GlassCard variant="dashboard" className="p-6 space-y-4">
                      <h2 className="text-lg font-semibold">News & Announcements</h2>
                      {can('news', 'create') && (
                        <form onSubmit={handleCreateNews} className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <FieldInput
                              placeholder="Headline (English)"
                              value={newsTitleEn}
                              onChange={(e) => setNewsTitleEn(e.target.value)}
                              required
                            />
                            <FieldInput
                              dir="rtl"
                              lang="dv"
                              placeholder="ސުރުޚީ (ދިވެހި)"
                              value={newsTitleDv}
                              onChange={(e) => setNewsTitleDv(e.target.value)}
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <FieldSelect
                              value={newsKind}
                              onChange={(e) => setNewsKind(e.target.value as 'news' | 'announcement')}
                            >
                              <option value="news">News</option>
                              <option value="announcement">Announcement</option>
                            </FieldSelect>
                            <FieldSelect
                              value={newsPriority}
                              onChange={(e) => setNewsPriority(e.target.value as 'normal' | 'important')}
                            >
                              <option value="normal">Normal Priority</option>
                              <option value="important">Important Alert Banner</option>
                            </FieldSelect>
                            <FieldInput
                              placeholder="One-line summary"
                              value={newsSummaryEn}
                              onChange={(e) => setNewsSummaryEn(e.target.value)}
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <FieldInput
                              placeholder="Article Image URL (optional)"
                              value={newsImageUrl}
                              onChange={(e) => setNewsImageUrl(e.target.value)}
                            />
                            <FieldInput
                              placeholder="Photo Credit (optional)"
                              value={newsImageCredit}
                              onChange={(e) => setNewsImageCredit(e.target.value)}
                            />
                          </div>
                          <FieldTextarea
                            rows={3}
                            placeholder="Full news or announcement body..."
                            value={newsBodyEn}
                            onChange={(e) => setNewsBodyEn(e.target.value)}
                            required
                          />
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {can('news', 'publish') ? (
                              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={newsPublishNow}
                                  onChange={(e) => setNewsPublishNow(e.target.checked)}
                                />
                                Publish immediately
                              </label>
                            ) : (
                              <span className="text-xs text-slate-500">Saved as unpublished draft (requires Publish permission).</span>
                            )}
                            <Button type="submit" size="sm">
                              {can('news', 'publish') && newsPublishNow ? 'Publish News' : 'Save Draft Article'}
                            </Button>
                          </div>
                        </form>
                      )}

                      <div className="pt-4 border-t border-slate-900/10 dark:border-white/10 space-y-2">
                        {news.map((n) => (
                          <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 text-sm py-2">
                            <div>
                              <span className="font-medium">{n.titleEn}</span>{' '}
                              <span className="text-xs text-slate-500">
                                ({n.kind} · {n.priority} · {n.isPublished ? 'Published' : 'Draft'})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {can('news', 'edit') && (
                                <Button size="sm" variant="secondary" onClick={() => setEditingNews(n)}>
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </Button>
                              )}
                              {can('news', 'publish') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await toggleNewsPublishedAdmin(n.id, !n.isPublished);
                                      await logStaffOp('news', 'publish', `${!n.isPublished ? 'Published' : 'Unpublished'} news "${n.titleEn}"`, n.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(!n.isPublished ? `Published "${n.titleEn}".` : `Unpublished "${n.titleEn}".`);
                                    }, 'Could not update news publish status.')
                                  }
                                >
                                  {n.isPublished ? 'Unpublish' : 'Publish'}
                                </Button>
                              )}
                              {can('news', 'delete') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await deleteNewsAdmin(n.id);
                                      await logStaffOp('news', 'delete', `Deleted news "${n.titleEn}"`, n.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(`Deleted "${n.titleEn}".`);
                                    }, 'Could not delete news item.')
                                  }
                                >
                                  <Trash2 className="w-4 h-4 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </GlassCard>
                  )}

                  {can('events', 'view') && (
                    <GlassCard variant="dashboard" className="p-6 space-y-4">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-teal-500" />
                        <h2 className="text-lg font-semibold">Manage Island Events</h2>
                      </div>
                      {can('events', 'create') && (
                        <form onSubmit={handleCreateEvent} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <FieldInput
                            placeholder="Event Title (English)"
                            value={evTitleEn}
                            onChange={(e) => setEvTitleEn(e.target.value)}
                            required
                          />
                          <FieldInput
                            dir="rtl"
                            lang="dv"
                            placeholder="ހަރަކާތުގެ ނަން (ދިވެހި)"
                            value={evTitleDv}
                            onChange={(e) => setEvTitleDv(e.target.value)}
                          />
                          <FieldInput
                            placeholder="Location (e.g. Sh. Goidhoo Harbour)"
                            value={evLocationEn}
                            onChange={(e) => setEvLocationEn(e.target.value)}
                            required
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <FieldInput
                              type="date"
                              value={evDate}
                              onChange={(e) => setEvDate(e.target.value)}
                              required
                            />
                            <FieldInput
                              placeholder="Time (e.g. 16:30)"
                              value={evTime}
                              onChange={(e) => setEvTime(e.target.value)}
                            />
                          </div>
                          <FieldInput
                            className="sm:col-span-2"
                            placeholder="Event details..."
                            value={evDescEn}
                            onChange={(e) => setEvDescEn(e.target.value)}
                          />
                          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                            {can('events', 'publish') ? (
                              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={evPublishNow}
                                  onChange={(e) => setEvPublishNow(e.target.checked)}
                                />
                                Publish immediately
                              </label>
                            ) : (
                              <span className="text-xs text-slate-500">Saved as unpublished event draft.</span>
                            )}
                            <Button type="submit" size="sm">
                              {can('events', 'publish') && evPublishNow ? 'Publish Event' : 'Save Draft Event'}
                            </Button>
                          </div>
                        </form>
                      )}

                      <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-2">
                        {events.map((ev) => (
                          <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 text-sm py-2">
                            <span>
                              {ev.titleEn} · {ev.eventDate} ({ev.isPublished ? 'Published' : 'Draft'})
                            </span>
                            <div className="flex items-center gap-1.5">
                              {can('events', 'edit') && (
                                <Button size="sm" variant="secondary" onClick={() => setEditingEvent(ev)}>
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </Button>
                              )}
                              {can('events', 'publish') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await toggleEventPublishedAdmin(ev.id, !ev.isPublished);
                                      await logStaffOp('events', 'publish', `${!ev.isPublished ? 'Published' : 'Unpublished'} event "${ev.titleEn}"`, ev.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(!ev.isPublished ? `Published "${ev.titleEn}".` : `Unpublished "${ev.titleEn}".`);
                                    }, 'Could not update event publish status.')
                                  }
                                >
                                  {ev.isPublished ? 'Unpublish' : 'Publish'}
                                </Button>
                              )}
                              {can('events', 'delete') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await deleteEventAdmin(ev.id);
                                      await logStaffOp('events', 'delete', `Deleted event "${ev.titleEn}"`, ev.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(`Deleted "${ev.titleEn}".`);
                                    }, 'Could not delete event.')
                                  }
                                >
                                  <Trash2 className="w-4 h-4 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </GlassCard>
                  )}
                </div>
              )}

              {tab === 'moderation' && (can('gallery', 'view') || can('reviews', 'view')) && (
                <div className="space-y-6">
                  {can('gallery', 'view') && (
                    <GlassCard variant="dashboard" className="p-6 space-y-4">
                      <h2 className="text-lg font-semibold">Gallery Submissions ({gallery.length})</h2>
                      {can('gallery', 'create') && (
                        <form onSubmit={handleCreateGalleryAdmin} className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
                          <FieldInput
                            placeholder="Photo / Video Title"
                            value={newGalTitleEn}
                            onChange={(e) => setNewGalTitleEn(e.target.value)}
                            required
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <FieldSelect
                              value={newGalCategory}
                              onChange={(e) => setNewGalCategory(e.target.value as GallerySubmission['category'])}
                            >
                              <option value="scenery">Scenery</option>
                              <option value="culture">Culture</option>
                              <option value="food">Food</option>
                              <option value="activities">Activities</option>
                            </FieldSelect>
                            <FieldSelect
                              value={newGalMediaType}
                              onChange={(e) => setNewGalMediaType(e.target.value as 'photo' | 'video')}
                            >
                              <option value="photo">Photo</option>
                              <option value="video">Video</option>
                            </FieldSelect>
                          </div>
                          <FieldInput
                            placeholder="Media URL (https://... or /src/assets/...)"
                            value={newGalMediaUrl}
                            onChange={(e) => setNewGalMediaUrl(e.target.value)}
                            required
                          />
                          <FieldInput
                            placeholder="Caption & Photo Credit (optional)"
                            value={newGalCaptionEn}
                            onChange={(e) => setNewGalCaptionEn(e.target.value)}
                          />
                          <div>
                            <Button type="submit" size="sm">
                              <Plus className="w-3.5 h-3.5" />
                              Add Gallery Item
                            </Button>
                          </div>
                        </form>
                      )}
                      {gallery.length === 0 ? (
                        <p className="text-sm text-slate-500">No community gallery submissions yet.</p>
                      ) : (
                        gallery.map((g) => (
                          <div
                            key={g.id}
                            className="p-4 rounded-2xl glass-control flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <p className="text-sm font-semibold">{g.titleEn}</p>
                              <p className="text-xs text-slate-500">
                                By {g.authorName} · {g.category} · Status: {g.status}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {can('gallery', 'edit') && (
                                <Button size="sm" variant="secondary" onClick={() => setEditingGallery(g)}>
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </Button>
                              )}
                              {can('gallery', 'approve') && (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      void runInlineMutation(async () => {
                                        await moderateGalleryItem(g.id, 'approved');
                                        await logStaffOp('gallery', 'approve', `Approved gallery item "${g.titleEn}"`, g.id);
                                        await loadAdminData();
                                        await onRefreshAll();
                                        notify(`Approved "${g.titleEn}".`);
                                      }, 'Could not approve gallery item.')
                                    }
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      void runInlineMutation(async () => {
                                        await moderateGalleryItem(g.id, 'rejected');
                                        await logStaffOp('gallery', 'approve', `Rejected gallery item "${g.titleEn}"`, g.id);
                                        await loadAdminData();
                                        await onRefreshAll();
                                        notify(`Rejected "${g.titleEn}".`);
                                      }, 'Could not reject gallery item.')
                                    }
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Reject
                                  </Button>
                                </>
                              )}
                              {can('gallery', 'delete') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await deleteGalleryItem(g.id);
                                      await logStaffOp('gallery', 'delete', `Deleted gallery item "${g.titleEn}"`, g.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(`Deleted "${g.titleEn}".`);
                                    }, 'Could not delete gallery item.')
                                  }
                                >
                                  <Trash2 className="w-4 h-4 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </GlassCard>
                  )}

                  {can('reviews', 'view') && (
                    <GlassCard variant="dashboard" className="p-6 space-y-4">
                      <h2 className="text-lg font-semibold">Community Reviews ({reviews.length})</h2>
                      {reviews.length === 0 ? (
                        <p className="text-sm text-slate-500">No community reviews submitted yet.</p>
                      ) : (
                        reviews.map((r) => (
                          <div
                            key={r.id}
                            className="p-4 rounded-2xl glass-control flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="max-w-lg">
                              <p className="text-sm font-semibold">
                                {r.targetName} — {r.rating}/5 by {r.authorName}
                              </p>
                              <p className="text-xs text-slate-500 mt-1">{r.comment}</p>
                              <p className="text-xs text-teal-500 mt-1 capitalize">{r.status}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {can('reviews', 'edit') && (
                                <Button size="sm" variant="secondary" onClick={() => setEditingReview(r)}>
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </Button>
                              )}
                              {can('reviews', 'approve') && (
                                <>
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      void runInlineMutation(async () => {
                                        await moderateReviewItem(r.id, 'approved');
                                        await logStaffOp('reviews', 'approve', `Approved review on "${r.targetName}"`, r.id);
                                        await loadAdminData();
                                        await onRefreshAll();
                                        notify('Approved review.');
                                      }, 'Could not approve review.')
                                    }
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      void runInlineMutation(async () => {
                                        await moderateReviewItem(r.id, 'rejected');
                                        await logStaffOp('reviews', 'approve', `Rejected review on "${r.targetName}"`, r.id);
                                        await loadAdminData();
                                        await onRefreshAll();
                                        notify('Rejected review.');
                                      }, 'Could not reject review.')
                                    }
                                  >
                                    Reject
                                  </Button>
                                </>
                              )}
                              {can('reviews', 'delete') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await deleteReviewItem(r.id);
                                      await logStaffOp('reviews', 'delete', `Deleted review on "${r.targetName}"`, r.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify('Deleted review.');
                                    }, 'Could not delete review.')
                                  }
                                >
                                  <Trash2 className="w-4 h-4 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </GlassCard>
                  )}
                </div>
              )}

              {tab === 'structure' &&
                (can('categories', 'view') || can('places', 'view') || can('ads', 'view')) && (
                  <div className="space-y-6">
                    {can('categories', 'view') && (
                      <GlassCard variant="dashboard" className="p-6 space-y-4">
                        <h2 className="text-lg font-semibold">Marketplace Categories</h2>
                        {(can('categories', 'create') || can('categories', 'edit')) && (
                          <form onSubmit={handleCreateCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <FieldInput
                              placeholder="Slug (e.g. diving)"
                              value={catSlug}
                              onChange={(e) => setCatSlug(e.target.value)}
                              required
                            />
                            <FieldInput
                              placeholder="Name (English)"
                              value={catNameEn}
                              onChange={(e) => setCatNameEn(e.target.value)}
                              required
                            />
                            <FieldInput
                              dir="rtl"
                              lang="dv"
                              placeholder="ނަން (ދިވެހި)"
                              value={catNameDv}
                              onChange={(e) => setCatNameDv(e.target.value)}
                            />
                            <FieldInput
                              className="sm:col-span-2"
                              placeholder="Category Description (optional)"
                              value={catDescEn}
                              onChange={(e) => setCatDescEn(e.target.value)}
                            />
                            <FieldInput
                              type="number"
                              placeholder="Sort Order"
                              value={catSortOrder}
                              onChange={(e) => setCatSortOrder(e.target.value)}
                            />
                            <Button type="submit" size="sm">Add / Update Category</Button>
                          </form>
                        )}
                        <div className="divide-y divide-slate-900/10 dark:divide-white/10">
                          {categories.map((c) => (
                            <div key={c.id} className="py-2 flex items-center justify-between text-sm gap-2">
                              <span>
                                {c.nameEn} ({c.slug}) · Order {c.sortOrder}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {can('categories', 'edit') && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      setCatSlug(c.slug);
                                      setCatNameEn(c.nameEn);
                                      setCatNameDv(c.nameDv);
                                      setCatDescEn(c.descriptionEn ?? '');
                                      setCatSortOrder(String(c.sortOrder));
                                    }}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Edit
                                  </Button>
                                )}
                                {can('categories', 'delete') && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      void runInlineMutation(async () => {
                                        await deleteCategoryAdmin(c.id);
                                        await logStaffOp('categories', 'delete', `Deleted category "${c.nameEn}"`, c.id);
                                        await onRefreshAll();
                                        notify(`Deleted category "${c.nameEn}".`);
                                      }, 'Could not delete category.')
                                    }
                                  >
                                    <Trash2 className="w-4 h-4 text-rose-500" />
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </GlassCard>
                    )}

                    {can('places', 'view') && (
                      <GlassCard variant="dashboard" className="p-6 space-y-4">
                        <h2 className="text-lg font-semibold">Island Landmarks & Map Pins</h2>
                        {can('places', 'create') && (
                          <form onSubmit={handleSavePlace} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <FieldInput
                              placeholder="Landmark Name (English)"
                              value={placeNameEn}
                              onChange={(e) => setPlaceNameEn(e.target.value)}
                              required
                            />
                            <FieldInput
                              dir="rtl"
                              lang="dv"
                              placeholder="ތަނުގެ ނަން (ދިވެހި)"
                              value={placeNameDv}
                              onChange={(e) => setPlaceNameDv(e.target.value)}
                            />
                            <FieldSelect
                              value={placeCat}
                              onChange={(e) => setPlaceCat(e.target.value as PlaceCategory)}
                            >
                              <option value="nature">Nature / Beach / Reef</option>
                              <option value="agriculture">Agriculture</option>
                              <option value="civic">Civic</option>
                              <option value="harbour">Harbour</option>
                              <option value="heritage">Heritage</option>
                              <option value="education">Education</option>
                              <option value="health">Health</option>
                            </FieldSelect>
                            <div className="grid grid-cols-2 gap-2">
                              <FieldInput
                                placeholder="Latitude"
                                value={placeLat}
                                onChange={(e) => setPlaceLat(e.target.value)}
                              />
                              <FieldInput
                                placeholder="Longitude"
                                value={placeLng}
                                onChange={(e) => setPlaceLng(e.target.value)}
                              />
                            </div>
                            <FieldInput
                              placeholder="Landmark Image URL"
                              value={placeImageUrl}
                              onChange={(e) => setPlaceImageUrl(e.target.value)}
                            />
                            <FieldInput
                              placeholder="Photo Credit (e.g. Maldives Virtual Tour)"
                              value={placeImageCredit}
                              onChange={(e) => setPlaceImageCredit(e.target.value)}
                            />
                            <FieldInput
                              className="sm:col-span-2"
                              placeholder="Verified summary"
                              value={placeSummary}
                              onChange={(e) => setPlaceSummary(e.target.value)}
                              required
                            />
                            <div>
                              <Button type="submit" size="sm">Save Map Place</Button>
                            </div>
                          </form>
                        )}

                        <div className="divide-y divide-slate-900/10 dark:divide-white/10 pt-2">
                          {places.map((p) => (
                            <div key={p.id} className="py-2 flex items-center justify-between text-sm gap-2">
                              <span>
                                {p.nameEn} ({p.category})
                              </span>
                              <div className="flex items-center gap-1.5">
                                {can('places', 'edit') && (
                                  <Button size="sm" variant="secondary" onClick={() => setEditingPlace(p)}>
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Edit
                                  </Button>
                                )}
                                {can('places', 'delete') && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`Delete ${p.nameEn}`}
                                    onClick={() =>
                                      void runInlineMutation(async () => {
                                        await deletePlaceAdmin(p.id);
                                        await logStaffOp('places', 'delete', `Deleted landmark "${p.nameEn}"`, p.id);
                                        await onRefreshAll();
                                        notify(`Deleted landmark "${p.nameEn}".`);
                                      }, 'Could not delete landmark.')
                                    }
                                  >
                                    <Trash2 className="w-4 h-4 text-rose-500" />
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </GlassCard>
                    )}

                    {can('ads', 'view') && (
                      <GlassCard variant="dashboard" className="p-6 space-y-4">
                        <h2 className="text-lg font-semibold">Public Advertisements</h2>
                        {can('ads', 'create') && (
                          <form onSubmit={handleCreateAd} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <FieldInput
                              placeholder="Ad Headline"
                              value={adTitleEn}
                              onChange={(e) => setAdTitleEn(e.target.value)}
                              required
                            />
                            <FieldInput
                              placeholder="Sponsor Name"
                              value={adSponsor}
                              onChange={(e) => setAdSponsor(e.target.value)}
                              required
                            />
                            <FieldSelect
                              value={adPlacement}
                              onChange={(e) =>
                                setAdPlacement(e.target.value as 'home_banner' | 'marketplace_top' | 'sidebar')
                              }
                            >
                              <option value="home_banner">Homepage Banner</option>
                              <option value="marketplace_top">Marketplace Top</option>
                              <option value="sidebar">Sidebar</option>
                            </FieldSelect>
                            <FieldInput
                              placeholder="Image URL (optional)"
                              value={adImageUrl}
                              onChange={(e) => setAdImageUrl(e.target.value)}
                            />
                            <FieldInput
                              className="sm:col-span-2"
                              placeholder="Destination URL (https://...)"
                              value={adTargetUrl}
                              onChange={(e) => setAdTargetUrl(e.target.value)}
                            />
                            <div>
                              <Button type="submit" size="sm">Create Ad</Button>
                            </div>
                          </form>
                        )}

                        {ads.map((a) => (
                          <div key={a.id} className="flex items-center justify-between text-sm py-2 border-t border-slate-900/10 dark:border-white/10 gap-2">
                            <span>
                              {a.titleEn} · {a.sponsorName} ({a.placement}) {a.isActive ? '· Active' : '· Inactive'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {can('ads', 'edit') && (
                                <Button size="sm" variant="secondary" onClick={() => setEditingAd(a)}>
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </Button>
                              )}
                              {can('ads', 'delete') && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void runInlineMutation(async () => {
                                      await deleteAdAdmin(a.id);
                                      await logStaffOp('ads', 'delete', `Deleted ad "${a.titleEn}"`, a.id);
                                      await loadAdminData();
                                      await onRefreshAll();
                                      notify(`Deleted advertisement "${a.titleEn}".`);
                                    }, 'Could not delete advertisement.')
                                  }
                                >
                                  <Trash2 className="w-4 h-4 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </GlassCard>
                    )}
                  </div>
                )}

              {tab === 'partners' && can('partners', 'view') && (
                <PartnersAdminPanel
                  livePartners={partners}
                  liveConfig={siteConfig.partners}
                  adminEmail={currentUser.email}
                  draftState={partnersDraftState}
                  onDraftChange={onPartnersDraftChange}
                  onPreviewAsUser={
                    isSuperadmin
                      ? (override) =>
                          onPreviewAsUser?.({
                            cms: {
                              config: cmsDraft,
                              dirty: cmsDirty,
                              hasSavedDraft: cmsHasSavedDraft,
                            },
                            partners: override,
                          })
                      : undefined
                  }
                  onRefreshData={async () => {
                    await loadAdminData();
                    await onRefreshAll();
                  }}
                  onNotify={notify}
                />
              )}

              {tab === 'notifications' && isSuperadmin && currentUser && (
                <NotificationsAdminPanel
                  currentUser={currentUser}
                  users={users}
                  getIdToken={getIdToken}
                  adminSessionToken={adminSessionToken}
                  onStatus={notify}
                  onError={(msg) => notifyError(null, msg)}
                />
              )}

              {tab === 'cms' && can('cms', 'view') && (
                <div className="space-y-6">
                  {/* Draft, Preview, Publish & Reset Bar */}
                  <GlassCard variant="dashboard" className="p-5 flex flex-col gap-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Palette className="w-5 h-5 text-teal-500" />
                          <h2 className="text-lg font-semibold">Website CMS, Branding & Settings</h2>
                          <span
                            className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                              cmsDirty || cmsHasSavedDraft
                                ? 'border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                                : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                            }`}
                          >
                            {cmsDirty || cmsHasSavedDraft ? 'Draft Mode' : 'Live Published'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          Edit pages, media, branding, navigation, and settings. Save drafts safely, preview before going live, or reset to defaults.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isSuperadmin && (cmsDirty || cmsHasSavedDraft) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={cmsBusy}
                            onClick={handleDiscardCmsDraft}
                          >
                            Discard Draft
                          </Button>
                        )}
                        {can('cms', 'edit') && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={cmsBusy}
                            onClick={handleSaveCmsDraft}
                          >
                            <Save className="w-3.5 h-3.5" />
                            Save Draft
                          </Button>
                        )}
                        {isSuperadmin && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={cmsBusy}
                            onClick={() =>
                              onPreviewAsUser
                                ? onPreviewAsUser({
                                    cms: {
                                      config: cmsDraft,
                                      dirty: cmsDirty,
                                      hasSavedDraft: cmsHasSavedDraft,
                                    },
                                    partners: partnersDraftState ?? undefined,
                                  })
                                : onBackToSite()
                            }
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview as User
                          </Button>
                        )}
                        {can('cms', 'publish') && (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={cmsBusy}
                            onClick={handlePublishAllCmsLive}
                          >
                            <Check className="w-3.5 h-3.5" />
                            Publish Changes
                          </Button>
                        )}
                      </div>
                    </div>

                    {isSuperadmin && (
                      <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Restore verified Shaviyani Goidhoo default copy, imagery, navigation, and settings.
                        </span>
                        {!confirmResetOpen ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={cmsBusy}
                            onClick={() => setConfirmResetOpen(true)}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reset to Default
                          </Button>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={cmsBusy}
                              onClick={handleResetCmsToDefault}
                            >
                              Confirm Reset to Default
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={cmsBusy}
                              onClick={() => setConfirmResetOpen(false)}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </GlassCard>

                  {/* Homepage Content, Media & Sections */}
                  <GlassCard variant="dashboard" className="p-6 space-y-4">
                    <h2 className="text-lg font-semibold">Homepage Content, Media & Sections</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FieldInput
                        value={cmsDraft.home.heroTitleEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroTitleEn: e.target.value } }));
                        }}
                        placeholder="Hero Title (English)"
                      />
                      <FieldInput
                        dir="rtl"
                        lang="dv"
                        value={cmsDraft.home.heroTitleDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroTitleDv: e.target.value } }));
                        }}
                        placeholder="Hero Title (Dhivehi)"
                      />
                      <FieldTextarea
                        rows={2}
                        value={cmsDraft.home.heroSubtitleEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroSubtitleEn: e.target.value } }));
                        }}
                        placeholder="Hero Subtitle (English)"
                      />
                      <FieldTextarea
                        dir="rtl"
                        lang="dv"
                        rows={2}
                        value={cmsDraft.home.heroSubtitleDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroSubtitleDv: e.target.value } }));
                        }}
                        placeholder="Hero Subtitle (Dhivehi)"
                      />
                      <FieldInput
                        value={cmsDraft.home.featuredNoticeEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, featuredNoticeEn: e.target.value } }));
                        }}
                        placeholder="Hero Photo Caption (English)"
                      />
                      <FieldInput
                        dir="rtl"
                        lang="dv"
                        value={cmsDraft.home.featuredNoticeDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, featuredNoticeDv: e.target.value } }));
                        }}
                        placeholder="Hero Photo Caption (Dhivehi)"
                      />
                      <FieldInput
                        value={cmsDraft.home.heroPrimaryCtaEn ?? ''}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroPrimaryCtaEn: e.target.value } }));
                        }}
                        placeholder="Primary Button Label (English)"
                      />
                      <FieldInput
                        dir="rtl"
                        lang="dv"
                        value={cmsDraft.home.heroPrimaryCtaDv ?? ''}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroPrimaryCtaDv: e.target.value } }));
                        }}
                        placeholder="Primary Button Label (Dhivehi)"
                      />
                      <FieldInput
                        value={cmsDraft.home.heroSecondaryCtaEn ?? ''}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroSecondaryCtaEn: e.target.value } }));
                        }}
                        placeholder="Secondary Button Label (English)"
                      />
                      <FieldInput
                        dir="rtl"
                        lang="dv"
                        value={cmsDraft.home.heroSecondaryCtaDv ?? ''}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, home: { ...d.home, heroSecondaryCtaDv: e.target.value } }));
                        }}
                        placeholder="Secondary Button Label (Dhivehi)"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div className="sm:col-span-8">
                        <FieldInput
                          value={cmsDraft.home.heroImageUrl}
                          onChange={(e) => {
                            setCmsDirty(true);
                            setCmsDraft((d) => ({ ...d, home: { ...d.home, heroImageUrl: e.target.value } }));
                          }}
                          placeholder="Hero Banner Image URL"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          ref={heroFileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleUploadHeroImage(e.target.files?.[0])}
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full"
                          onClick={() => heroFileInputRef.current?.click()}
                        >
                          <Upload className="w-4 h-4" />
                          Upload Hero Image
                        </Button>
                      </div>
                      <div className="sm:col-span-12">
                        <FieldInput
                          value={cmsDraft.home.heroImageCredit ?? ''}
                          onChange={(e) => {
                            setCmsDirty(true);
                            setCmsDraft((d) => ({
                              ...d,
                              home: { ...d.home, heroImageCredit: e.target.value },
                            }));
                          }}
                          placeholder="Hero Photo Credit (displayed below hero image)"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm">
                      {(
                        [
                          ['showNewsSection', 'Show Newsroom'],
                          ['showEventsSection', 'Show Upcoming Events'],
                          ['showAds', 'Show Sponsor Banner'],
                          ['showFeaturedBusinesses', 'Show Featured Businesses'],
                          ['showPlacesSection', 'Show Places Highlight'],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cmsDraft.home[key]}
                            onChange={(e) => {
                              setCmsDirty(true);
                              setCmsDraft((d) => ({
                                ...d,
                                home: { ...d.home, [key]: e.target.checked },
                              }));
                            }}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    {can('cms', 'edit') && (
                      <Button size="sm" onClick={() => handleSaveCms('home')}>
                        {can('cms', 'publish') ? 'Publish Homepage CMS' : 'Save Homepage Draft'}
                      </Button>
                    )}
                  </GlassCard>

                  {/* Navigation Menu & Branding */}
                  <GlassCard variant="dashboard" className="p-6 space-y-4">
                    <h2 className="text-lg font-semibold">Navigation Menu & Branding</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <FieldInput
                        value={cmsDraft.navigation.brandName}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            navigation: { ...d.navigation, brandName: e.target.value },
                          }));
                        }}
                        placeholder="Brand Name"
                      />
                      <FieldInput
                        value={cmsDraft.navigation.taglineEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            navigation: { ...d.navigation, taglineEn: e.target.value },
                          }));
                        }}
                        placeholder="Tagline (English)"
                      />
                      <FieldInput
                        dir="rtl"
                        lang="dv"
                        value={cmsDraft.navigation.taglineDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            navigation: { ...d.navigation, taglineDv: e.target.value },
                          }));
                        }}
                        placeholder="Tagline (Dhivehi)"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          ['homeLabelEn', 'homeLabelDv', 'Home'],
                          ['marketplaceLabelEn', 'marketplaceLabelDv', 'Marketplace'],
                          ['galleryLabelEn', 'galleryLabelDv', 'Reviews'],
                          ['aboutLabelEn', 'aboutLabelDv', 'About Us'],
                          ['profileLabelEn', 'profileLabelDv', 'Profile'],
                        ] as const
                      ).map(([enKey, dvKey, label]) => (
                        <div key={enKey} className="grid grid-cols-2 gap-2">
                          <FieldInput
                            value={cmsDraft.navigation[enKey]}
                            onChange={(e) => {
                              setCmsDirty(true);
                              setCmsDraft((d) => ({
                                ...d,
                                navigation: { ...d.navigation, [enKey]: e.target.value },
                              }));
                            }}
                            placeholder={`${label} (EN)`}
                          />
                          <FieldInput
                            dir="rtl"
                            lang="dv"
                            value={cmsDraft.navigation[dvKey]}
                            onChange={(e) => {
                              setCmsDirty(true);
                              setCmsDraft((d) => ({
                                ...d,
                                navigation: { ...d.navigation, [dvKey]: e.target.value },
                              }));
                            }}
                            placeholder={`${label} (DV)`}
                          />
                        </div>
                      ))}
                    </div>
                    {can('cms', 'edit') && (
                      <Button size="sm" onClick={() => handleSaveCms('navigation')}>
                        {can('cms', 'publish') ? 'Publish Navigation & Branding' : 'Save Navigation Draft'}
                      </Button>
                    )}
                  </GlassCard>

                  {/* About Us & Island Page Content */}
                  <GlassCard variant="dashboard" className="p-6 space-y-4">
                    <h2 className="text-lg font-semibold">About Us, Council Note & Island Guide Pages</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FieldTextarea
                        rows={3}
                        value={cmsDraft.about.introEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, introEn: e.target.value } }));
                        }}
                        placeholder="Island Introduction (EN)"
                      />
                      <FieldTextarea
                        dir="rtl"
                        lang="dv"
                        rows={3}
                        value={cmsDraft.about.introDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, introDv: e.target.value } }));
                        }}
                        placeholder="Island Introduction (DV)"
                      />
                      <FieldTextarea
                        rows={3}
                        value={cmsDraft.about.historyEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, historyEn: e.target.value } }));
                        }}
                        placeholder="History & Culture (EN)"
                      />
                      <FieldTextarea
                        dir="rtl"
                        lang="dv"
                        rows={3}
                        value={cmsDraft.about.historyDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, historyDv: e.target.value } }));
                        }}
                        placeholder="History & Culture (DV)"
                      />
                      <FieldTextarea
                        rows={3}
                        value={cmsDraft.about.tourismEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, tourismEn: e.target.value } }));
                        }}
                        placeholder="Tourism Information (EN)"
                      />
                      <FieldTextarea
                        dir="rtl"
                        lang="dv"
                        rows={3}
                        value={cmsDraft.about.tourismDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, tourismDv: e.target.value } }));
                        }}
                        placeholder="Tourism Information (DV)"
                      />
                      <FieldTextarea
                        rows={2}
                        value={cmsDraft.about.councilNoteEn}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, councilNoteEn: e.target.value } }));
                        }}
                        placeholder="Island Council / Community Note (EN)"
                      />
                      <FieldTextarea
                        dir="rtl"
                        lang="dv"
                        rows={2}
                        value={cmsDraft.about.councilNoteDv}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({ ...d, about: { ...d.about, councilNoteDv: e.target.value } }));
                        }}
                        placeholder="Island Council / Community Note (DV)"
                      />
                    </div>
                    <FieldInput
                      value={cmsDraft.about.contactEmail}
                      onChange={(e) => {
                        setCmsDirty(true);
                        setCmsDraft((d) => ({
                          ...d,
                          about: { ...d.about, contactEmail: e.target.value },
                        }));
                      }}
                      placeholder="Verified Contact Email"
                    />
                    {can('cms', 'edit') && (
                      <Button size="sm" onClick={() => handleSaveCms('about')}>
                        {can('cms', 'publish') ? 'Publish About Section' : 'Save About Draft'}
                      </Button>
                    )}
                  </GlassCard>

                  {/* Colors, Fonts, Appearance & Platform Settings */}
                  <GlassCard variant="dashboard" className="p-6 space-y-4">
                    <h2 className="text-lg font-semibold">Colors, Fonts, Appearance & Website Settings</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <FieldSelect
                        value={cmsDraft.appearance.defaultTheme}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            appearance: { ...d.appearance, defaultTheme: e.target.value as ThemeMode },
                          }));
                        }}
                      >
                        <option value="dark">Default Dark Glass</option>
                        <option value="light">Default Light Glass</option>
                      </FieldSelect>
                      <FieldSelect
                        value={cmsDraft.appearance.accentColor}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            appearance: {
                              ...d.appearance,
                              accentColor: e.target.value as 'teal' | 'sky' | 'emerald' | 'amber',
                            },
                          }));
                        }}
                      >
                        <option value="teal">Ocean Teal Accent</option>
                        <option value="sky">Lagoon Sky Accent</option>
                        <option value="emerald">Island Emerald Accent</option>
                        <option value="amber">Coral Amber Accent</option>
                      </FieldSelect>
                      <FieldSelect
                        value={cmsDraft.appearance.fontStyle ?? 'jakarta'}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            appearance: {
                              ...d.appearance,
                              fontStyle: e.target.value as 'jakarta' | 'inter' | 'system',
                            },
                          }));
                        }}
                      >
                        <option value="jakarta">Plus Jakarta Sans</option>
                        <option value="inter">Inter Clean Sans</option>
                        <option value="system">SF / System Sans</option>
                      </FieldSelect>
                      <FieldSelect
                        value={cmsDraft.appearance.heroLayout}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            appearance: {
                              ...d.appearance,
                              heroLayout: e.target.value as 'split' | 'editorial',
                            },
                          }));
                        }}
                      >
                        <option value="split">Split Hero Layout</option>
                        <option value="editorial">Editorial Hero Layout</option>
                      </FieldSelect>
                      <FieldSelect
                        value={cmsDraft.appearance.glassDensity}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            appearance: {
                              ...d.appearance,
                              glassDensity: e.target.value as 'balanced' | 'minimal',
                            },
                          }));
                        }}
                      >
                        <option value="balanced">Balanced Glass Blur</option>
                        <option value="minimal">Minimal Frosted Blur</option>
                      </FieldSelect>
                      <FieldSelect
                        value={cmsDraft.settings.defaultLanguage}
                        onChange={(e) => {
                          setCmsDirty(true);
                          setCmsDraft((d) => ({
                            ...d,
                            settings: { ...d.settings, defaultLanguage: e.target.value as Language },
                          }));
                        }}
                      >
                        <option value="en">Default English</option>
                        <option value="dv">Default Dhivehi (Faruma RTL)</option>
                      </FieldSelect>
                    </div>

                    <div className="flex flex-wrap gap-4 text-sm">
                      <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cmsDraft.settings.allowBusinessRegistrations}
                          onChange={(e) => {
                            setCmsDirty(true);
                            setCmsDraft((d) => ({
                              ...d,
                              settings: {
                                ...d.settings,
                                allowBusinessRegistrations: e.target.checked,
                              },
                            }));
                          }}
                        />
                        Allow Business Registrations
                      </label>
                      <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cmsDraft.settings.allowGallerySubmissions}
                          onChange={(e) => {
                            setCmsDirty(true);
                            setCmsDraft((d) => ({
                              ...d,
                              settings: {
                                ...d.settings,
                                allowGallerySubmissions: e.target.checked,
                              },
                            }));
                          }}
                        />
                        Allow Gallery Submissions
                      </label>
                      <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cmsDraft.settings.allowReviews}
                          onChange={(e) => {
                            setCmsDirty(true);
                            setCmsDraft((d) => ({
                              ...d,
                              settings: { ...d.settings, allowReviews: e.target.checked },
                            }));
                          }}
                        />
                        Allow Reviews
                      </label>
                    </div>

                    {can('cms', 'edit') && (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => handleSaveCms('appearance')}>
                          {can('cms', 'publish') ? 'Publish Appearance' : 'Save Appearance Draft'}
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => handleSaveCms('settings')}>
                          {can('cms', 'publish') ? 'Publish Website Settings' : 'Save Settings Draft'}
                        </Button>
                      </div>
                    )}
                  </GlassCard>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Full CRUD Modal Editors */}
      {editingBusiness && (
        <BusinessEditorModal
          business={editingBusiness}
          categories={categories}
          canApprove={can('businesses', 'approve')}
          canManageFeatured={can('businesses', 'manage')}
          onClose={() => setEditingBusiness(null)}
          onSave={async (updates) => {
            await adminUpdateBusiness(editingBusiness.id, updates);
            await logStaffOp('businesses', 'edit', `Updated business "${updates.nameEn ?? editingBusiness.nameEn}"`, editingBusiness.id);
            await loadAdminData();
            await onRefreshAll();
            notify(`Updated ${updates.nameEn ?? editingBusiness.nameEn}.`);
          }}
        />
      )}

      {editingNews && (
        <NewsEditorModal
          item={editingNews}
          canPublish={can('news', 'publish')}
          onClose={() => setEditingNews(null)}
          onSave={async (next) => {
            await saveNewsAdmin(next);
            await logStaffOp('news', 'edit', `Edited news "${next.titleEn}"`, next.id);
            await loadAdminData();
            await onRefreshAll();
            notify(`Saved changes to "${next.titleEn}".`);
          }}
        />
      )}

      {editingEvent && (
        <EventEditorModal
          item={editingEvent}
          canPublish={can('events', 'publish')}
          onClose={() => setEditingEvent(null)}
          onSave={async (next) => {
            await saveEventAdmin(next);
            await logStaffOp('events', 'edit', `Edited event "${next.titleEn}"`, next.id);
            await loadAdminData();
            await onRefreshAll();
            notify(`Saved changes to "${next.titleEn}".`);
          }}
        />
      )}

      {editingGallery && (
        <GalleryEditorModal
          item={editingGallery}
          canApprove={can('gallery', 'approve')}
          onClose={() => setEditingGallery(null)}
          onSave={async (next) => {
            await adminSaveGalleryItem(next);
            await logStaffOp('gallery', 'edit', `Edited gallery item "${next.titleEn}"`, next.id);
            await loadAdminData();
            await onRefreshAll();
            notify(`Updated gallery item "${next.titleEn}".`);
          }}
        />
      )}

      {editingReview && (
        <ReviewEditorModal
          item={editingReview}
          canApprove={can('reviews', 'approve')}
          onClose={() => setEditingReview(null)}
          onSave={async (next) => {
            await adminSaveReviewItem(next);
            await logStaffOp('reviews', 'edit', `Edited review for "${next.targetName}"`, next.id);
            await loadAdminData();
            await onRefreshAll();
            notify('Saved review changes.');
          }}
        />
      )}

      {editingPlace && (
        <PlaceEditorModal
          place={editingPlace}
          onClose={() => setEditingPlace(null)}
          onSave={async (next) => {
            await savePlaceAdmin(next);
            await logStaffOp('places', 'edit', `Edited landmark "${next.nameEn}"`, next.id);
            await onRefreshAll();
            notify(`Updated landmark "${next.nameEn}".`);
          }}
        />
      )}

      {editingAd && (
        <AdEditorModal
          ad={editingAd}
          canPublish={can('ads', 'publish')}
          onClose={() => setEditingAd(null)}
          onSave={async (next) => {
            await saveAdAdmin(next);
            await logStaffOp('ads', 'edit', `Edited advertisement "${next.titleEn}"`, next.id);
            await loadAdminData();
            await onRefreshAll();
            notify(`Updated advertisement "${next.titleEn}".`);
          }}
        />
      )}
    </div>
  );
}
