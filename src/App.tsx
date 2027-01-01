import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Camera,
  Compass,
  Globe,
  Home,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  User,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionValueEvent,
  useScroll,
} from 'motion/react';
import { AboutView } from './components/AboutView';
import { BrandLogo } from './components/BrandLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GalleryReviewsView } from './components/GalleryReviewsView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HomeView } from './components/HomeView';
import { InstallAppBanner, IosInstallGuideModal } from './components/InstallAppCard';
import { LegalPolicyView } from './components/LegalPolicyView';
import { MarketplaceView } from './components/MarketplaceView';
import { MfaSecurityGate } from './components/MfaSecurityGate';
import { OfflineBanner } from './components/OfflineBanner';
import type { PartnersDraftPayload } from './components/PartnersAdminPanel';
import { PartnersCarousel } from './components/PartnersCarousel';
import { PrivacyConsentManager } from './components/PrivacyConsentManager';
import { ProfileView } from './components/ProfileView';
import { SplashScreen } from './components/SplashScreen';
import type {
  AdminTab,
  CmsDraftPayload,
} from './components/SuperadminPortalView';

const BusinessPortalView = lazyWithRetry(
  () =>
    import('./components/BusinessPortalView').then((m) => ({
      default: m.BusinessPortalView,
    })),
  'business-portal',
);

const SuperadminPortalView = lazyWithRetry(
  () =>
    import('./components/SuperadminPortalView').then((m) => ({
      default: m.SuperadminPortalView,
    })),
  'superadmin-portal',
);
import { Button } from './components/ui/GlassPrimitives';
import { ToastProvider, useToast } from './components/ui/ToastProvider';
import {
  PublicHeaderBrandScale,
  PublicHeaderScrollProgress,
} from './components/public/PublicMotion';
import { NightToDayBackdrop } from './components/public/NightToDayBackdrop';
import {
  PUBLIC_MOTION_EASE,
  PUBLIC_PAGE_TRANSITION_S,
} from './utils/publicMotion';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PAGE_CONFIGURATIONS,
  DEFAULT_SITE_CONFIG,
  DEFAULT_TEAM_MEMBERS,
  VERIFIED_GOIDHOO_PLACES,
} from './data/goidhooAuthentic';
import { UI_COPY } from './i18n/translations';
import {
  auth,
  createAccountWithEmailPassword,
  firebaseConfig,
  logOut,
  refreshCurrentUser,
  sendPasswordResetEmailToUser,
  sendVerificationEmailToUser,
  signInWithCustomTokenAuth,
  signInWithEmailPassword,
  signInWithGoogle,
  testConnection,
} from './lib/firebase';
import { authenticateWithPasskeyApi } from './lib/passkeyClient';
import {
  checkAdminGrant,
  fetchActiveAds,
  fetchActivePartners,
  fetchAllBusinessesAdmin,
  fetchApprovedBusinesses,
  fetchApprovedGallery,
  fetchApprovedReviews,
  fetchCategories,
  fetchCmsDraftAdmin,
  fetchOwnBusinesses,
  fetchOwnGallery,
  fetchOwnReviews,
  fetchOwnStaffMembership,
  fetchPageConfigurationDraftsAdmin,
  fetchPlaces,
  fetchPublishedEvents,
  fetchPublishedNews,
  fetchPublishedPageConfigurations,
  fetchPublishedTeamMembers,
  fetchSavedBusinesses,
  fetchSiteConfig,
  syncUserProfileOnLogin,
  toggleSavedBusiness,
} from './services/firestoreService';
import type {
  AdvertisementItem,
  BusinessListing,
  CategoryItem,
  CommunityEvent,
  GallerySubmission,
  IslandPlace,
  Language,
  MainSection,
  NewsArticle,
  PageId,
  PageSectionConfig,
  PortalView,
  ReviewSubmission,
  SavedBusiness,
  SiteConfigPayload,
  SitePartner,
  StaffMembership,
  TeamMember,
  ThemeMode,
  UserProfile,
} from './types/vsg';
import { useAdminIdleTimeout } from './hooks/useAdminIdleTimeout';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  subscribeForegroundPush,
  type ForegroundPushEvent,
} from './services/pushNotificationsService';
import { mergePageConfigurationWithDefaults } from './utils/aboutAndPageBuilder';
import {
  getPortalRouteConfig,
  resolveAdminSubtabFromPath,
  resolveBusinessSubtabFromPath,
} from './utils/adminRoute';
import { handleApiError } from './utils/errorClassification';
import { lazyWithRetry } from './utils/lazyWithRetry';
import {
  mergeLegalPoliciesStore,
  POLICY_ROUTE_PATHS,
  resolvePolicySlugFromLocation,
  type PolicySlug,
} from './utils/legalPolicies';
import { resolveNotificationSectionFromUrl } from './utils/notifications';
import { readPrivacyConsent, type PrivacyConsentState } from './utils/privacyConsent';
import { registerUnifiedServiceWorker } from './utils/pwa';
import { isActiveStaffMember } from './utils/staffPermissions';
import {
  getPathForPublicSection,
  PRODUCTION_ORIGIN,
  resolvePublicSectionFromLocation,
  resolveSeoMetadataForLocation,
} from './seo/publicRoutes';
import {
  classifyBackendAuthResponse,
  formatFirebaseAuthErrorMessage,
  getDirectionForLanguage,
  isPrimaryOwnerEmail,
  isSuperadminUser,
  mergeUniqueBusinesses,
  pickLocalizedText,
  readJwtAudienceClaim,
  resolvePortalFromLocation,
  resolvePostLoginPortal,
  sanitizeMailtoHref,
} from './utils/vsgLogic';

function AppShell() {
  const portalRoutes = useMemo(() => getPortalRouteConfig(), []);
  const [section, setSection] = useState<MainSection>(() =>
    resolvePublicSectionFromLocation(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    ),
  );
  const [activePolicySlug, setActivePolicySlug] = useState<PolicySlug | null>(() =>
    resolvePolicySlugFromLocation(window.location.pathname, window.location.hash),
  );
  const [privacyConsent, setPrivacyConsent] = useState<PrivacyConsentState | null>(() =>
    readPrivacyConsent(),
  );
  const [cookiePrefsOpen, setCookiePrefsOpen] = useState(false);
  const [portal, setPortal] = useState<PortalView>(() =>
    resolvePortalFromLocation(
      window.location.pathname,
      window.location.hash,
      window.location.search,
    ),
  );
  const [lang, setLang] = useState<Language>('en');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [langTouched, setLangTouched] = useState(false);
  const [themeTouched, setThemeTouched] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolledHeader, setScrolledHeader] = useState(false);

  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, 'change', (latest) => {
    const nextScrolled = latest > 24;
    setScrolledHeader((prev) => (prev === nextScrolled ? prev : nextScrolled));
  });

  // Auth & server-verified Superadmin state (held strictly in memory)
  const [authReady, setAuthReady] = useState(false);
  const [publicReady, setPublicReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [foregroundPush, setForegroundPush] = useState<ForegroundPushEvent | null>(null);
  const isOnline = useOnlineStatus();
  const pwaInstall = usePWAInstall();
  const toast = useToast();
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [staffMembership, setStaffMembership] = useState<StaffMembership | null>(null);
  const [staffUsingPublicView, setStaffUsingPublicView] = useState(false);
  const [hasAdminGrant, setHasAdminGrant] = useState(false);
  const [serverVerifiedSuperadmin, setServerVerifiedSuperadmin] = useState(false);
  const [, setServerMfaRequired] = useState(false);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [hasEnrolledMfa, setHasEnrolledMfa] = useState(false);
  const [mfaLockedUntil, setMfaLockedUntil] = useState<number | null>(null);
  const [remainingRecoveryCodes, setRemainingRecoveryCodes] = useState<number | undefined>(undefined);
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);
  const adminSessionTokenRef = useRef<string | null>(null);
  const [adminPreviewMode, setAdminPreviewMode] = useState(false);
  const [businessPreviewMode, setBusinessPreviewMode] = useState(false);
  const [businessPreviewReturnPortal, setBusinessPreviewReturnPortal] = useState<
    'superadmin' | 'staff'
  >('superadmin');
  const directBusinessEntryRef = useRef(
    resolvePortalFromLocation(
      window.location.pathname,
      window.location.hash,
      window.location.search,
    ) === 'business',
  );
  const [adminTab, setAdminTab] = useState<AdminTab>(
    () => resolveAdminSubtabFromPath(window.location.pathname, portalRoutes) ?? 'overview',
  );
  const [businessInitialTab, setBusinessInitialTab] = useState(
    () => resolveBusinessSubtabFromPath(window.location.pathname) ?? 'overview',
  );
  const [draftCmsState, setDraftCmsState] = useState<CmsDraftPayload | null>(null);
  const [draftPartnersState, setDraftPartnersState] = useState<PartnersDraftPayload | null>(null);
  const [pageConfigDrafts, setPageConfigDrafts] = useState<
    Partial<Record<PageId, PageSectionConfig[]>>
  >({});

  // Public & User Firestore state
  const [siteConfig, setSiteConfig] = useState<SiteConfigPayload>(DEFAULT_SITE_CONFIG);
  const [categories, setCategories] = useState<CategoryItem[]>(DEFAULT_CATEGORIES);
  const [places, setPlaces] = useState<IslandPlace[]>(VERIFIED_GOIDHOO_PLACES);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(DEFAULT_TEAM_MEMBERS);
  const [pageConfigs, setPageConfigs] = useState<Record<PageId, PageSectionConfig[]>>(
    DEFAULT_PAGE_CONFIGURATIONS,
  );
  const [businesses, setBusinesses] = useState<BusinessListing[]>([]);
  const [adminInspectBusinesses, setAdminInspectBusinesses] = useState<BusinessListing[]>([]);
  const [ownBusinesses, setOwnBusinesses] = useState<BusinessListing[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [gallery, setGallery] = useState<GallerySubmission[]>([]);
  const [ownGallery, setOwnGallery] = useState<GallerySubmission[]>([]);
  const [reviews, setReviews] = useState<ReviewSubmission[]>([]);
  const [ownReviews, setOwnReviews] = useState<ReviewSubmission[]>([]);
  const [ads, setAds] = useState<AdvertisementItem[]>([]);
  const [partners, setPartners] = useState<SitePartner[]>([]);
  const [savedBusinesses, setSavedBusinesses] = useState<SavedBusiness[]>([]);

  // Shared selection states
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeBusiness, setActiveBusiness] = useState<BusinessListing | null>(null);
  const [activePlace, setActivePlace] = useState<IslandPlace | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [signInBusy, setSignInBusy] = useState(false);
  const signInInFlightRef = useRef<Promise<boolean> | null>(null);
  const authSeqRef = useRef(0);
  const activeUidRef = useRef<string | null>(null);

  const clearSessionState = useCallback(() => {
    setServerVerifiedSuperadmin(false);
    setServerMfaRequired(false);
    setMfaVerified(false);
    setHasEnrolledMfa(false);
    setMfaLockedUntil(null);
    setRemainingRecoveryCodes(undefined);
    adminSessionTokenRef.current = null;
    setAdminSessionToken(null);
    setUserProfile(null);
    setStaffMembership(null);
    setStaffUsingPublicView(false);
    setHasAdminGrant(false);
    setAdminPreviewMode(false);
    setBusinessPreviewMode(false);
    setAdminTab('overview');
    setDraftCmsState(null);
    setDraftPartnersState(null);
    setPageConfigDrafts({});
    setSavedBusinesses([]);
    setAdminInspectBusinesses([]);
    setOwnBusinesses([]);
    setOwnGallery([]);
    setOwnReviews([]);
  }, []);

  const isSuperadmin = useMemo(
    () =>
      isSuperadminUser({
        serverVerifiedSuperadmin,
        profile: userProfile,
        hasAdminGrant,
      }),
    [serverVerifiedSuperadmin, userProfile, hasAdminGrant],
  );

  const isActiveStaff = useMemo(
    () => isActiveStaffMember(staffMembership, isSuperadmin),
    [staffMembership, isSuperadmin],
  );

  const isVisitorPreview = isSuperadmin && adminPreviewMode;
  const isBusinessPreview = businessPreviewMode && isActiveStaff && !isSuperadmin;

  // MFA rollout is paused by default. Allow an explicit build-time opt-in when ready.
  const portalMfaFlag = String(import.meta.env.VITE_REQUIRE_PORTAL_MFA ?? '').trim().toLowerCase();
  const isPortalMfaRequired = portalMfaFlag === 'true' || portalMfaFlag === '1';

  // Apply theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Apply language & RTL direction on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = getDirectionForLanguage(lang);
  }, [lang]);

  // URL navigation synchronization (/superadmin, /business, #superadmin)
  useEffect(() => {
    const syncFromLocation = () => {
      const nextPortal = resolvePortalFromLocation(
        window.location.pathname,
        window.location.hash,
        window.location.search,
      );
      if (nextPortal !== 'business') {
        setBusinessPreviewMode(false);
      }
      setActivePolicySlug(
        nextPortal === 'public'
          ? resolvePolicySlugFromLocation(window.location.pathname, window.location.hash)
          : null,
      );
      if (nextPortal === 'public') {
        setSection(
          resolvePublicSectionFromLocation(
            window.location.pathname,
            window.location.search,
            window.location.hash,
          ),
        );
      }
      if (nextPortal === 'superadmin' || nextPortal === 'staff') {
        const mappedAdminTab = resolveAdminSubtabFromPath(window.location.pathname, portalRoutes);
        if (mappedAdminTab) setAdminTab(mappedAdminTab);
      } else if (nextPortal === 'business') {
        const mappedBizTab = resolveBusinessSubtabFromPath(window.location.pathname);
        if (mappedBizTab) setBusinessInitialTab(mappedBizTab);
      }
      setPortal(nextPortal);
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  const returnToPublicSite = useCallback(() => {
    setAdminPreviewMode(false);
    setBusinessPreviewMode(false);
    setStaffUsingPublicView(true);
    setActivePolicySlug(null);
    setPortal('public');
    if (
      window.location.pathname !== '/' ||
      window.location.hash ||
      window.location.search
    ) {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  const handleOpenStaffWorkspace = useCallback(() => {
    setStaffUsingPublicView(false);
    setMobileNavOpen(false);
    setPortal('staff');
    if (window.location.pathname !== portalRoutes.staffPath || window.location.hash || window.location.search) {
      window.history.replaceState(null, '', portalRoutes.staffPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [portalRoutes.staffPath]);

  const handleEnterPreviewAsUser = useCallback(
    (override?: {
      cms?: CmsDraftPayload;
      partners?: PartnersDraftPayload;
      pageDrafts?: Partial<Record<PageId, PageSectionConfig[]>>;
      targetSection?: MainSection;
    }) => {
      if (override?.cms) {
        setDraftCmsState(override.cms);
        if (override.cms.config.appearance.defaultTheme) {
          setTheme(override.cms.config.appearance.defaultTheme);
        }
        if (override.cms.config.settings.defaultLanguage) {
          setLang(override.cms.config.settings.defaultLanguage);
        }
      }
      if (override?.partners) {
        setDraftPartnersState(override.partners);
      }
      if (override?.pageDrafts) {
        setPageConfigDrafts((prev) => ({ ...prev, ...override.pageDrafts }));
      }
      setAdminPreviewMode(true);
      setSection(override?.targetSection ?? 'home');
      setMobileNavOpen(false);
      setPortal('public');
      if (window.location.pathname !== '/' || window.location.hash || window.location.search) {
        window.history.replaceState(null, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const handleReturnToAdmin = useCallback(() => {
    setAdminPreviewMode(false);
    setBusinessPreviewMode(false);
    setMobileNavOpen(false);
    if (!themeTouched && siteConfig.appearance?.defaultTheme) {
      setTheme(siteConfig.appearance.defaultTheme);
    }
    if (!langTouched && siteConfig.settings?.defaultLanguage) {
      setLang(siteConfig.settings.defaultLanguage);
    }
    setPortal('superadmin');
    if (window.location.pathname !== portalRoutes.adminPath || window.location.hash || window.location.search) {
      window.history.replaceState(null, '', portalRoutes.adminPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [langTouched, portalRoutes.adminPath, siteConfig.appearance?.defaultTheme, siteConfig.settings?.defaultLanguage, themeTouched]);

  const handleEnterBusinessPortalPreview = useCallback((fromPortal: 'superadmin' | 'staff') => {
    directBusinessEntryRef.current = false;
    setBusinessPreviewReturnPortal(fromPortal);
    setBusinessPreviewMode(true);
    setAdminPreviewMode(false);
    setMobileNavOpen(false);
    setPortal('business');
    if (window.location.pathname !== '/business' || window.location.hash || window.location.search) {
      window.history.replaceState(null, '', '/business');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenBusinessPortal = useCallback(() => {
    directBusinessEntryRef.current = false;
    if (isSuperadmin) {
      handleEnterBusinessPortalPreview('superadmin');
      return;
    }
    if (isActiveStaff && staffUsingPublicView) {
      handleEnterBusinessPortalPreview('staff');
      return;
    }
    setMobileNavOpen(false);
    setPortal('business');
    if (window.location.pathname !== '/business' || window.location.hash || window.location.search) {
      window.history.replaceState(null, '', '/business');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [isSuperadmin, isActiveStaff, staffUsingPublicView, handleEnterBusinessPortalPreview]);

  const handleReturnFromBusinessPreview = useCallback(() => {
    const target = businessPreviewReturnPortal;
    setBusinessPreviewMode(false);
    setMobileNavOpen(false);
    setPortal(target);
    const targetPath = target === 'staff' ? portalRoutes.staffPath : portalRoutes.adminPath;
    if (window.location.pathname !== targetPath || window.location.hash || window.location.search) {
      window.history.replaceState(null, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [businessPreviewReturnPortal, portalRoutes.adminPath, portalRoutes.staffPath]);

  const navigateToSection = useCallback((next: MainSection) => {
    setActivePolicySlug(null);
    setSection(next);
    setMobileNavOpen(false);
    const targetPath = getPathForPublicSection(next);
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openPolicyPage = useCallback((slug: PolicySlug) => {
    setAdminPreviewMode(false);
    setBusinessPreviewMode(false);
    setPortal('public');
    setActivePolicySlug(slug);
    setMobileNavOpen(false);
    const targetPath = POLICY_ROUTE_PATHS[slug];
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const loadPublicData = useCallback(async () => {
    setInitError(null);
    const unlockTimer = window.setTimeout(() => {
      setPublicReady(true);
    }, 6000);
    try {
      const [cfg, cats, pls, tMembers, pConfigs, biz, nws, evs, gal, rev, activeAds, activePartners] =
        await Promise.all([
          fetchSiteConfig(),
          fetchCategories(),
          fetchPlaces(),
          fetchPublishedTeamMembers().catch(() => DEFAULT_TEAM_MEMBERS),
          fetchPublishedPageConfigurations().catch(() => DEFAULT_PAGE_CONFIGURATIONS),
          fetchApprovedBusinesses().catch(() => []),
          fetchPublishedNews().catch(() => []),
          fetchPublishedEvents().catch(() => []),
          fetchApprovedGallery().catch(() => []),
          fetchApprovedReviews().catch(() => []),
          fetchActiveAds().catch(() => []),
          fetchActivePartners().catch(() => []),
        ]);
      setSiteConfig(cfg);
      if (!themeTouched && cfg.appearance?.defaultTheme) {
        setTheme(cfg.appearance.defaultTheme);
      }
      if (!langTouched && cfg.settings?.defaultLanguage) {
        setLang(cfg.settings.defaultLanguage);
      }
      setCategories(cats);
      setPlaces(pls);
      setTeamMembers(tMembers);
      setPageConfigs(pConfigs);
      setBusinesses(biz);
      setNews(nws);
      setEvents(evs);
      setGallery(gal);
      setReviews(rev);
      setAds(activeAds);
      setPartners(activePartners);
      setPublicReady(true);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'app.loadPublicData',
        fallbackMessage: 'Unable to load VSG Connect data. Check your connection and try again.',
      });
      setInitError(userMessage);
      // Allow offline cached boot with bundled defaults on subsequent retry or offline mode
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setPublicReady(true);
        setInitError(null);
      }
    } finally {
      window.clearTimeout(unlockTimer);
    }
  }, [langTouched, themeTouched]);

  const loadUserScopedData = useCallback(async (user: FirebaseUser, expectedSeq?: number, sessionTokenOverride?: string | null) => {
    const seq = expectedSeq ?? ++authSeqRef.current;
    const targetUid = user.uid;
    const isStale = () => seq !== authSeqRef.current || auth.currentUser?.uid !== targetUid;

    let serverPrimaryOwner = false;
    let serverRoleSuperadmin = false;
    let sessionTok: string | null = null;
    let detectedMfaRequired = false;
    let detectedMfaVerified = false;
    let detectedMfaEnrolled = false;
    let detectedLockedUntil: number | null = null;
    let detectedRemainingCodes: number | undefined = undefined;

    const candidateSessionToken =
      sessionTokenOverride !== undefined ? sessionTokenOverride : adminSessionTokenRef.current;

    try {
      const idToken = await user.getIdToken();
      if (isStale()) return;

      const tokenAud = readJwtAudienceClaim(idToken);
      if (tokenAud && firebaseConfig.projectId && tokenAud !== firebaseConfig.projectId) {
        clearSessionState();
        setAuthNotice('Your previous sign-in session belonged to a different Firebase project. Please sign in again.');
        await logOut().catch(() => undefined);
        return;
      }

      const buildHeaders = (bearer: string): Record<string, string> => {
        const h: Record<string, string> = {
          Authorization: `Bearer ${bearer}`,
        };
        if (candidateSessionToken) {
          h['X-Admin-Session'] = candidateSessionToken;
        }
        return h;
      };

      let resp = await fetch('/api/auth/verify-session', {
        method: 'POST',
        headers: buildHeaders(idToken),
      });
      if (isStale()) return;

      if (resp.status === 401) {
        const refreshedToken = await user.getIdToken(true).catch(() => null);
        if (isStale()) return;
        if (refreshedToken) {
          const refreshedAud = readJwtAudienceClaim(refreshedToken);
          if (refreshedAud && firebaseConfig.projectId && refreshedAud !== firebaseConfig.projectId) {
            clearSessionState();
            setAuthNotice('Your previous sign-in session belonged to a different Firebase project. Please sign in again.');
            await logOut().catch(() => undefined);
            return;
          }
          resp = await fetch('/api/auth/verify-session', {
            method: 'POST',
            headers: buildHeaders(refreshedToken),
          });
          if (isStale()) return;
        }
      }

      const probe = classifyBackendAuthResponse({
        status: resp.status,
        contentType: resp.headers.get('content-type'),
      });
      if (probe === 'json_ok') {
        const data = (await resp.json()) as {
          isPrimaryOwner?: boolean;
          verifiedRole?: string;
          adminSessionToken?: string | null;
          mfaRequired?: boolean;
          mfaEnrolled?: boolean;
          mfaVerified?: boolean;
          lockedUntil?: number | null;
          remainingRecoveryCodes?: number;
        };
        serverPrimaryOwner = Boolean(data.isPrimaryOwner);
        serverRoleSuperadmin = data.verifiedRole === 'superadmin';
        sessionTok = data.adminSessionToken ?? null;
        if (typeof data.mfaRequired === 'boolean') detectedMfaRequired = data.mfaRequired;
        if (typeof data.mfaEnrolled === 'boolean') detectedMfaEnrolled = data.mfaEnrolled;
        if (typeof data.mfaVerified === 'boolean') detectedMfaVerified = data.mfaVerified;
        if (typeof data.lockedUntil === 'number' || data.lockedUntil === null) {
          detectedLockedUntil = data.lockedUntil;
        }
        if (typeof data.remainingRecoveryCodes === 'number') {
          detectedRemainingCodes = data.remainingRecoveryCodes;
        }
      } else if (probe === 'api_absent') {
        // Strictly fail closed when backend API is unavailable; never elevate client-side.
        serverPrimaryOwner = false;
        serverRoleSuperadmin = false;
        sessionTok = null;
        detectedMfaRequired = true;
        detectedMfaVerified = false;
        setAuthNotice('Authentication server is currently unavailable. Protected portals remain locked for your security.');
      } else {
        const errBody = (await resp.json().catch(() => null)) as {
          code?: string;
          mfaRequired?: boolean;
          mfaEnrolled?: boolean;
          lockedUntil?: number | null;
          remainingRecoveryCodes?: number;
          error?: string;
        } | null;
        if (errBody?.code === 'TOKEN_PROJECT_MISMATCH') {
          clearSessionState();
          setAuthNotice('Your previous sign-in session belonged to a different Firebase project. Please sign in again.');
          await logOut().catch(() => undefined);
          return;
        }
        if (typeof errBody?.mfaEnrolled === 'boolean') detectedMfaEnrolled = errBody.mfaEnrolled;
        if (typeof errBody?.lockedUntil === 'number' || errBody?.lockedUntil === null) {
          detectedLockedUntil = errBody.lockedUntil;
        }
        if (typeof errBody?.remainingRecoveryCodes === 'number') {
          detectedRemainingCodes = errBody.remainingRecoveryCodes;
        }
        if (errBody?.code === 'MFA_REQUIRED' || errBody?.mfaRequired === true) {
          detectedMfaRequired = true;
          detectedMfaVerified = false;
          setAuthNotice(errBody.error || 'Google Authenticator verification is required before accessing protected portals.');
        }
        serverPrimaryOwner = false;
        serverRoleSuperadmin = false;
        sessionTok = null;
      }
    } catch {
      serverPrimaryOwner = false;
      serverRoleSuperadmin = false;
      sessionTok = null;
      detectedMfaVerified = false;
    }

    if (isStale()) return;

    const [profile, adminGrant, staffMem, saved, myBiz, myGal, myRev] = await Promise.all([
      syncUserProfileOnLogin({
        uid: user.uid,
        email: user.email ?? '',
        displayName: user.displayName ?? 'Member',
        photoURL: user.photoURL ?? '',
        serverVerifiedPrimaryOwner: serverPrimaryOwner,
      }).catch(() => null),
      checkAdminGrant(user.uid),
      fetchOwnStaffMembership(user.uid).catch(() => null),
      fetchSavedBusinesses(user.uid).catch(() => []),
      fetchOwnBusinesses(user.uid).catch(() => []),
      fetchOwnGallery(user.uid).catch(() => []),
      fetchOwnReviews(user.uid).catch(() => []),
    ]);

    if (isStale()) return;

    setServerVerifiedSuperadmin(serverRoleSuperadmin);
    setServerMfaRequired(detectedMfaRequired);
    setMfaVerified(detectedMfaVerified);
    setHasEnrolledMfa(detectedMfaEnrolled);
    setMfaLockedUntil(detectedLockedUntil);
    setRemainingRecoveryCodes(detectedRemainingCodes);
    adminSessionTokenRef.current = sessionTok;
    setAdminSessionToken(sessionTok);
    setUserProfile(profile);
    setHasAdminGrant(adminGrant);
    setStaffMembership(staffMem);
    setSavedBusinesses(saved);
    setOwnBusinesses(myBiz);
    setOwnGallery(myGal);
    setOwnReviews(myRev);

    const resolvedSuperadmin = isSuperadminUser({
      serverVerifiedSuperadmin: serverRoleSuperadmin,
      profile,
      hasAdminGrant: adminGrant,
    });
    if (resolvedSuperadmin) {
      const [savedDraft, savedPageDrafts, allBiz] = await Promise.all([
        fetchCmsDraftAdmin().catch(() => null),
        fetchPageConfigurationDraftsAdmin().catch(() => ({})),
        fetchAllBusinessesAdmin().catch(() => null),
      ]);
      if (isStale()) return;
      if (savedDraft) {
        setDraftCmsState((prev) =>
          prev?.dirty ? prev : { config: savedDraft, dirty: false, hasSavedDraft: true },
        );
      }
      if (Object.keys(savedPageDrafts).length > 0) {
        setPageConfigDrafts((prev) =>
          Object.keys(prev).length > 0 ? prev : savedPageDrafts,
        );
      }
      if (allBiz) {
        setAdminInspectBusinesses(allBiz);
      }
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  // Register the single unified service worker (/sw.js) and handle notification deep-links
  useEffect(() => {
    void registerUnifiedServiceWorker();

    // Handle initial deep-link query param (?section=marketplace) on cold start from notification tap
    const initialRoute = resolveNotificationSectionFromUrl(
      `${window.location.pathname}${window.location.search}${window.location.hash}`,
    );
    if (initialRoute.portal === 'public' && initialRoute.section) {
      setSection(initialRoute.section);
    }

    let unsubscribePush: (() => void) | null = null;
    void subscribeForegroundPush(
      (evt) => {
        setForegroundPush(evt);
      },
      (url) => {
        const target = resolveNotificationSectionFromUrl(url);
        if (target.portal === 'business') {
          setPortal('business');
          if (window.location.pathname !== '/business') {
            window.history.replaceState(null, '', '/business');
          }
          directBusinessEntryRef.current = true;
        } else if (target.portal === 'superadmin') {
          setPortal('superadmin');
        } else if (target.portal === 'staff') {
          setPortal('staff');
        } else {
          setPortal('public');
          if (target.section) setSection(target.section);
        }
      },
    ).then((unsub) => {
      unsubscribePush = unsub;
    });

    return () => {
      unsubscribePush?.();
    };
  }, []);

  useEffect(() => {
    if (!foregroundPush) return;
    const timer = window.setTimeout(() => setForegroundPush(null), 6500);
    return () => window.clearTimeout(timer);
  }, [foregroundPush]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      const seq = ++authSeqRef.current;
      const previousUid = activeUidRef.current;
      const nextUid = user?.uid ?? null;
      activeUidRef.current = nextUid;

      if (previousUid !== nextUid) {
        clearSessionState();
      }

      setFbUser(user);
      if (user) {
        setAuthLoading(true);
        void testConnection();
        try {
          await loadUserScopedData(user, seq);
        } catch (err) {
          if (active && seq === authSeqRef.current) {
            const { userMessage } = handleApiError(err, {
              context: 'auth.loadUserScopedData',
            });
            setAuthNotice(userMessage);
          }
        } finally {
          if (active && seq === authSeqRef.current) {
            setAuthLoading(false);
            setAuthReady(true);
          }
        }
      } else {
        clearSessionState();
        setAuthLoading(false);
        setAuthReady(true);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadUserScopedData, clearSessionState]);

  // Automatically direct verified Superadmin accounts straight to /admin and active staff to /staff,
  // unless they explicitly navigated to /business for inspection mode.
  useEffect(() => {
    if (!authReady || authLoading) return;
    if (isSuperadmin && portal === 'business' && directBusinessEntryRef.current) {
      directBusinessEntryRef.current = false;
      setBusinessPreviewReturnPortal('superadmin');
      setBusinessPreviewMode(true);
      return;
    }
    const { nextPortal, shouldRedirectToAdmin, shouldRedirectToStaff } = resolvePostLoginPortal({
      currentPortal: portal,
      isSuperadmin,
      isPreviewAsUser: adminPreviewMode || businessPreviewMode,
      isActiveStaff,
      staffUsingPublicView: staffUsingPublicView || businessPreviewMode,
    });
    if (shouldRedirectToAdmin) {
      setPortal(nextPortal);
      if (window.location.pathname !== portalRoutes.adminPath) {
        window.history.replaceState(null, '', portalRoutes.adminPath);
      }
    } else if (shouldRedirectToStaff) {
      setPortal(nextPortal);
      if (window.location.pathname !== portalRoutes.staffPath) {
        window.history.replaceState(null, '', portalRoutes.staffPath);
      }
    }
  }, [
    authReady,
    authLoading,
    isSuperadmin,
    adminPreviewMode,
    businessPreviewMode,
    isActiveStaff,
    staffUsingPublicView,
    portal,
    portalRoutes.adminPath,
    portalRoutes.staffPath,
  ]);

  const handleSignIn = useCallback(async (): Promise<boolean> => {
    if (signInInFlightRef.current) {
      return signInInFlightRef.current;
    }

    const attempt = (async (): Promise<boolean> => {
      setSignInBusy(true);
      setAuthNotice(null);
      try {
        await signInWithGoogle();
        toast.success(lang === 'dv' ? 'ސައިން އިން ކުރެވިއްޖެ.' : 'Signed in successfully.');
        return true;
      } catch (err) {
        const msg = formatFirebaseAuthErrorMessage(err, window.location.hostname);
        setAuthNotice(msg);
        toast.error(msg);
        return false;
      } finally {
        setSignInBusy(false);
        signInInFlightRef.current = null;
      }
    })();

    signInInFlightRef.current = attempt;
    return attempt;
  }, [lang, toast]);

  const handlePasskeySignIn = useCallback(
    async (email?: string): Promise<boolean> => {
      setSignInBusy(true);
      setAuthNotice(null);
      try {
        const result = await authenticateWithPasskeyApi(email);
        if (!result.customToken) {
          const msg =
            'Passkey verified, but full sign-in requires Firebase Admin service account credentials on this server. Please use Continue with Google locally.';
          setAuthNotice(msg);
          toast.error(msg);
          return false;
        }
        adminSessionTokenRef.current = result.adminSessionToken;
        setAdminSessionToken(result.adminSessionToken);
        await signInWithCustomTokenAuth(result.customToken);
        toast.success(lang === 'dv' ? 'ޕާސްކީއިން ސައިން އިން ކުރެވިއްޖެ.' : 'Signed in with passkey.');
        return true;
      } catch (err) {
        const msg =
          err instanceof Error && err.message.trim()
            ? err.message
            : 'Passkey sign-in failed. Use Google Sign-In instead.';
        setAuthNotice(msg);
        toast.error(msg);
        return false;
      } finally {
        setSignInBusy(false);
      }
    },
    [lang, toast],
  );

  const handleEmailSignIn = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setSignInBusy(true);
      setAuthNotice(null);
      try {
        await signInWithEmailPassword(email, password);
        toast.success(lang === 'dv' ? 'ސައިން އިން ކުރެވިއްޖެ.' : 'Signed in successfully.');
        return true;
      } finally {
        setSignInBusy(false);
      }
    },
    [lang, toast],
  );

  const handleEmailSignUp = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setSignInBusy(true);
      setAuthNotice(null);
      try {
        const cred = await createAccountWithEmailPassword(email, password);
        await sendVerificationEmailToUser(cred.user).catch(() => undefined);
        toast.success('Account created! Please check your email to verify your account.');
        return true;
      } finally {
        setSignInBusy(false);
      }
    },
    [toast],
  );

  const handlePasswordReset = useCallback(async (email: string): Promise<boolean> => {
    await sendPasswordResetEmailToUser(email);
    return true;
  }, []);

  const handleResendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendVerificationEmailToUser(auth.currentUser);
  }, []);

  const handleSignOut = useCallback(async () => {
    setAdminPreviewMode(false);
    setBusinessPreviewMode(false);
    setStaffUsingPublicView(false);
    setDraftCmsState(null);
    setDraftPartnersState(null);
    setPageConfigDrafts({});
    try {
      const activeUser = auth.currentUser;
      const idToken = activeUser ? await activeUser.getIdToken().catch(() => null) : null;
      if (idToken || adminSessionToken) {
        const headers: Record<string, string> = {};
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
        if (adminSessionToken) headers['X-Admin-Session'] = adminSessionToken;
        await fetch('/api/auth/logout', { method: 'POST', headers }).catch(() => undefined);
      }
      await logOut();
      toast.info(lang === 'dv' ? 'ސައިން އައުޓް ކުރެވިއްޖެ.' : 'You have been signed out.');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'auth.signOut',
        fallbackMessage: 'Could not complete sign-out. Please refresh the page.',
      });
      setAuthNotice(userMessage);
      toast.error(userMessage);
    } finally {
      clearSessionState();
      returnToPublicSite();
    }
  }, [adminSessionToken, clearSessionState, lang, returnToPublicSite, toast]);

  // Keep document title, canonical URL, Open Graph tags, and robots policy synced with the active route
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const seo = resolveSeoMetadataForLocation({
      portal,
      section,
      activePolicySlug,
      origin: PRODUCTION_ORIGIN,
    });
    document.title = seo.title;

    const upsertMeta = (
      attr: 'name' | 'property',
      key: string,
      content: string,
    ) => {
      let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = content;
    };

    upsertMeta('name', 'robots', seo.robots);
    upsertMeta('name', 'description', seo.description);
    upsertMeta('property', 'og:type', seo.ogType);
    upsertMeta('property', 'og:title', seo.title);
    upsertMeta('property', 'og:description', seo.description);
    upsertMeta('property', 'og:url', seo.canonicalUrl);
    upsertMeta('name', 'twitter:title', seo.title);
    upsertMeta('name', 'twitter:description', seo.description);

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = seo.canonicalUrl;
  }, [activePolicySlug, portal, section]);

  // Mandatory idle session logout for all authenticated private workspaces (/admin, /staff, /business)
  const idleSession = useAdminIdleTimeout({
    enabled: Boolean(
      fbUser && (portal === 'superadmin' || portal === 'staff' || portal === 'business'),
    ),
    timeoutMs: 30 * 60 * 1000,
    warningBeforeMs: 2 * 60 * 1000,
    onTimeout: () => {
      setAuthNotice('Your session expired after 30 minutes of inactivity. Please sign in again.');
      void handleSignOut();
    },
  });

  const handleToggleSave = async (business: BusinessListing) => {
    if (!fbUser) {
      await handleSignIn();
      return;
    }
    try {
      const isSaved = savedBusinesses.some((s) => s.businessId === business.id);
      await toggleSavedBusiness(fbUser.uid, business, isSaved);
      const updated = await fetchSavedBusinesses(fbUser.uid).catch(() => []);
      setSavedBusinesses(updated);
      toast.success(
        isSaved
          ? lang === 'dv'
            ? 'ސޭވްކުރި ލިސްޓުން ނެގިއްޖެ.'
            : 'Removed from saved businesses.'
          : lang === 'dv'
            ? 'ޕްރޮފައިލްގައި ސޭވްކުރެވިއްޖެ.'
            : 'Saved to your profile.',
      );
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'marketplace.toggleSave',
        fallbackMessage: 'Could not update saved business right now. Please try again.',
      });
      setAuthNotice(userMessage);
      toast.error(userMessage);
    }
  };

  const fbUid = fbUser?.uid ?? null;
  const fbDisplayName = fbUser?.displayName ?? '';
  const fbEmail = fbUser?.email ?? '';
  const fbEmailVerified = fbUser?.emailVerified ?? false;
  const profileDisplayName = userProfile?.displayName ?? '';

  const currentUserSummary = useMemo(
    () =>
      fbUid
        ? {
            uid: fbUid,
            displayName: profileDisplayName || fbDisplayName || 'Member',
            email: fbEmail,
            emailVerified: fbEmailVerified,
          }
        : null,
    [fbUid, profileDisplayName, fbDisplayName, fbEmail, fbEmailVerified],
  );

  const getCurrentIdToken = useCallback(
    () => (auth.currentUser ? auth.currentUser.getIdToken() : Promise.resolve(null)),
    [],
  );

  const refreshActiveSession = useCallback(async (sessionTokenOverride?: string) => {
    const activeUser = auth.currentUser;
    if (activeUser) {
      if (sessionTokenOverride) {
        adminSessionTokenRef.current = sessionTokenOverride;
        setAdminSessionToken(sessionTokenOverride);
      }
      const refreshed = await refreshCurrentUser(activeUser).catch(() => activeUser);
      setFbUser(refreshed);
      await loadUserScopedData(refreshed, undefined, sessionTokenOverride);
      return;
    }
    setFbUser(null);
  }, [loadUserScopedData]);

  const handleRefreshAll = useCallback(async () => {
    await loadPublicData();
    await refreshActiveSession();
  }, [loadPublicData, refreshActiveSession]);

  const savedIds = useMemo(
    () => new Set(savedBusinesses.map((s) => s.businessId)),
    [savedBusinesses],
  );

  // Merge approved public gallery + user's own pending submissions cleanly
  const combinedGallery = useMemo(() => {
    const map = new Map<string, GallerySubmission>();
    for (const item of gallery) map.set(item.id, item);
    for (const item of ownGallery) map.set(item.id, item);
    return Array.from(map.values());
  }, [gallery, ownGallery]);

  const combinedReviews = useMemo(() => {
    const map = new Map<string, ReviewSubmission>();
    for (const item of reviews) map.set(item.id, item);
    for (const item of ownReviews) map.set(item.id, item);
    return Array.from(map.values());
  }, [reviews, ownReviews]);

  const effectiveSiteConfig = useMemo<SiteConfigPayload>(() => {
    if (!isVisitorPreview) return siteConfig;
    const baseCms = draftCmsState?.config ?? siteConfig;
    const partnersDraft = draftPartnersState?.settings
      ? draftPartnersState.settings
      : siteConfig.partners.hasUnpublishedDraft && siteConfig.partners.draftSettings
        ? siteConfig.partners.draftSettings
        : null;
    return {
      ...baseCms,
      partners: partnersDraft
        ? {
            ...baseCms.partners,
            ...partnersDraft,
          }
        : baseCms.partners,
    };
  }, [isVisitorPreview, siteConfig, draftCmsState, draftPartnersState]);

  const effectivePartners = useMemo<SitePartner[]>(() => {
    if (!isVisitorPreview) return partners;
    if (draftPartnersState) return draftPartnersState.items;
    if (siteConfig.partners.hasUnpublishedDraft && siteConfig.partners.draftItems) {
      return siteConfig.partners.draftItems;
    }
    return partners;
  }, [isVisitorPreview, partners, draftPartnersState, siteConfig.partners]);

  const legalPoliciesStore = useMemo(
    () => mergeLegalPoliciesStore(effectiveSiteConfig.settings.legalPolicies),
    [effectiveSiteConfig.settings.legalPolicies],
  );

  const effectivePageConfigs = useMemo<Record<PageId, PageSectionConfig[]>>(() => {
    if (!isVisitorPreview) return pageConfigs;
    return {
      home: pageConfigDrafts.home
        ? mergePageConfigurationWithDefaults('home', pageConfigDrafts.home)
        : pageConfigs.home,
      about: pageConfigDrafts.about
        ? mergePageConfigurationWithDefaults('about', pageConfigDrafts.about)
        : pageConfigs.about,
      gallery: pageConfigDrafts.gallery
        ? mergePageConfigurationWithDefaults('gallery', pageConfigDrafts.gallery)
        : pageConfigs.gallery,
      marketplace: pageConfigDrafts.marketplace
        ? mergePageConfigurationWithDefaults('marketplace', pageConfigDrafts.marketplace)
        : pageConfigs.marketplace,
    };
  }, [isVisitorPreview, pageConfigs, pageConfigDrafts]);

  const publicUserSummary = isVisitorPreview ? null : currentUserSummary;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = effectiveSiteConfig.appearance.accentColor || 'teal';
    root.dataset.font = effectiveSiteConfig.appearance.fontStyle || 'jakarta';
    root.dataset.glass = effectiveSiteConfig.appearance.glassDensity || 'balanced';
  }, [
    effectiveSiteConfig.appearance.accentColor,
    effectiveSiteConfig.appearance.fontStyle,
    effectiveSiteConfig.appearance.glassDensity,
  ]);

  const copy = UI_COPY[lang];
  const navCfg = effectiveSiteConfig.navigation;

  const portalFallback = (
    <div className="relative isolate min-h-[100svh] w-full flex items-center justify-center bg-[#f2f6f5] dark:bg-[#050d16] text-slate-700 dark:text-slate-200 p-6">
      <div aria-hidden="true" className="vsg-aurora-bg" />
      <div className="relative z-10 glass-panel-strong rounded-2xl px-6 py-4 text-sm font-medium flex items-center gap-3">
        <span className="w-4 h-4 rounded-full border-2 border-teal-500 border-t-transparent animate-spin" />
        <span>Loading workspace...</span>
      </div>
    </div>
  );

  // Ensure Superadmin always has the full cross-status business list loaded when opening /business
  useEffect(() => {
    if (portal !== 'business' || !isSuperadmin || !fbUser) return;
    let active = true;
    fetchAllBusinessesAdmin()
      .then((allBiz) => {
        if (active && allBiz) {
          setAdminInspectBusinesses(allBiz);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [portal, isSuperadmin, fbUser]);

  // Separate Business Portal (/business and /business/*)
  if (portal === 'business') {
    if (!authReady || (fbUser && authLoading)) {
      return portalFallback;
    }
    if (
      currentUserSummary &&
      currentUserSummary.emailVerified === true &&
      isPortalMfaRequired &&
      !mfaVerified
    ) {
      return (
        <MfaSecurityGate
          portalLabel="Business Portal"
          userEmail={currentUserSummary.email}
          hasEnrolledMfa={hasEnrolledMfa}
          lockedUntil={mfaLockedUntil}
          remainingRecoveryCodes={remainingRecoveryCodes}
          onVerified={refreshActiveSession}
          onSignOut={handleSignOut}
          onBackToSite={returnToPublicSite}
        />
      );
    }
    const inspectableBusinesses = isSuperadmin
      ? mergeUniqueBusinesses(adminInspectBusinesses, businesses)
      : businesses;
    return (
      <ErrorBoundary fallbackTitle="Business Portal interrupted">
        <Suspense fallback={portalFallback}>
          {idleSession.showWarning && (
            <div
              role="alert"
              className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 z-[80] max-w-sm rounded-2xl border border-amber-500/40 bg-[#0b1623] px-4 py-3 text-slate-100 shadow-2xl flex items-center justify-between gap-3"
            >
              <p className="text-xs leading-relaxed">
                Session expires in <span className="font-semibold text-amber-300">{idleSession.remainingSeconds}s</span> due to inactivity.
              </p>
              <button
                type="button"
                onClick={idleSession.extendSession}
                className="shrink-0 rounded-lg bg-teal-500 hover:bg-teal-400 text-[#050d16] text-xs font-semibold px-3 py-1.5 cursor-pointer"
              >
                Stay Signed In
              </button>
            </div>
          )}
          <BusinessPortalView
            lang={lang}
            currentUser={currentUserSummary}
            categories={categories}
            ownBusinesses={ownBusinesses}
            reviews={combinedReviews}
            allowRegistrations={siteConfig.settings.allowBusinessRegistrations}
            partners={effectivePartners}
            partnersConfig={effectiveSiteConfig.partners}
            initialTab={businessInitialTab}
            isSuperadmin={isSuperadmin}
            isPreviewMode={isBusinessPreview}
            previewBusinesses={inspectableBusinesses}
            previewReturnLabel={
              businessPreviewReturnPortal === 'staff' && !isSuperadmin
                ? 'Return to Staff'
                : 'Return to Admin'
            }
            onReturnFromPreview={handleReturnFromBusinessPreview}
            onSignIn={handleSignIn}
            onEmailSignIn={handleEmailSignIn}
            onEmailSignUp={handleEmailSignUp}
            onPasswordReset={handlePasswordReset}
            onResendVerification={handleResendVerification}
            onRefreshSession={refreshActiveSession}
            onSignOut={handleSignOut}
            authError={authNotice}
            signInBusy={signInBusy}
            onBackToSite={returnToPublicSite}
            onRefreshBusinesses={async () => {
              await loadPublicData();
              if (fbUser) await loadUserScopedData(fbUser);
              if (isSuperadmin) {
                const allBiz = await fetchAllBusinessesAdmin().catch(() => null);
                if (allBiz) setAdminInspectBusinesses(allBiz);
              }
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  // Separate Superadmin Dashboard or Staff Workspace (/admin/*, /superadmin/*, or /staff/*)
  if (portal === 'superadmin' || portal === 'staff') {
    if (!authReady || (fbUser && authLoading)) {
      return portalFallback;
    }
    if (
      currentUserSummary &&
      currentUserSummary.emailVerified === true &&
      (isSuperadmin || isActiveStaff) &&
      isPortalMfaRequired &&
      !mfaVerified
    ) {
      return (
        <MfaSecurityGate
          portalLabel={portal === 'staff' ? 'Staff Workspace' : 'Superadmin Console'}
          userEmail={currentUserSummary.email}
          hasEnrolledMfa={hasEnrolledMfa}
          lockedUntil={mfaLockedUntil}
          remainingRecoveryCodes={remainingRecoveryCodes}
          onVerified={refreshActiveSession}
          onSignOut={handleSignOut}
          onBackToSite={returnToPublicSite}
        />
      );
    }
    return (
      <ErrorBoundary
        fallbackTitle={portal === 'staff' ? 'Staff Workspace interrupted' : 'Superadmin Console interrupted'}
      >
        <Suspense fallback={portalFallback}>
          {idleSession.showWarning && (
            <div
              role="alert"
              className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 z-[80] max-w-sm rounded-2xl border border-amber-500/40 bg-[#0b1623] px-4 py-3 text-slate-100 shadow-2xl flex items-center justify-between gap-3"
            >
              <p className="text-xs leading-relaxed">
                Session expires in <span className="font-semibold text-amber-300">{idleSession.remainingSeconds}s</span> due to inactivity.
              </p>
              <button
                type="button"
                onClick={idleSession.extendSession}
                className="shrink-0 rounded-lg bg-teal-500 hover:bg-teal-400 text-[#050d16] text-xs font-semibold px-3 py-1.5 cursor-pointer"
              >
                Stay Signed In
              </button>
            </div>
          )}
          <SuperadminPortalView
            currentUser={currentUserSummary}
            isSuperadmin={isSuperadmin}
            staffMembership={staffMembership}
            portalMode={portal === 'staff' ? 'staff' : 'superadmin'}
            adminSessionToken={adminSessionToken}
            getIdToken={getCurrentIdToken}
            siteConfig={siteConfig}
            categories={categories}
            places={places}
            activeTab={adminTab}
            onTabChange={setAdminTab}
            cmsDraftState={draftCmsState}
            onCmsDraftChange={setDraftCmsState}
            partnersDraftState={draftPartnersState}
            onPartnersDraftChange={setDraftPartnersState}
            pageConfigs={pageConfigs}
            pageConfigDrafts={pageConfigDrafts}
            onPageConfigDraftsChange={setPageConfigDrafts}
            onPreviewAsUser={handleEnterPreviewAsUser}
            onPreviewBusinessPortal={() =>
              handleEnterBusinessPortalPreview(
                portal === 'staff' || !isSuperadmin ? 'staff' : 'superadmin',
              )
            }
            onSwitchToPublicSite={returnToPublicSite}
            onSignIn={handleSignIn}
            onPasskeySignIn={handlePasskeySignIn}
            onEmailSignIn={handleEmailSignIn}
            onEmailSignUp={handleEmailSignUp}
            onPasswordReset={handlePasswordReset}
            onResendVerification={handleResendVerification}
            onSignOut={handleSignOut}
            authError={authNotice}
            signInBusy={signInBusy}
            onBackToSite={returnToPublicSite}
            onRefreshAll={handleRefreshAll}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  const navLinks: { id: MainSection; label: string; icon: typeof Home }[] = [
    { id: 'home', label: pickLocalizedText(lang, navCfg.homeLabelEn, navCfg.homeLabelDv), icon: Home },
    {
      id: 'marketplace',
      label: pickLocalizedText(lang, navCfg.marketplaceLabelEn, navCfg.marketplaceLabelDv),
      icon: ShoppingBag,
    },
    {
      id: 'gallery',
      label: pickLocalizedText(lang, navCfg.galleryLabelEn, navCfg.galleryLabelDv),
      icon: Camera,
    },
    {
      id: 'about',
      label: pickLocalizedText(lang, navCfg.aboutLabelEn, navCfg.aboutLabelDv),
      icon: Compass,
    },
    {
      id: 'profile',
      label: pickLocalizedText(lang, navCfg.profileLabelEn, navCfg.profileLabelDv),
      icon: User,
    },
  ];

  const appInitReady = publicReady && authReady;

  return (
    <div className="relative isolate min-h-[100svh] w-full overflow-x-clip bg-[#f2f6f5] dark:bg-[#050d16] text-slate-900 dark:text-slate-100 flex flex-col">
      <NightToDayBackdrop />
      {!splashDone && (
        <SplashScreen
          ready={appInitReady}
          error={initError}
          progressLabel={!authReady ? 'Restoring session...' : 'Loading VSG Connect...'}
          onRetry={() => {
            setInitError(null);
            void loadPublicData();
          }}
          onDismissed={() => setSplashDone(true)}
        />
      )}
      <OfflineBanner isOnline={isOnline} lang={lang} />
      {foregroundPush && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 end-4 z-[60] max-w-sm w-[calc(100vw-2rem)] glass-panel-strong rounded-2xl p-3.5 border border-teal-500/35 shadow-2xl flex items-start gap-3"
        >
          <BrandLogo size="sm" />
          <button
            type="button"
            onClick={() => {
              const target = resolveNotificationSectionFromUrl(foregroundPush.url);
              setForegroundPush(null);
              if (target.portal === 'business') handleOpenBusinessPortal();
              else if (target.portal === 'superadmin') setPortal('superadmin');
              else if (target.portal === 'staff') setPortal('staff');
              else if (target.section) navigateToSection(target.section);
            }}
            className="flex-1 text-start min-w-0 cursor-pointer"
          >
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {foregroundPush.title}
            </p>
            {foregroundPush.body && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                {foregroundPush.body}
              </p>
            )}
          </button>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setForegroundPush(null)}
            className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* Floating 3-Zone Top Navigation */}
      <div
        className={`sticky z-40 max-w-7xl w-full mx-auto px-2.5 sm:px-6 pointer-events-none transition-[top] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          scrolledHeader ? 'top-2 sm:top-2.5' : 'top-2 sm:top-3.5'
        }`}
      >
        <header
          className={`pointer-events-auto w-full glass-nav rounded-2xl transition-[border-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            scrolledHeader
              ? 'shadow-[0_18px_40px_-16px_rgba(2,8,23,0.28)] dark:shadow-[0_22px_48px_-18px_rgba(0,0,0,0.82)] border-teal-500/25 dark:border-white/20'
              : ''
          }`}
        >
          <div className="relative px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
            {/* Zone 1: Official Visit Shaviyani Goidhoo Emblem + Brand Name */}
            <button
              type="button"
              onClick={() => navigateToSection('home')}
              className="inline-flex items-center gap-2 text-sm sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
            >
              <PublicHeaderBrandScale>
                <BrandLogo size="nav" />
                <span className="inline-flex items-baseline gap-2">
                  <span>{navCfg.brandName}</span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-teal-600 dark:text-teal-400 leading-none">
                    Beta
                  </span>
                </span>
              </PublicHeaderBrandScale>
            </button>

            {/* Zone 2: 5 Clean Single-Line Nav Links with Liquid Indicator */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-2 text-xs lg:text-sm font-medium"
            >
              {navLinks.map((item) => {
                const Icon = item.icon;
                const isActive = !activePolicySlug && section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToSection(item.id)}
                    className={`relative isolate px-4 py-2 rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer ${
                      isActive
                        ? 'text-teal-700 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/8'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="vsg-nav-pill"
                        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 rounded-xl bg-teal-500/14 dark:bg-white/14 border border-teal-500/28 dark:border-white/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] z-0"
                      />
                    )}
                    <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
            <div className="flex items-center gap-2 shrink-0">
              {authReady && (
                <Button
                  size="sm"
                  disabled={!publicUserSummary && signInBusy}
                  onClick={() =>
                    publicUserSummary ? handleOpenBusinessPortal() : handleSignIn()
                  }
                  className="hidden md:inline-flex"
                >
                  {publicUserSummary
                    ? copy.businessPortal
                    : signInBusy
                      ? lang === 'dv'
                        ? 'ސައިން އިން ވަނީ...'
                        : 'Signing In...'
                      : copy.signIn}
                </Button>
              )}
              <button
                type="button"
                aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen((prev) => !prev)}
                className="md:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
            <PublicHeaderScrollProgress />
          </div>

          {/* Floating Mobile Glass Sheet Drawer */}
          <AnimatePresence>
            {mobileNavOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="md:hidden border-t border-slate-900/10 dark:border-white/10 px-2.5 py-2.5 space-y-2 max-h-[calc(100svh-5rem)] overflow-y-auto"
              >
                <div className="grid grid-cols-2 gap-1.5">
                  {navLinks.map((item, idx) => {
                    const Icon = item.icon;
                    const isActive = !activePolicySlug && section === item.id;
                    const isLastOdd = navLinks.length % 2 === 1 && idx === navLinks.length - 1;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateToSection(item.id)}
                        className={`w-full min-h-[42px] text-start px-3 py-2 rounded-xl text-[13px] font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                          isLastOdd ? 'col-span-2' : ''
                        } ${
                          isActive
                            ? 'bg-gradient-to-b from-teal-500 to-teal-600 text-white shadow-sm'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/8'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 flex flex-wrap gap-2">
                  {!isVisitorPreview && isActiveStaff && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleOpenStaffWorkspace}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Staff Dashboard
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleOpenBusinessPortal}
                  >
                    {copy.businessPortal}
                  </Button>
                  {!publicUserSummary && (
                    <Button size="sm" disabled={signInBusy} onClick={handleSignIn}>
                      {signInBusy
                        ? lang === 'dv'
                          ? 'ސައިން އިން ވަނީ...'
                          : 'Signing In...'
                        : copy.signIn}
                    </Button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>
      </div>

      {/* Main Content Container */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 sm:pt-5">
        {/* Clean Liquid Glass Island Utility Toolbar (Search, EN/ދިވެހި, Theme, Business Portal) */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-3.5 sm:mb-6 pb-2.5 sm:pb-3.5 border-b border-slate-900/8 dark:border-white/10">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={copy.searchButton}
            className="glass-control liquid-specular px-2.5 sm:px-4 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[38px] rounded-xl text-xs sm:text-sm text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:border-teal-500/40 transition-all duration-200 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5 text-teal-500 shrink-0" />
            <span className="hidden sm:inline">{copy.searchButton}</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {/* Language Switcher (English / Dhivehi RTL) */}
            <button
              type="button"
              onClick={() => {
                setLangTouched(true);
                setLang((prev) => (prev === 'en' ? 'dv' : 'en'));
              }}
              aria-label="Switch language between English and Dhivehi"
              className="glass-control px-2 sm:px-3.5 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[38px] rounded-xl text-xs font-medium inline-flex items-center gap-1.5 hover:border-teal-500/40 transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-teal-500 shrink-0" />
              <span>{lang === 'en' ? 'ދިވެހި' : 'English'}</span>
            </button>

            {/* Dark / Light Theme Switcher */}
            <button
              type="button"
              onClick={() => {
                setThemeTouched(true);
                setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
              }}
              aria-label="Toggle dark and light theme"
              className="glass-control px-2 sm:px-3.5 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[38px] rounded-xl text-xs font-medium inline-flex items-center gap-1.5 hover:border-teal-500/40 transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="hidden sm:inline">{copy.lightMode}</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                  <span className="hidden sm:inline">{copy.darkMode}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenBusinessPortal}
              className={`glass-control px-2 sm:px-3.5 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[38px] rounded-xl text-xs font-medium inline-flex items-center gap-1.5 hover:border-teal-500/40 transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 ${
                publicUserSummary ? 'md:hidden' : ''
              }`}
            >
              <Store className="w-3.5 h-3.5 text-teal-500 shrink-0" />
              <span className="sm:hidden">{lang === 'dv' ? 'ޕޯޓަލް' : 'Portal'}</span>
              <span className="hidden sm:inline">{copy.businessPortal}</span>
            </button>

            {!isVisitorPreview && isActiveStaff && (
              <button
                type="button"
                onClick={handleOpenStaffWorkspace}
                className="glass-control border-teal-500/40 bg-teal-500/12 px-2 sm:px-3.5 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[38px] rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-300 inline-flex items-center gap-1.5 hover:border-teal-400 transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                <span className="sm:hidden">Staff</span>
                <span className="hidden sm:inline">Staff Dashboard</span>
              </button>
            )}
          </div>
        </div>

        <InstallAppBanner install={pwaInstall} lang={lang} />

        {authNotice && section !== 'profile' && (
          <div
            role="alert"
            className="mb-6 glass-surface rounded-xl px-4 py-3 text-xs border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
          >
            <span>{authNotice}</span>
            <button
              type="button"
              aria-label="Dismiss sign-in notice"
              onClick={() => setAuthNotice(null)}
              className="cursor-pointer shrink-0 hover:opacity-80"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={activePolicySlug ? `policy-${activePolicySlug}` : section}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: PUBLIC_PAGE_TRANSITION_S, ease: PUBLIC_MOTION_EASE }}
          >
            {activePolicySlug ? (
              <LegalPolicyView
                slug={activePolicySlug}
                store={legalPoliciesStore}
                lang={lang}
                contactEmail={effectiveSiteConfig.about.contactEmail}
                onSelectPolicy={openPolicyPage}
                onOpenCookieSettings={() => setCookiePrefsOpen(true)}
                onBackHome={() => navigateToSection('home')}
              />
            ) : (
              <>
                {section === 'home' && (
                  <HomeView
                    lang={lang}
                    siteConfig={effectiveSiteConfig}
                    news={news}
                    events={events}
                    places={places}
                    ads={ads}
                    partners={effectivePartners}
                    pageSections={effectivePageConfigs.home}
                    onNavigate={navigateToSection}
                  />
                )}

                {section === 'marketplace' && (
                  <MarketplaceView
                    lang={lang}
                    categories={categories}
                    businesses={businesses}
                    reviews={combinedReviews}
                    ads={ads}
                    selectedCategory={selectedCategory}
                    onSelectCategory={setSelectedCategory}
                    savedBusinessIds={savedIds}
                    currentUser={publicUserSummary}
                    pageSections={effectivePageConfigs.marketplace}
                    onNavigate={navigateToSection}
                    onRequireSignIn={handleSignIn}
                    onToggleSave={handleToggleSave}
                    onOpenBusinessPortal={handleOpenBusinessPortal}
                    activeBusiness={activeBusiness}
                    onSelectBusiness={setActiveBusiness}
                  />
                )}

                {section === 'gallery' && (
                  <GalleryReviewsView
                    lang={lang}
                    galleryItems={combinedGallery}
                    reviews={combinedReviews}
                    places={places}
                    businesses={businesses}
                    allowGallerySubmissions={effectiveSiteConfig.settings.allowGallerySubmissions}
                    allowReviews={effectiveSiteConfig.settings.allowReviews}
                    currentUser={publicUserSummary}
                    pageSections={effectivePageConfigs.gallery}
                    onNavigate={navigateToSection}
                    onRequireSignIn={handleSignIn}
                    onRefreshCommunity={async () => {
                      await loadPublicData();
                      if (fbUser) await loadUserScopedData(fbUser);
                    }}
                  />
                )}

                {section === 'about' && (
                  <AboutView
                    lang={lang}
                    siteConfig={effectiveSiteConfig}
                    places={places}
                    teamMembers={teamMembers}
                    pageSections={effectivePageConfigs.about}
                    activePlace={activePlace}
                    onSelectPlace={setActivePlace}
                    onNavigate={navigateToSection}
                  />
                )}

                {section === 'profile' && (
                  <ProfileView
                    lang={lang}
                    onChangeLang={setLang}
                    currentUser={publicUserSummary}
                    userProfile={isVisitorPreview ? null : userProfile}
                    staffMembership={isVisitorPreview ? null : staffMembership}
                    savedBusinesses={isVisitorPreview ? [] : savedBusinesses}
                    ownGallery={isVisitorPreview ? [] : ownGallery}
                    ownReviews={isVisitorPreview ? [] : ownReviews}
                    businesses={businesses}
                    categories={categories}
                    onSignIn={handleSignIn}
                    onEmailSignIn={handleEmailSignIn}
                    onEmailSignUp={handleEmailSignUp}
                    onPasswordReset={handlePasswordReset}
                    onResendVerification={handleResendVerification}
                    onOpenPolicy={openPolicyPage}
                    onSignOut={handleSignOut}
                    authError={authNotice}
                    signInBusy={signInBusy}
                    onOpenBusinessPortal={handleOpenBusinessPortal}
                    onOpenStaffWorkspace={isActiveStaff ? handleOpenStaffWorkspace : undefined}
                    onSelectBusiness={(biz) => {
                      setActiveBusiness(biz);
                      setSection('marketplace');
                    }}
                    onRefreshUser={refreshActiveSession}
                    pwaInstall={pwaInstall}
                  />
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>

        {!activePolicySlug && section !== 'home' && effectiveSiteConfig.partners?.showSection && (
          <div className="pt-2">
            <PartnersCarousel
              partners={effectivePartners}
              lang={lang}
              titleEn={effectiveSiteConfig.partners.titleEn}
              titleDv={effectiveSiteConfig.partners.titleDv}
              categoryFilter={effectiveSiteConfig.partners.categoryFilter}
              speedSeconds={effectiveSiteConfig.partners.speedSeconds}
              direction={effectiveSiteConfig.partners.direction}
              pauseOnHover={effectiveSiteConfig.partners.pauseOnHover}
              logoHeightPx={effectiveSiteConfig.partners.logoHeightPx}
              logoMaxWidthPx={effectiveSiteConfig.partners.logoMaxWidthPx}
              itemGapPx={effectiveSiteConfig.partners.itemGapPx}
              stripPaddingPx={effectiveSiteConfig.partners.stripPaddingPx}
            />
          </div>
        )}
      </main>

      {/* Public Multi-Column Liquid Glass Footer */}
      <footer className="relative z-10 border-t border-slate-900/10 dark:border-white/10 mt-8 sm:mt-14 bg-white/30 dark:bg-[#050d16]/55 backdrop-blur-md pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-5 sm:space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-5 lg:gap-8">
            {/* Brand & Community Initiative */}
            <div className="space-y-2 sm:space-y-3 col-span-2 lg:col-span-1">
              <div className="flex items-center gap-3">
                <BrandLogo size="md" />
                <div>
                  <p className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-baseline gap-1.5">
                    <span>{navCfg.brandName}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-teal-600 dark:text-teal-400 leading-none">
                      Beta
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Shaviyani Goidhoo, Maldives
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xs">
                {pickLocalizedText(lang, navCfg.taglineEn, navCfg.taglineDv)}
              </p>
            </div>

            {/* Explore */}
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Explore
              </h2>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {navLinks.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => navigateToSection(n.id)}
                      className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors cursor-pointer"
                    >
                      {n.label}
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={handleOpenBusinessPortal}
                    className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors cursor-pointer"
                  >
                    {copy.businessPortal}
                  </button>
                </li>
              </ul>
            </div>

            {/* Legal & Privacy */}
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Legal &amp; Privacy
              </h2>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <li>
                  <a
                    href={POLICY_ROUTE_PATHS['privacy-policy']}
                    onClick={(e) => {
                      e.preventDefault();
                      openPolicyPage('privacy-policy');
                    }}
                    className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors"
                  >
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a
                    href={POLICY_ROUTE_PATHS['terms-and-conditions']}
                    onClick={(e) => {
                      e.preventDefault();
                      openPolicyPage('terms-and-conditions');
                    }}
                    className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors"
                  >
                    Terms &amp; Conditions
                  </a>
                </li>
                <li>
                  <a
                    href={POLICY_ROUTE_PATHS['cookie-policy']}
                    onClick={(e) => {
                      e.preventDefault();
                      openPolicyPage('cookie-policy');
                    }}
                    className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors"
                  >
                    Cookie Policy
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setCookiePrefsOpen(true)}
                    className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors cursor-pointer"
                  >
                    Cookie Settings
                  </button>
                </li>
              </ul>
            </div>

            {/* Contact */}
            <div className="space-y-2.5 col-span-2 lg:col-span-1 pt-2 lg:pt-0 border-t border-slate-900/8 dark:border-white/8 lg:border-t-0">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Contact &amp; Community
              </h2>
              <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 lg:block lg:space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <li>
                  <button
                    type="button"
                    onClick={() => navigateToSection('about')}
                    className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors cursor-pointer"
                  >
                    About &amp; Contact Form
                  </button>
                </li>
                {sanitizeMailtoHref(effectiveSiteConfig.about.contactEmail) && (
                  <li>
                    <a
                      href={sanitizeMailtoHref(effectiveSiteConfig.about.contactEmail) || undefined}
                      className="public-nav-link hover:text-teal-600 dark:hover:text-teal-300 transition-colors break-all"
                    >
                      {effectiveSiteConfig.about.contactEmail}
                    </a>
                  </li>
                )}
                <li className="text-slate-500 dark:text-slate-400">
                  Shaviyani Atoll, Maldives
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-900/10 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            <p>© {new Date().getFullYear()} Visit Shaviyani Goidhoo. All rights reserved.</p>
            <p>
              Optional analytics remain off unless enabled in{' '}
              <button
                type="button"
                onClick={() => setCookiePrefsOpen(true)}
                className="underline hover:text-teal-600 dark:hover:text-teal-300 cursor-pointer"
              >
                Cookie Settings
              </button>
              .
            </p>
          </div>
        </div>
      </footer>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        lang={lang}
        businesses={businesses}
        categories={categories}
        places={places}
        news={news}
        events={events}
        onSelectBusiness={(biz) => {
          setActiveBusiness(biz);
          navigateToSection('marketplace');
        }}
        onSelectPlace={(place) => {
          setActivePlace(place);
          navigateToSection('about');
        }}
        onGoHome={() => navigateToSection('home')}
      />

      {/* Mobile Bottom Hovering Navigation Bar */}
      <div className="fixed bottom-0 inset-x-2.5 sm:inset-x-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] z-40 md:hidden pointer-events-none">
        <nav
          aria-label="Mobile bottom navigation"
          className="pointer-events-auto max-w-md mx-auto glass-nav liquid-specular rounded-2xl px-1 py-1 shadow-[0_14px_34px_-10px_rgba(2,6,23,0.45)]"
        >
          <div className="grid grid-cols-5 gap-0.5">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive = !activePolicySlug && section === item.id;
              const isMarketplaceShort =
                item.id === 'marketplace' && lang === 'en' && item.label === 'Marketplace';
              const mobileLabel =
                item.id === 'gallery' &&
                lang === 'en' &&
                (item.label === 'Gallery & Reviews' || item.label === 'Community Reviews')
                  ? 'Reviews'
                  : item.label;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => navigateToSection(item.id)}
                  className={`relative min-h-[44px] px-0.5 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors duration-200 cursor-pointer ${
                    isActive
                      ? 'text-teal-700 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="vsg-mobile-bottom-nav-pill"
                      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-xl bg-teal-500/14 dark:bg-white/14 border border-teal-500/28 dark:border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] -z-10"
                    />
                  )}
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[9.5px] sm:text-[10px] tracking-[-0.015em] leading-tight font-medium truncate w-full text-center">
                    {isMarketplaceShort ? (
                      <>
                        <span className="min-[360px]:hidden">Market</span>
                        <span className="hidden min-[360px]:inline">{mobileLabel}</span>
                      </>
                    ) : (
                      mobileLabel
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {isVisitorPreview && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 end-4 md:end-5 z-50">
          <button
            type="button"
            onClick={handleReturnToAdmin}
            className="glass-panel-strong liquid-specular min-h-[44px] px-4 py-2.5 rounded-full inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-b from-teal-500 to-teal-600 border border-teal-400/40 shadow-[0_14px_32px_-8px_rgba(13,148,136,0.65)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Return to Admin</span>
          </button>
        </div>
      )}

      <IosInstallGuideModal
        open={pwaInstall.iosGuideOpen}
        onClose={() => pwaInstall.setIosGuideOpen(false)}
        lang={lang}
      />

      <PrivacyConsentManager
        consent={privacyConsent}
        preferencesOpen={cookiePrefsOpen}
        onConsentSaved={setPrivacyConsent}
        onOpenPreferences={() => setCookiePrefsOpen(true)}
        onClosePreferences={() => setCookiePrefsOpen(false)}
        onOpenPolicy={openPolicyPage}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
