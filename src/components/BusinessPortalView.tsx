import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  Inbox,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Package,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Store,
  Trash2,
} from 'lucide-react';
import { AUTHENTIC_IMAGES, GOIDHOO_COORDS } from '../data/goidhooAuthentic';
import {
  adminModerateBusiness,
  fetchAllEnquiriesAdmin,
  fetchBusinessEnquiries,
  recordAuditLog,
  submitNewBusiness,
  updateBusinessProfile,
  updateEnquiryStatus,
} from '../services/firestoreService';
import type {
  ApprovalStatus,
  BusinessListing,
  CategoryItem,
  EnquiryItem,
  EnquiryStatus,
  Language,
  PartnersSectionConfig,
  ReviewSubmission,
  SitePartner,
} from '../types/vsg';
import { handleApiError } from '../utils/errorClassification';
import {
  computeVerifiedRatingSummary,
  getStatusLabel,
  mergeUniqueBusinesses,
  resolveBusinessDashboardAccess,
  resolveBusinessPortalMode,
  validateBusinessSubmission,
} from '../utils/vsgLogic';
import { AuthPanel } from './AuthPanel';
import { BrandLogo } from './BrandLogo';
import { PartnersCarousel } from './PartnersCarousel';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  StatusIndicator,
} from './ui/GlassPrimitives';
import { useToast } from './ui/ToastProvider';

interface BusinessPortalViewProps {
  lang: Language;
  currentUser: { uid: string; displayName: string; email: string; emailVerified?: boolean } | null;
  categories: CategoryItem[];
  ownBusinesses: BusinessListing[];
  reviews: ReviewSubmission[];
  allowRegistrations: boolean;
  partners?: SitePartner[];
  partnersConfig?: PartnersSectionConfig;
  initialTab?: BusinessTab;
  isSuperadmin?: boolean;
  isPreviewMode?: boolean;
  previewBusinesses?: BusinessListing[];
  previewReturnLabel?: string;
  onReturnFromPreview?: () => void;
  onSignIn: () => Promise<boolean | void>;
  onEmailSignIn?: (email: string, password: string) => Promise<boolean | void>;
  onEmailSignUp?: (email: string, password: string) => Promise<boolean | void>;
  onPasswordReset?: (email: string) => Promise<boolean | void>;
  onResendVerification?: () => Promise<void>;
  onRefreshSession?: () => Promise<void>;
  onSignOut?: () => Promise<void>;
  authError?: string | null;
  signInBusy?: boolean;
  onBackToSite: () => void;
  onRefreshBusinesses: () => Promise<void>;
}

type BusinessTab = 'overview' | 'profile' | 'products' | 'enquiries' | 'reviews' | 'settings';

const ALL_BUSINESSES_KEY = '__all__';

function parseCoordinateInput(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function parseGalleryLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function formatBusinessSubmitError(
  err: unknown,
  context: string,
  fallbackMessage: string,
): string {
  const { normalized, userMessage } = handleApiError(err, {
    context,
    fallbackMessage,
  });
  if (normalized.category === 'AUTHORIZATION_ERROR') {
    return 'Action was rejected by permissions. Make sure your account email is verified and all URLs and field lengths are valid.';
  }
  return userMessage;
}

function FeedbackBanners({
  errors,
  successMessage,
}: {
  errors: string[];
  successMessage: string | null;
}) {
  if (errors.length === 0 && !successMessage) return null;

  return (
    <div className="space-y-2.5">
      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
          <div className="space-y-1 min-w-0">
            {errors.length === 1 ? (
              <p className="font-medium break-words">{errors[0]}</p>
            ) : (
              <>
                <p className="font-semibold">Please fix the following before submitting:</p>
                <ul className="list-disc ps-4 space-y-0.5">
                  {errors.map((err) => (
                    <li key={err} className="break-words">
                      {err}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
      {successMessage && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm text-emerald-700 dark:text-emerald-200 flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
          <p className="font-medium break-words">{successMessage}</p>
        </div>
      )}
    </div>
  );
}

function EmptyNotice({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: typeof Store;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-900/15 dark:border-white/15 bg-[#f6f9f8] dark:bg-[#0d1b2a] px-5 py-8 text-center space-y-2">
      <Icon className="w-6 h-6 text-teal-600 dark:text-teal-400 mx-auto" />
      <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
        {title}
      </h3>
      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
        {description}
      </p>
    </div>
  );
}

export function BusinessPortalView({
  lang,
  currentUser,
  categories,
  ownBusinesses,
  reviews,
  allowRegistrations,
  partners = [],
  partnersConfig,
  initialTab = 'overview',
  isSuperadmin = false,
  isPreviewMode = false,
  previewBusinesses = [],
  previewReturnLabel = 'Return to Admin',
  onReturnFromPreview,
  onSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onResendVerification,
  onRefreshSession,
  onSignOut,
  authError,
  signInBusy,
  onBackToSite,
  onRefreshBusinesses,
}: BusinessPortalViewProps) {
  const toast = useToast();
  const isAdminMode = Boolean(isSuperadmin);
  const isReadOnlyPreview = Boolean(isPreviewMode && !isSuperadmin);
  const isElevatedPortal = isAdminMode || isReadOnlyPreview;

  // Superadmins always see every island business (merged with any personally owned listings).
  // Read-only staff preview sees preview businesses; normal owners stay strictly isolated to ownBusinesses.
  const visibleBusinesses = useMemo(() => {
    if (isAdminMode) {
      return mergeUniqueBusinesses(previewBusinesses, ownBusinesses);
    }
    if (isReadOnlyPreview) {
      return ownBusinesses.length === 0 ? previewBusinesses : mergeUniqueBusinesses(ownBusinesses, previewBusinesses);
    }
    return ownBusinesses;
  }, [isAdminMode, isReadOnlyPreview, previewBusinesses, ownBusinesses]);

  const [selectedBizId, setSelectedBizId] = useState<string>(() =>
    isAdminMode ? ALL_BUSINESSES_KEY : (visibleBusinesses[0]?.id ?? ''),
  );
  const [creatingNew, setCreatingNew] = useState<boolean>(
    () => !isElevatedPortal && visibleBusinesses.length === 0,
  );
  const [activeTab, setActiveTab] = useState<BusinessTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Search/filter state for All Island Businesses overview
  const [overviewSearch, setOverviewSearch] = useState('');
  const [overviewStatusFilter, setOverviewStatusFilter] = useState<'all' | ApprovalStatus>('all');

  // Enquiries state
  const [enquiries, setEnquiries] = useState<EnquiryItem[]>([]);
  const [enquiriesLoading, setEnquiriesLoading] = useState(false);
  const [enquiriesError, setEnquiriesError] = useState<string | null>(null);
  const [enquiryBusyId, setEnquiryBusyId] = useState<string | null>(null);

  // Business profile form fields
  const [nameEn, setNameEn] = useState('');
  const [nameDv, setNameDv] = useState('');
  const [categorySlug, setCategorySlug] = useState(categories[0]?.slug ?? 'shops');
  const [taglineEn, setTaglineEn] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [descriptionDv, setDescriptionDv] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [addressEn, setAddressEn] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState<string>(AUTHENTIC_IMAGES.harbourJetty);
  const [logoUrl, setLogoUrl] = useState('');
  const [galleryUrlsText, setGalleryUrlsText] = useState('');
  const [accommodationDetails, setAccommodationDetails] = useState('');
  const [latInput, setLatInput] = useState<string>(String(GOIDHOO_COORDS.lat));
  const [lngInput, setLngInput] = useState<string>(String(GOIDHOO_COORDS.lng));

  // Products & services editor
  const [products, setProducts] = useState<string[]>([]);
  const [newProductInput, setNewProductInput] = useState('');

  // Superadmin listing moderation settings
  const [moderationStatus, setModerationStatus] = useState<ApprovalStatus>('pending');
  const [moderationFeatured, setModerationFeatured] = useState(false);

  // Submission status & synchronous double-submit lock
  const savingRef = useRef(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isAllBusinessesView = isAdminMode && selectedBizId === ALL_BUSINESSES_KEY;
  const activeBiz = isAllBusinessesView
    ? null
    : (visibleBusinesses.find((b) => b.id === selectedBizId) ??
        (isAdminMode ? null : (visibleBusinesses[0] ?? null)));

  const accessState = resolveBusinessDashboardAccess({
    isSuperadmin,
    isPreviewMode: isReadOnlyPreview,
    activeBusiness: activeBiz,
    visibleBusinessesCount: visibleBusinesses.length,
  });

  const portalMode = resolveBusinessPortalMode({
    isSuperadmin,
    isPreviewMode: isReadOnlyPreview,
    activeBusiness: activeBiz,
    currentUserUid: currentUser?.uid ?? null,
  });

  // Lookup map for showing business names on cross-business enquiries/reviews
  const businessNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const biz of visibleBusinesses) {
      map.set(biz.id, biz.nameEn);
    }
    return map;
  }, [visibleBusinesses]);

  // Never trap Superadmin or read-only preview users on registration screen.
  useEffect(() => {
    if (isElevatedPortal && creatingNew) {
      setCreatingNew(false);
      setFormErrors([]);
      setFeedback(null);
    }
  }, [isElevatedPortal, creatingNew]);

  // Keep selected business synchronized as data loads.
  useEffect(() => {
    if (isAdminMode) {
      if (!selectedBizId) {
        setSelectedBizId(ALL_BUSINESSES_KEY);
      } else if (
        selectedBizId !== ALL_BUSINESSES_KEY &&
        visibleBusinesses.length > 0 &&
        !visibleBusinesses.some((b) => b.id === selectedBizId)
      ) {
        setSelectedBizId(ALL_BUSINESSES_KEY);
      }
      return;
    }

    if (visibleBusinesses.length === 0) {
      if (selectedBizId) setSelectedBizId('');
      if (!isReadOnlyPreview && !creatingNew) setCreatingNew(true);
      return;
    }
    if (!visibleBusinesses.some((b) => b.id === selectedBizId)) {
      setSelectedBizId(visibleBusinesses[0].id);
      setCreatingNew(false);
    }
  }, [isAdminMode, isReadOnlyPreview, visibleBusinesses, selectedBizId, creatingNew]);

  // Populate form state from active business listing.
  useEffect(() => {
    if (activeBiz && !creatingNew) {
      setNameEn(activeBiz.nameEn);
      setNameDv(activeBiz.nameDv ?? '');
      setCategorySlug(activeBiz.categorySlug || categories[0]?.slug || 'shops');
      setTaglineEn(activeBiz.taglineEn ?? '');
      setDescriptionEn(activeBiz.descriptionEn);
      setDescriptionDv(activeBiz.descriptionDv ?? '');
      setPhone(activeBiz.phone ?? '');
      setWhatsapp(activeBiz.whatsapp ?? '');
      setEmail(activeBiz.email ?? '');
      setAddressEn(activeBiz.addressEn ?? '');
      setOpeningHours(activeBiz.openingHours ?? '');
      setCoverImageUrl(activeBiz.coverImageUrl ?? '');
      setLogoUrl(activeBiz.logoUrl ?? '');
      setGalleryUrlsText((activeBiz.galleryUrls ?? []).join('\n'));
      setAccommodationDetails(activeBiz.accommodationDetails ?? '');
      setProducts(activeBiz.productsServices ?? []);
      setLatInput(
        Number.isFinite(activeBiz.latitude) ? String(activeBiz.latitude) : String(GOIDHOO_COORDS.lat),
      );
      setLngInput(
        Number.isFinite(activeBiz.longitude) ? String(activeBiz.longitude) : String(GOIDHOO_COORDS.lng),
      );
      setModerationStatus(activeBiz.status);
      setModerationFeatured(Boolean(activeBiz.isFeatured));
    }
  }, [activeBiz, creatingNew, categories]);

  // Clear stale banners when switching tabs or business context.
  useEffect(() => {
    setFormErrors([]);
    setFeedback(null);
  }, [activeTab, selectedBizId, creatingNew]);

  const resetFormForNewBusiness = () => {
    setNameEn('');
    setNameDv('');
    setCategorySlug(categories[0]?.slug ?? 'shops');
    setTaglineEn('');
    setDescriptionEn('');
    setDescriptionDv('');
    setPhone('');
    setWhatsapp('');
    setEmail('');
    setAddressEn('');
    setOpeningHours('');
    setCoverImageUrl(AUTHENTIC_IMAGES.harbourJetty);
    setLogoUrl('');
    setGalleryUrlsText('');
    setAccommodationDetails('');
    setLatInput(String(GOIDHOO_COORDS.lat));
    setLngInput(String(GOIDHOO_COORDS.lng));
    setProducts([]);
    setNewProductInput('');
    setFormErrors([]);
    setFeedback(null);
  };

  // Load enquiries: Superadmin reads across all listings; ordinary owners read strictly their own approved listings.
  useEffect(() => {
    if (!currentUser || !portalMode.canViewEnquiries) {
      setEnquiries([]);
      setEnquiriesLoading(false);
      setEnquiriesError(null);
      return;
    }

    let cancelled = false;
    setEnquiriesLoading(true);
    setEnquiriesError(null);

    const req = isAdminMode
      ? fetchAllEnquiriesAdmin()
      : fetchBusinessEnquiries(currentUser.uid);

    req
      .then((rows) => {
        if (cancelled) return;
        if (activeBiz) {
          setEnquiries(rows.filter((r) => r.businessId === activeBiz.id));
        } else {
          setEnquiries(rows);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = formatBusinessSubmitError(
          err,
          'business.fetchEnquiries',
          'Unable to load customer enquiries right now.',
        );
        setEnquiriesError(msg);
        setEnquiries([]);
      })
      .finally(() => {
        if (!cancelled) setEnquiriesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser, isAdminMode, portalMode.canViewEnquiries, activeBiz]);

  const buildValidatedPayload = () => {
    const galleryUrls = parseGalleryLines(galleryUrlsText);
    const latitude = parseCoordinateInput(latInput);
    const longitude = parseCoordinateInput(lngInput);

    const validation = validateBusinessSubmission({
      nameEn,
      nameDv,
      categorySlug,
      taglineEn,
      descriptionEn,
      descriptionDv,
      phone,
      whatsapp,
      email,
      addressEn,
      openingHours,
      accommodationDetails,
      latitude,
      longitude,
      coverImageUrl: coverImageUrl.trim() || undefined,
      logoUrl: logoUrl.trim() || undefined,
      galleryUrls,
      productsServices: products,
    });

    return {
      validation,
      payload: {
        nameEn: nameEn.trim(),
        nameDv: nameDv.trim(),
        categorySlug: categorySlug.trim(),
        taglineEn: taglineEn.trim(),
        descriptionEn: descriptionEn.trim(),
        descriptionDv: descriptionDv.trim(),
        phone: phone.trim(),
        whatsapp: whatsapp.trim(),
        email: email.trim(),
        addressEn: addressEn.trim(),
        openingHours: openingHours.trim(),
        coverImageUrl: coverImageUrl.trim(),
        logoUrl: logoUrl.trim(),
        galleryUrls,
        productsServices: products.map((p) => p.trim()).filter(Boolean).slice(0, 20),
        accommodationDetails: accommodationDetails.trim(),
        latitude,
        longitude,
      },
    };
  };

  const handleSubmitRegistration = async (e: FormEvent) => {
    e.preventDefault();
    if (!portalMode.canRegisterBusiness) {
      setFormErrors(['Business registration is disabled in this portal view.']);
      return;
    }
    if (!currentUser) {
      setFormErrors(['Please sign in with Google before submitting your business.']);
      return;
    }
    if (savingRef.current || saving) return;

    const { validation, payload } = buildValidatedPayload();
    if (!validation.valid) {
      setFeedback(null);
      setFormErrors(validation.errors);
      return;
    }

    savingRef.current = true;
    setFormErrors([]);
    setFeedback(null);
    setSaving(true);
    try {
      const newId = await submitNewBusiness(currentUser.uid, payload);
      await onRefreshBusinesses();
      setSelectedBizId(newId);
      setCreatingNew(false);
      setActiveTab('overview');
      setFeedback('Business submitted for review. Full management unlocks once approved.');
      toast.success('Business submitted for review.');
    } catch (err) {
      setFormErrors([
        formatBusinessSubmitError(
          err,
          'business.submitRegistration',
          'Could not submit business registration right now. Please check your details and try again.',
        ),
      ]);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleUpdateBusiness = async (e: FormEvent) => {
    e.preventDefault();
    if (isReadOnlyPreview) {
      setFormErrors(['Read-only preview mode. Changes are not saved.']);
      return;
    }
    if (!currentUser || !activeBiz || !portalMode.canManageActiveBusiness) {
      setFormErrors(['You do not have permission to edit this business listing.']);
      return;
    }
    if (savingRef.current || saving) return;

    const { validation, payload } = buildValidatedPayload();
    if (!validation.valid) {
      setFeedback(null);
      setFormErrors(validation.errors);
      return;
    }

    savingRef.current = true;
    setFormErrors([]);
    setFeedback(null);
    setSaving(true);
    try {
      await updateBusinessProfile(activeBiz.id, payload);
      if (isAdminMode) {
        await recordAuditLog({
          action: 'content_updated',
          actorUid: currentUser.uid,
          actorEmail: currentUser.email,
          targetUid: activeBiz.ownerUid,
          targetName: activeBiz.nameEn,
          summary: `Updated business profile via Business Portal: ${payload.nameEn}`,
          details: `businessId=${activeBiz.id}`,
        });
      }
      await onRefreshBusinesses();
      setFeedback('Business profile and media saved.');
      toast.success('Business profile saved successfully.');
    } catch (err) {
      setFormErrors([
        formatBusinessSubmitError(
          err,
          'business.updateProfile',
          'Could not update this business profile right now. Please try again.',
        ),
      ]);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleAddProduct = (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!portalMode.canManageActiveBusiness) return;
    const trimmed = newProductInput.trim();
    if (!trimmed) {
      setFormErrors(['Enter a product or service name before clicking Add.']);
      return;
    }
    if (trimmed.length > 160) {
      setFormErrors(['Each product or service item must be 160 characters or fewer.']);
      return;
    }
    if (products.length >= 20) {
      setFormErrors(['You can list up to 20 products or services.']);
      return;
    }
    if (products.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setFormErrors(['That product or service is already in this list.']);
      return;
    }
    setFormErrors([]);
    setFeedback(null);
    setProducts((prev) => [...prev, trimmed]);
    setNewProductInput('');
  };

  const handleSaveProducts = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !activeBiz || !portalMode.canManageActiveBusiness) {
      setFormErrors(['You do not have permission to update products for this listing.']);
      return;
    }
    if (savingRef.current || saving) return;

    let nextProducts = [...products];
    const pendingItem = newProductInput.trim();
    if (pendingItem) {
      if (pendingItem.length > 160) {
        setFormErrors(['Each product or service item must be 160 characters or fewer.']);
        return;
      }
      if (nextProducts.length >= 20 && !nextProducts.some((p) => p.toLowerCase() === pendingItem.toLowerCase())) {
        setFormErrors(['Maximum 20 items allowed. Remove an item before adding a new one.']);
        return;
      }
      if (!nextProducts.some((p) => p.toLowerCase() === pendingItem.toLowerCase())) {
        nextProducts = [...nextProducts, pendingItem];
      }
    }

    savingRef.current = true;
    setFormErrors([]);
    setFeedback(null);
    setSaving(true);
    try {
      await updateBusinessProfile(activeBiz.id, { productsServices: nextProducts });
      if (isAdminMode) {
        await recordAuditLog({
          action: 'content_updated',
          actorUid: currentUser.uid,
          actorEmail: currentUser.email,
          targetUid: activeBiz.ownerUid,
          targetName: activeBiz.nameEn,
          summary: `Updated products & services (${nextProducts.length} items) for ${activeBiz.nameEn}`,
          details: `businessId=${activeBiz.id}`,
        });
      }
      setProducts(nextProducts);
      if (pendingItem) setNewProductInput('');
      await onRefreshBusinesses();
      setFeedback('Products & services saved.');
      toast.success('Products & services saved successfully.');
    } catch (err) {
      setFormErrors([
        formatBusinessSubmitError(
          err,
          'business.saveProducts',
          'Could not update products & services right now. Please try again.',
        ),
      ]);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleEnquiryStatus = async (enquiryId: string, status: EnquiryStatus) => {
    if (!currentUser || !portalMode.canViewEnquiries || isReadOnlyPreview) {
      setFormErrors(['You do not have permission to update this enquiry.']);
      return;
    }
    if (enquiryBusyId) return;

    setFormErrors([]);
    setFeedback(null);
    setEnquiryBusyId(enquiryId);
    try {
      await updateEnquiryStatus(enquiryId, status);
      if (isAdminMode) {
        await recordAuditLog({
          action: 'content_updated',
          actorUid: currentUser.uid,
          actorEmail: currentUser.email,
          targetName: activeBiz?.nameEn ?? 'Island Enquiries',
          summary: `Marked enquiry ${enquiryId} as ${status}`,
        });
      }
      setEnquiries((prev) => prev.map((e) => (e.id === enquiryId ? { ...e, status } : e)));
      const msg =
        status === 'replied'
          ? 'Enquiry marked as replied.'
          : status === 'archived'
            ? 'Enquiry archived.'
            : 'Enquiry status updated.';
      setFeedback(msg);
      toast.success(msg);
    } catch (err) {
      setFormErrors([
        formatBusinessSubmitError(
          err,
          'business.updateEnquiryStatus',
          'Could not update enquiry status right now. Please try again.',
        ),
      ]);
    } finally {
      setEnquiryBusyId(null);
    }
  };

  const handleSaveModeration = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !activeBiz || !portalMode.canModerateListing) {
      setFormErrors(['Only authorized Superadmins can update listing status or promotions.']);
      return;
    }
    if (savingRef.current || saving) return;

    savingRef.current = true;
    setFormErrors([]);
    setFeedback(null);
    setSaving(true);
    try {
      await adminModerateBusiness(activeBiz.id, moderationStatus, moderationFeatured);
      await recordAuditLog({
        action: 'content_updated',
        actorUid: currentUser.uid,
        actorEmail: currentUser.email,
        targetUid: activeBiz.ownerUid,
        targetName: activeBiz.nameEn,
        summary: `Set ${activeBiz.nameEn} status=${moderationStatus}, featured=${moderationFeatured ? 'yes' : 'no'}`,
        details: `businessId=${activeBiz.id}`,
      });
      await onRefreshBusinesses();
      setFeedback('Listing status and promotion settings updated.');
      toast.success('Listing settings updated successfully.');
    } catch (err) {
      setFormErrors([
        formatBusinessSubmitError(
          err,
          'business.moderateListing',
          'Could not update listing settings right now. Please try again.',
        ),
      ]);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const isApproved = accessState.canInspectAllTabs;
  const ratingSummary = activeBiz
    ? computeVerifiedRatingSummary(reviews, activeBiz.id)
    : { count: 0, average: null };
  const scopedApprovedReviews = useMemo(() => {
    const approved = reviews.filter((r) => r.status === 'approved');
    if (activeBiz) return approved.filter((r) => r.targetId === activeBiz.id);
    if (isAdminMode) return approved;
    return [];
  }, [reviews, activeBiz, isAdminMode]);

  const overviewStats = useMemo(() => {
    const approved = visibleBusinesses.filter((b) => b.status === 'approved').length;
    const pending = visibleBusinesses.filter((b) => b.status === 'pending').length;
    const featured = visibleBusinesses.filter((b) => b.isFeatured).length;
    const openEnquiries = enquiries.filter((e) => e.status === 'new').length;
    return { total: visibleBusinesses.length, approved, pending, featured, openEnquiries };
  }, [visibleBusinesses, enquiries]);

  const filteredOverviewBusinesses = useMemo(() => {
    const q = overviewSearch.trim().toLowerCase();
    return visibleBusinesses.filter((b) => {
      if (overviewStatusFilter !== 'all' && b.status !== overviewStatusFilter) return false;
      if (!q) return true;
      return (
        b.nameEn.toLowerCase().includes(q) ||
        (b.nameDv ?? '').toLowerCase().includes(q) ||
        b.categorySlug.toLowerCase().includes(q) ||
        (b.addressEn ?? '').toLowerCase().includes(q)
      );
    });
  }, [visibleBusinesses, overviewSearch, overviewStatusFilter]);

  if (!currentUser) {
    return (
      <div className="relative isolate min-h-[100svh] w-full overflow-x-clip bg-[#f2f6f5] dark:bg-[#050d16] text-slate-900 dark:text-slate-100 p-4 sm:p-6">
        <div aria-hidden="true" className="vsg-aurora-bg" />
        <div className="relative z-10 max-w-lg mx-auto pt-8 sm:pt-12 space-y-6">
          <Button variant="ghost" size="sm" onClick={onBackToSite}>
            <ArrowLeft className="w-4 h-4" />
            Back to VSG Connect
          </Button>
          <AuthPanel
            lang={lang}
            title="Business Portal"
            subtitle="Sign in with your account to manage your Shaviyani Goidhoo business listing and customer enquiries."
            onGoogleSignIn={onSignIn}
            onEmailSignIn={onEmailSignIn}
            onEmailSignUp={onEmailSignUp}
            onPasswordReset={onPasswordReset}
            externalError={authError}
            signInBusy={signInBusy}
          />
        </div>
        {partnersConfig?.showSection && (
          <div className="relative z-10 max-w-7xl mx-auto mt-10 pb-4">
            <PartnersCarousel
              partners={partners}
              lang={lang}
              titleEn={partnersConfig.titleEn}
              titleDv={partnersConfig.titleDv}
              categoryFilter={partnersConfig.categoryFilter}
              speedSeconds={partnersConfig.speedSeconds}
              direction={partnersConfig.direction}
              pauseOnHover={partnersConfig.pauseOnHover}
              logoHeightPx={partnersConfig.logoHeightPx}
              logoMaxWidthPx={partnersConfig.logoMaxWidthPx}
              itemGapPx={partnersConfig.itemGapPx}
              stripPaddingPx={partnersConfig.stripPaddingPx}
            />
          </div>
        )}
      </div>
    );
  }

  if (currentUser.emailVerified === false) {
    return (
      <div className="relative isolate min-h-[100svh] w-full overflow-x-clip bg-[#f2f6f5] dark:bg-[#050d16] text-slate-900 dark:text-slate-100 p-4 sm:p-6">
        <div aria-hidden="true" className="vsg-aurora-bg" />
        <div className="relative z-10 max-w-lg mx-auto pt-8 sm:pt-12 space-y-6">
          <Button variant="ghost" size="sm" onClick={onBackToSite}>
            <ArrowLeft className="w-4 h-4" />
            Back to VSG Connect
          </Button>
          <AuthPanel
            lang={lang}
            pendingVerificationEmail={currentUser.email}
            onGoogleSignIn={onSignIn}
            onVerificationRefreshed={onRefreshSession ?? onRefreshBusinesses}
            onResendVerification={onResendVerification}
            onSignOut={onSignOut}
            externalError={authError}
            signInBusy={signInBusy}
          />
        </div>
      </div>
    );
  }

  const showDashboardWorkspace = isElevatedPortal || (!creatingNew && Boolean(activeBiz));

  const navItems: {
    id: BusinessTab;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
    locked: boolean;
  }[] = [
    { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard, locked: false },
    { id: 'profile', label: 'Profile & Media', shortLabel: 'Profile', icon: Store, locked: !isApproved },
    { id: 'products', label: 'Products & Services', shortLabel: 'Products', icon: Package, locked: !isApproved },
    {
      id: 'enquiries',
      label: portalMode.canViewEnquiries ? `Enquiries (${enquiries.length})` : 'Enquiries',
      shortLabel: 'Enquiries',
      icon: Inbox,
      locked: !isApproved,
    },
    {
      id: 'reviews',
      label: `Reviews (${scopedApprovedReviews.length})`,
      shortLabel: 'Reviews',
      icon: Star,
      locked: !isApproved,
    },
    { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings, locked: !isApproved },
  ];

  const modeBadgeLabel = isAdminMode ? 'Superadmin Access' : 'Read-only Preview';

  return (
    <div className="relative isolate min-h-[100svh] w-full overflow-x-clip bg-[#f2f6f5] dark:bg-[#050d16] text-slate-900 dark:text-slate-100">
      <div aria-hidden="true" className="vsg-aurora-bg" />
      {/* Portal Header */}
      <header className="sticky top-0 z-30 px-4 sm:px-6 pt-3">
        <div className="max-w-7xl mx-auto rounded-2xl glass-nav liquid-specular px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="nav" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span className="text-base sm:text-lg font-bold tracking-tight leading-tight truncate">
                  Business Portal
                </span>
                {isElevatedPortal && (
                  <StatusIndicator tone={isAdminMode ? 'success' : 'info'} label={modeBadgeLabel} />
                )}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block leading-tight truncate">
                VSG Connect · Shaviyani Goidhoo
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {visibleBusinesses.length > 0 && allowRegistrations && portalMode.canRegisterBusiness && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetFormForNewBusiness();
                  setCreatingNew(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                Register Another
              </Button>
            )}
            {isElevatedPortal && onReturnFromPreview ? (
              <Button variant="secondary" size="sm" onClick={onReturnFromPreview}>
                <ShieldCheck className="w-4 h-4" />
                {previewReturnLabel}
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={onBackToSite}>
                <ArrowLeft className="w-4 h-4" />
                Public Website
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

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-16 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Sidebar / Mobile Navigation */}
        <aside className="lg:col-span-3 space-y-4 lg:sticky lg:top-24 min-w-0">
          {(isAdminMode || visibleBusinesses.length > 0) && (
            <GlassCard className="p-4 space-y-2">
              <label
                htmlFor="biz-portal-switcher"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 block"
              >
                {isAdminMode
                  ? 'Business Context'
                  : isReadOnlyPreview
                    ? 'Island Listings (Preview)'
                    : 'Your Businesses'}
              </label>
              <FieldSelect
                id="biz-portal-switcher"
                value={creatingNew ? '__new__' : isAllBusinessesView ? ALL_BUSINESSES_KEY : (activeBiz?.id ?? '')}
                onChange={(e) => {
                  if (e.target.value === '__new__') {
                    resetFormForNewBusiness();
                    setCreatingNew(true);
                  } else {
                    setCreatingNew(false);
                    setSelectedBizId(e.target.value);
                  }
                }}
              >
                {isAdminMode && (
                  <option value={ALL_BUSINESSES_KEY}>
                    All Island Businesses ({visibleBusinesses.length})
                  </option>
                )}
                {visibleBusinesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameEn} ({b.status})
                  </option>
                ))}
                {allowRegistrations && portalMode.canRegisterBusiness && (
                  <option value="__new__">+ New Registration</option>
                )}
              </FieldSelect>
            </GlassCard>
          )}

          {showDashboardWorkspace && (
            <GlassCard className="p-2 lg:p-2.5">
              <nav
                aria-label="Business dashboard navigation"
                className="flex lg:flex-col gap-1 overflow-x-auto no-scrollbar"
              >
                {navItems.map((nav) => {
                  const Icon = nav.icon;
                  const isActive = activeTab === nav.id;
                  return (
                    <button
                      key={nav.id}
                      type="button"
                      disabled={nav.locked}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => setActiveTab(nav.id)}
                      className={`relative shrink-0 lg:w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[42px] rounded-xl text-sm font-medium transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/70 ${
                        isActive
                          ? 'text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/6'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="biz-tab-pill"
                          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute inset-0 rounded-xl bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))]"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-2 whitespace-nowrap">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="lg:hidden">{nav.shortLabel}</span>
                        <span className="hidden lg:inline">{nav.label}</span>
                      </span>
                      {nav.locked && <Lock className="relative z-10 w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </nav>
            </GlassCard>
          )}
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-6 min-w-0">
          {isReadOnlyPreview && (
            <GlassCard
              variant="dashboard"
              className="px-4 py-3 border-teal-500/30 flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200"
            >
              <Eye className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Read-only staff preview. Edits are disabled and private customer enquiries are hidden.
              </p>
            </GlassCard>
          )}

          {!isElevatedPortal && creatingNew ? (
            <GlassCard variant="dashboard" className="p-5 sm:p-8 space-y-6">
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
                  Register Your Business on Sh. Goidhoo
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Submit verified business details for approval. Editing and enquiries unlock once approved.
                </p>
              </div>

              {!allowRegistrations ? (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-300">
                  New business registrations are currently paused.
                </div>
              ) : (
                <form noValidate onSubmit={handleSubmitRegistration} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="reg-name-en" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Business Name (English) *
                      </label>
                      <FieldInput
                        id="reg-name-en"
                        value={nameEn}
                        onChange={(e) => setNameEn(e.target.value)}
                        placeholder="e.g. Stay Sh. Goidhoo"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="reg-name-dv" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Business Name (Dhivehi)
                      </label>
                      <FieldInput
                        id="reg-name-dv"
                        dir="rtl"
                        lang="dv"
                        value={nameDv}
                        onChange={(e) => setNameDv(e.target.value)}
                        placeholder="ވިޔަފާރީގެ ނަން"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="reg-category" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Category *
                      </label>
                      <FieldSelect
                        id="reg-category"
                        value={categorySlug}
                        onChange={(e) => setCategorySlug(e.target.value)}
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.slug}>
                            {c.nameEn}
                          </option>
                        ))}
                      </FieldSelect>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="reg-hours" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Opening Hours
                      </label>
                      <FieldInput
                        id="reg-hours"
                        value={openingHours}
                        onChange={(e) => setOpeningHours(e.target.value)}
                        placeholder="e.g. Sun–Thu 08:00–21:00"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="reg-tagline" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Short Tagline
                    </label>
                    <FieldInput
                      id="reg-tagline"
                      value={taglineEn}
                      onChange={(e) => setTaglineEn(e.target.value)}
                      placeholder="e.g. Island guesthouse & local hospitality"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="reg-desc-en" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Description (English) *
                    </label>
                    <FieldTextarea
                      id="reg-desc-en"
                      rows={4}
                      value={descriptionEn}
                      onChange={(e) => setDescriptionEn(e.target.value)}
                      placeholder="Describe your business, products, or services in Sh. Goidhoo (minimum 10 characters)"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="reg-desc-dv" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Description (Dhivehi)
                    </label>
                    <FieldTextarea
                      id="reg-desc-dv"
                      dir="rtl"
                      lang="dv"
                      rows={3}
                      value={descriptionDv}
                      onChange={(e) => setDescriptionDv(e.target.value)}
                      placeholder="ވިޔަފާރީގެ ތަފްޞީލު"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="reg-phone" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Telephone
                      </label>
                      <FieldInput
                        id="reg-phone"
                        type="tel"
                        placeholder="+960..."
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="reg-whatsapp" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        WhatsApp
                      </label>
                      <FieldInput
                        id="reg-whatsapp"
                        type="tel"
                        placeholder="+960..."
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="reg-email" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Business Email
                      </label>
                      <FieldInput
                        id="reg-email"
                        type="email"
                        placeholder="info@example.mv"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="reg-address" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Island Address / Road
                      </label>
                      <FieldInput
                        id="reg-address"
                        placeholder="e.g. Bodu Magu, Sh. Goidhoo"
                        value={addressEn}
                        onChange={(e) => setAddressEn(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="reg-cover" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Cover Image URL
                      </label>
                      <FieldInput
                        id="reg-cover"
                        type="url"
                        placeholder="https://..."
                        value={coverImageUrl}
                        onChange={(e) => setCoverImageUrl(e.target.value)}
                      />
                    </div>
                  </div>

                  {categorySlug === 'guesthouses' && (
                    <div className="space-y-1.5">
                      <label htmlFor="reg-accommodation" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Accommodation Details
                      </label>
                      <FieldTextarea
                        id="reg-accommodation"
                        rows={3}
                        value={accommodationDetails}
                        onChange={(e) => setAccommodationDetails(e.target.value)}
                        placeholder="Room count, check-in/out times, meal options, ferry transfer details"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="reg-lat" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Latitude *
                      </label>
                      <FieldInput
                        id="reg-lat"
                        type="number"
                        step="any"
                        value={latInput}
                        onChange={(e) => setLatInput(e.target.value)}
                        placeholder={String(GOIDHOO_COORDS.lat)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="reg-lng" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Longitude *
                      </label>
                      <FieldInput
                        id="reg-lng"
                        type="number"
                        step="any"
                        value={lngInput}
                        onChange={(e) => setLngInput(e.target.value)}
                        placeholder={String(GOIDHOO_COORDS.lng)}
                      />
                    </div>
                  </div>

                  <FeedbackBanners errors={formErrors} successMessage={feedback} />

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button type="submit" disabled={saving}>
                      {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                      {saving ? 'Submitting...' : 'Submit for Approval'}
                    </Button>
                    {visibleBusinesses.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={saving}
                        onClick={() => {
                          setCreatingNew(false);
                          setFormErrors([]);
                          setFeedback(null);
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </form>
              )}
            </GlassCard>
          ) : (
            <>
              {/* Approval Gate Banner (ordinary business owners awaiting review) */}
              {!isElevatedPortal && activeBiz && !isApproved && (
                <GlassCard variant="dashboard" className="p-5 sm:p-6 flex items-start gap-4 border-amber-500/30">
                  {activeBiz.status === 'pending' ? (
                    <Clock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-base font-semibold">
                      Account Status: {getStatusLabel(activeBiz.status, lang)}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {activeBiz.status === 'pending'
                        ? 'Your listing is awaiting review. Editing, products, and enquiries unlock once approved.'
                        : 'Editing is currently restricted for this listing.'}
                    </p>
                  </div>
                </GlassCard>
              )}

              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeTab}-${isAllBusinessesView ? 'all' : (activeBiz?.id ?? 'none')}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  {/* ── Overview Tab ─────────────────────────────────────────── */}
                  {activeTab === 'overview' && isAllBusinessesView && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                        <GlassCard variant="dashboard" className="p-4 space-y-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Total Listings</p>
                          <p className="text-xl font-semibold tabular-nums">{overviewStats.total}</p>
                        </GlassCard>
                        <GlassCard variant="dashboard" className="p-4 space-y-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Approved</p>
                          <p className="text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {overviewStats.approved}
                          </p>
                        </GlassCard>
                        <GlassCard variant="dashboard" className="p-4 space-y-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Review</p>
                          <p className="text-xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                            {overviewStats.pending}
                          </p>
                        </GlassCard>
                        <GlassCard variant="dashboard" className="p-4 space-y-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Featured</p>
                          <p className="text-xl font-semibold tabular-nums text-teal-600 dark:text-teal-400">
                            {overviewStats.featured}
                          </p>
                        </GlassCard>
                        <GlassCard variant="dashboard" className="p-4 space-y-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Open Enquiries</p>
                          <p className="text-xl font-semibold tabular-nums">{overviewStats.openEnquiries}</p>
                        </GlassCard>
                      </div>

                      <GlassCard variant="dashboard" className="p-5 sm:p-6 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <h1 className="text-lg sm:text-xl font-semibold">All Island Businesses</h1>
                          <div className="flex flex-col sm:flex-row gap-2 sm:w-auto w-full">
                            <div className="relative flex-1 sm:w-56">
                              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <FieldInput
                                value={overviewSearch}
                                onChange={(e) => setOverviewSearch(e.target.value)}
                                placeholder="Search businesses..."
                                aria-label="Search island businesses"
                                className="ps-9"
                              />
                            </div>
                            <FieldSelect
                              value={overviewStatusFilter}
                              onChange={(e) =>
                                setOverviewStatusFilter(e.target.value as 'all' | ApprovalStatus)
                              }
                              aria-label="Filter by status"
                              className="sm:w-40"
                            >
                              <option value="all">All Statuses</option>
                              <option value="approved">Approved</option>
                              <option value="pending">Pending</option>
                              <option value="rejected">Rejected</option>
                              <option value="suspended">Suspended</option>
                            </FieldSelect>
                          </div>
                        </div>

                        {filteredOverviewBusinesses.length === 0 ? (
                          <EmptyNotice
                            icon={Store}
                            title={
                              visibleBusinesses.length === 0
                                ? 'No businesses listed yet'
                                : 'No matching businesses'
                            }
                            description={
                              visibleBusinesses.length === 0
                                ? 'Real Shaviyani Goidhoo businesses will appear here once submitted or published.'
                                : 'Adjust your search term or status filter to see more listings.'
                            }
                          />
                        ) : (
                          <div className="divide-y divide-slate-900/10 dark:divide-white/10">
                            {filteredOverviewBusinesses.map((biz) => {
                              const bizRating = computeVerifiedRatingSummary(reviews, biz.id);
                              const bizEnqCount = enquiries.filter((e) => e.businessId === biz.id).length;
                              return (
                                <div
                                  key={biz.id}
                                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                        {biz.nameEn}
                                      </p>
                                      <StatusIndicator
                                        tone={
                                          biz.status === 'approved'
                                            ? 'success'
                                            : biz.status === 'pending'
                                              ? 'warning'
                                              : 'danger'
                                        }
                                        label={getStatusLabel(biz.status, lang)}
                                      />
                                      {biz.isFeatured && (
                                        <span className="text-[11px] font-medium text-teal-600 dark:text-teal-400">
                                          Featured
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                                      {biz.categorySlug.replace(/-/g, ' ')}
                                      {' · '}
                                      {bizEnqCount} {bizEnqCount === 1 ? 'enquiry' : 'enquiries'}
                                      {' · '}
                                      {bizRating.count} {bizRating.count === 1 ? 'review' : 'reviews'}
                                      {bizRating.average !== null ? ` (${bizRating.average}/5)` : ''}
                                    </p>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      setSelectedBizId(biz.id);
                                      setActiveTab('overview');
                                    }}
                                  >
                                    Manage
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </GlassCard>
                    </div>
                  )}

                  {activeTab === 'overview' && !isAllBusinessesView && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <GlassCard variant="dashboard" className="p-5 flex flex-col justify-between gap-1.5">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Listing Status</p>
                          <div className="pt-0.5">
                            {activeBiz ? (
                              <StatusIndicator
                                tone={
                                  activeBiz.status === 'approved'
                                    ? 'success'
                                    : activeBiz.status === 'pending'
                                      ? 'warning'
                                      : 'danger'
                                }
                                label={getStatusLabel(activeBiz.status, lang)}
                              />
                            ) : (
                              <StatusIndicator tone="neutral" label="No Business Selected" />
                            )}
                          </div>
                        </GlassCard>
                        <GlassCard variant="dashboard" className="p-5 flex flex-col justify-between gap-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Customer Enquiries</p>
                          <p className="text-lg font-semibold tabular-nums">
                            {!activeBiz || !portalMode.canViewEnquiries ? '—' : enquiries.length}
                          </p>
                        </GlassCard>
                        <GlassCard variant="dashboard" className="p-5 flex flex-col justify-between gap-1">
                          <p className="text-xs text-slate-500 dark:text-slate-400">Verified Reviews</p>
                          <p className="text-lg font-semibold tabular-nums">
                            {!activeBiz
                              ? '—'
                              : `${ratingSummary.count}${
                                  ratingSummary.average !== null ? ` (${ratingSummary.average}/5)` : ''
                                }`}
                          </p>
                        </GlassCard>
                      </div>

                      {activeBiz ? (
                        <>
                          <GlassCard variant="dashboard" className="p-6 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h1 className="text-lg sm:text-xl font-semibold">{activeBiz.nameEn}</h1>
                              <span className="text-xs font-medium text-teal-600 dark:text-teal-400 capitalize">
                                {activeBiz.categorySlug.replace(/-/g, ' ')}
                              </span>
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                              {activeBiz.descriptionEn}
                            </p>
                          </GlassCard>

                          <GlassCard variant="dashboard" className="p-6 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <h2 className="text-base font-semibold flex items-center gap-2">
                                <Star className="w-4 h-4 text-amber-500" />
                                Recent Verified Reviews
                              </h2>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setActiveTab('reviews')}
                              >
                                View All ({scopedApprovedReviews.length})
                              </Button>
                            </div>
                            {scopedApprovedReviews.length === 0 ? (
                              <p className="text-sm text-slate-500 dark:text-slate-400">
                                No approved reviews for this listing yet.
                              </p>
                            ) : (
                              <div className="space-y-3">
                                {scopedApprovedReviews.slice(0, 3).map((rev) => (
                                  <div
                                    key={rev.id}
                                    className="rounded-xl bg-[#f6f9f8] dark:bg-[#0d1b2a] border border-slate-900/8 dark:border-white/10 p-4 space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                                        {rev.authorName}
                                      </span>
                                      <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                                        {rev.rating}/5
                                      </span>
                                    </div>
                                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                      {rev.comment}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </GlassCard>
                        </>
                      ) : (
                        <GlassCard variant="dashboard" className="p-6">
                          <EmptyNotice
                            icon={Store}
                            title="No business selected"
                            description="Select an island business from the switcher to view and manage its details."
                          />
                        </GlassCard>
                      )}
                    </div>
                  )}

                  {/* ── Profile & Media Tab ──────────────────────────────────── */}
                  {activeTab === 'profile' && isApproved && (
                    <GlassCard variant="dashboard" className="p-5 sm:p-6 space-y-5">
                      <div className="space-y-1">
                        <h1 className="text-lg sm:text-xl font-semibold">Profile & Media</h1>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                          Manage contact details, media URLs, coordinates, and accommodation information.
                        </p>
                      </div>

                      {!activeBiz ? (
                        <EmptyNotice
                          icon={Store}
                          title="Select a business to edit its profile"
                          description={
                            isAdminMode
                              ? 'Choose any island listing from Business Context to edit its profile, media, or coordinates.'
                              : 'No business listing is currently selected.'
                          }
                        />
                      ) : (
                        <form noValidate onSubmit={handleUpdateBusiness} className="space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label htmlFor="prof-name-en" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Business Name (English) *
                              </label>
                              <FieldInput
                                id="prof-name-en"
                                value={nameEn}
                                onChange={(e) => setNameEn(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                                required
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor="prof-name-dv" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Business Name (Dhivehi)
                              </label>
                              <FieldInput
                                id="prof-name-dv"
                                dir="rtl"
                                lang="dv"
                                value={nameDv}
                                onChange={(e) => setNameDv(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label htmlFor="prof-category" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Category *
                              </label>
                              <FieldSelect
                                id="prof-category"
                                value={categorySlug}
                                onChange={(e) => setCategorySlug(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              >
                                {categories.map((c) => (
                                  <option key={c.id} value={c.slug}>
                                    {c.nameEn}
                                  </option>
                                ))}
                              </FieldSelect>
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor="prof-hours" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Opening Hours
                              </label>
                              <FieldInput
                                id="prof-hours"
                                value={openingHours}
                                onChange={(e) => setOpeningHours(e.target.value)}
                                placeholder="e.g. Sun–Thu 08:00–21:00"
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label htmlFor="prof-tagline" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Short Tagline
                              </label>
                              <FieldInput
                                id="prof-tagline"
                                value={taglineEn}
                                onChange={(e) => setTaglineEn(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor="prof-address" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Island Address / Road
                              </label>
                              <FieldInput
                                id="prof-address"
                                value={addressEn}
                                onChange={(e) => setAddressEn(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label htmlFor="prof-desc-en" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              Description (English) *
                            </label>
                            <FieldTextarea
                              id="prof-desc-en"
                              rows={4}
                              value={descriptionEn}
                              onChange={(e) => setDescriptionEn(e.target.value)}
                              disabled={!portalMode.canManageActiveBusiness}
                              required
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label htmlFor="prof-desc-dv" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              Description (Dhivehi)
                            </label>
                            <FieldTextarea
                              id="prof-desc-dv"
                              dir="rtl"
                              lang="dv"
                              rows={3}
                              value={descriptionDv}
                              onChange={(e) => setDescriptionDv(e.target.value)}
                              disabled={!portalMode.canManageActiveBusiness}
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div className="space-y-1.5">
                              <label htmlFor="prof-phone" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Telephone
                              </label>
                              <FieldInput
                                id="prof-phone"
                                type="tel"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor="prof-whatsapp" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                WhatsApp
                              </label>
                              <FieldInput
                                id="prof-whatsapp"
                                type="tel"
                                value={whatsapp}
                                onChange={(e) => setWhatsapp(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor="prof-email" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Business Email
                              </label>
                              <FieldInput
                                id="prof-email"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label htmlFor="prof-cover" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Cover Image URL
                              </label>
                              <FieldInput
                                id="prof-cover"
                                type="url"
                                value={coverImageUrl}
                                onChange={(e) => setCoverImageUrl(e.target.value)}
                                placeholder="https://..."
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor="prof-logo" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Logo Image URL
                              </label>
                              <FieldInput
                                id="prof-logo"
                                type="url"
                                value={logoUrl}
                                onChange={(e) => setLogoUrl(e.target.value)}
                                placeholder="https://..."
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label htmlFor="prof-gallery" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              Additional Photo URLs (one per line, max 8)
                            </label>
                            <FieldTextarea
                              id="prof-gallery"
                              rows={3}
                              value={galleryUrlsText}
                              onChange={(e) => setGalleryUrlsText(e.target.value)}
                              placeholder="https://example.com/photo-1.jpg"
                              disabled={!portalMode.canManageActiveBusiness}
                            />
                          </div>

                          {categorySlug === 'guesthouses' && (
                            <div className="space-y-1.5">
                              <label htmlFor="prof-accommodation" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Accommodation Details
                              </label>
                              <FieldTextarea
                                id="prof-accommodation"
                                rows={3}
                                value={accommodationDetails}
                                onChange={(e) => setAccommodationDetails(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label htmlFor="prof-lat" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Latitude *
                              </label>
                              <FieldInput
                                id="prof-lat"
                                type="number"
                                step="any"
                                value={latInput}
                                onChange={(e) => setLatInput(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor="prof-lng" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Longitude *
                              </label>
                              <FieldInput
                                id="prof-lng"
                                type="number"
                                step="any"
                                value={lngInput}
                                onChange={(e) => setLngInput(e.target.value)}
                                disabled={!portalMode.canManageActiveBusiness}
                              />
                            </div>
                          </div>

                          <FeedbackBanners errors={formErrors} successMessage={feedback} />

                          <Button type="submit" disabled={saving || !portalMode.canManageActiveBusiness}>
                            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {isReadOnlyPreview
                              ? 'Disabled in Preview'
                              : saving
                                ? 'Saving...'
                                : 'Save Changes'}
                          </Button>
                        </form>
                      )}
                    </GlassCard>
                  )}

                  {/* ── Products & Services Tab ──────────────────────────────── */}
                  {activeTab === 'products' && isApproved && (
                    <GlassCard variant="dashboard" className="p-5 sm:p-6 space-y-5">
                      <div className="space-y-1">
                        <h1 className="text-lg sm:text-xl font-semibold">Products & Services</h1>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                          Up to 20 products, packages, rentals, or services shown on the listing.
                        </p>
                      </div>

                      {!activeBiz ? (
                        <EmptyNotice
                          icon={Package}
                          title="Select a business to manage products"
                          description={
                            isAdminMode
                              ? 'Choose any island listing from Business Context to add or edit products and services.'
                              : 'No business listing is currently selected.'
                          }
                        />
                      ) : (
                        <>
                          {portalMode.canManageActiveBusiness && (
                            <form noValidate onSubmit={handleAddProduct} className="flex flex-col sm:flex-row gap-2">
                              <FieldInput
                                aria-label="New product or service"
                                value={newProductInput}
                                onChange={(e) => setNewProductInput(e.target.value)}
                                placeholder="e.g. Half-Day Bike Rental — MVR 150"
                                className="flex-1 min-w-0"
                              />
                              <Button
                                type="submit"
                                variant="secondary"
                                disabled={saving || products.length >= 20}
                              >
                                <Plus className="w-4 h-4" />
                                Add
                              </Button>
                            </form>
                          )}

                          {products.length === 0 ? (
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                              No products or services added yet.
                            </p>
                          ) : (
                            <ul className="divide-y divide-slate-900/10 dark:divide-white/10">
                              {products.map((item, idx) => (
                                <li
                                  key={`${item}-${idx}`}
                                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                                >
                                  <span className="min-w-0 break-words">{item}</span>
                                  {portalMode.canManageActiveBusiness && (
                                    <button
                                      type="button"
                                      aria-label={`Remove ${item}`}
                                      disabled={saving}
                                      onClick={() =>
                                        setProducts((prev) => prev.filter((_, i) => i !== idx))
                                      }
                                      className="text-rose-500 hover:text-rose-400 p-2 rounded-lg hover:bg-rose-500/10 cursor-pointer transition-colors disabled:opacity-40 shrink-0"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}

                          <form noValidate onSubmit={handleSaveProducts} className="space-y-4">
                            <FeedbackBanners errors={formErrors} successMessage={feedback} />
                            <Button type="submit" disabled={saving || !portalMode.canManageActiveBusiness}>
                              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                              {isReadOnlyPreview
                                ? 'Disabled in Preview'
                                : saving
                                  ? 'Saving...'
                                  : 'Save Products & Services'}
                            </Button>
                          </form>
                        </>
                      )}
                    </GlassCard>
                  )}

                  {/* ── Enquiries Tab ────────────────────────────────────────── */}
                  {activeTab === 'enquiries' && isApproved && (
                    <GlassCard variant="dashboard" className="p-5 sm:p-6 space-y-4">
                      <div className="space-y-1">
                        <h1 className="text-lg sm:text-xl font-semibold">
                          {isAllBusinessesView ? 'All Island Enquiries' : 'Customer Enquiries'}
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                          Track incoming messages and accommodation booking enquiries.
                        </p>
                      </div>

                      <FeedbackBanners errors={formErrors} successMessage={feedback} />

                      {!portalMode.canViewEnquiries ? (
                        <EmptyNotice
                          icon={Lock}
                          title="Private customer enquiries are protected"
                          description="In read-only preview mode, messages sent to business owners remain hidden."
                        />
                      ) : enquiriesLoading ? (
                        <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Loading enquiries...
                        </div>
                      ) : enquiriesError ? (
                        <FeedbackBanners errors={[enquiriesError]} successMessage={null} />
                      ) : enquiries.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          No customer enquiries received yet.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {enquiries.map((enq) => {
                            const isRowBusy = enquiryBusyId === enq.id;
                            const targetBizName = businessNameById.get(enq.businessId);
                            return (
                              <div
                                key={enq.id}
                                className="p-4 rounded-2xl bg-[#f6f9f8] dark:bg-[#0d1b2a] border border-slate-900/10 dark:border-white/10 space-y-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                  <span className="break-words">
                                    {enq.senderName} · {enq.senderContact}
                                    {isAllBusinessesView && targetBizName ? ` · ${targetBizName}` : ''}
                                  </span>
                                  <StatusIndicator
                                    tone={
                                      enq.status === 'new'
                                        ? 'info'
                                        : enq.status === 'replied'
                                          ? 'success'
                                          : 'neutral'
                                    }
                                    label={enq.status}
                                  />
                                </div>
                                <p className="text-sm font-semibold">{enq.subject}</p>
                                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                                  {enq.message}
                                </p>
                                {enq.checkInDate && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Check-in: {enq.checkInDate} · Guests: {enq.guests ?? 1}
                                  </p>
                                )}
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isReadOnlyPreview || isRowBusy || enq.status === 'replied'}
                                    onClick={() => handleEnquiryStatus(enq.id, 'replied')}
                                  >
                                    {isRowBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    Mark Replied
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={isReadOnlyPreview || isRowBusy || enq.status === 'archived'}
                                    onClick={() => handleEnquiryStatus(enq.id, 'archived')}
                                  >
                                    Archive
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </GlassCard>
                  )}

                  {/* ── Verified Reviews Tab ─────────────────────────────────── */}
                  {activeTab === 'reviews' && isApproved && (
                    <GlassCard variant="dashboard" className="p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-1">
                          <h1 className="text-lg sm:text-xl font-semibold">
                            {isAllBusinessesView ? 'All Verified Reviews' : 'Verified Reviews'}
                          </h1>
                          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                            Published community reviews linked to real listings.
                          </p>
                        </div>
                        {activeBiz && ratingSummary.average !== null && (
                          <span className="text-sm font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                            {ratingSummary.average}/5 ({ratingSummary.count})
                          </span>
                        )}
                      </div>

                      {scopedApprovedReviews.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          No approved reviews available yet.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {scopedApprovedReviews.map((rev) => {
                            const targetBizName = businessNameById.get(rev.targetId);
                            return (
                              <div
                                key={rev.id}
                                className="rounded-xl bg-[#f6f9f8] dark:bg-[#0d1b2a] border border-slate-900/10 dark:border-white/10 p-4 space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                                    {rev.authorName}
                                    {isAllBusinessesView && targetBizName ? ` · ${targetBizName}` : ''}
                                  </span>
                                  <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                                    {rev.rating}/5
                                  </span>
                                </div>
                                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                  {rev.comment}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </GlassCard>
                  )}

                  {/* ── Settings & Listing Promotion Tab ─────────────────────── */}
                  {activeTab === 'settings' && isApproved && (
                    <GlassCard variant="dashboard" className="p-5 sm:p-6 space-y-5">
                      <div className="space-y-1">
                        <h1 className="text-lg sm:text-xl font-semibold">Listing Settings</h1>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                          Approval status, featured placement, and account access details.
                        </p>
                      </div>

                      {!activeBiz ? (
                        <EmptyNotice
                          icon={Settings}
                          title="Select a business to manage settings"
                          description="Choose any listing from Business Context to change its approval status or featured promotion."
                        />
                      ) : portalMode.canModerateListing ? (
                        <form noValidate onSubmit={handleSaveModeration} className="space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label htmlFor="mod-status" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                Listing Status
                              </label>
                              <FieldSelect
                                id="mod-status"
                                value={moderationStatus}
                                onChange={(e) => setModerationStatus(e.target.value as ApprovalStatus)}
                              >
                                <option value="approved">Approved</option>
                                <option value="pending">Pending Review</option>
                                <option value="rejected">Rejected</option>
                                <option value="suspended">Suspended</option>
                              </FieldSelect>
                            </div>
                            <div className="space-y-1.5 flex flex-col justify-end">
                              <label className="inline-flex items-center gap-2.5 min-h-[42px] px-3.5 rounded-xl border border-slate-900/12 dark:border-white/14 bg-[#f6f9f8] dark:bg-[#0d1b2a] cursor-pointer text-sm">
                                <input
                                  type="checkbox"
                                  checked={moderationFeatured}
                                  onChange={(e) => setModerationFeatured(e.target.checked)}
                                  className="w-4 h-4 accent-teal-600"
                                />
                                <span>Featured on Marketplace</span>
                              </label>
                            </div>
                          </div>

                          <FeedbackBanners errors={formErrors} successMessage={feedback} />

                          <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {saving ? 'Saving...' : 'Update Listing Settings'}
                          </Button>
                        </form>
                      ) : (
                        <dl className="divide-y divide-slate-900/10 dark:divide-white/10 text-sm">
                          <div className="py-3 flex items-center justify-between gap-4">
                            <dt className="text-slate-500 dark:text-slate-400">Listing Status</dt>
                            <dd>
                              <StatusIndicator
                                tone={
                                  activeBiz.status === 'approved'
                                    ? 'success'
                                    : activeBiz.status === 'pending'
                                      ? 'warning'
                                      : 'danger'
                                }
                                label={getStatusLabel(activeBiz.status, lang)}
                              />
                            </dd>
                          </div>
                          <div className="py-3 flex items-center justify-between gap-4">
                            <dt className="text-slate-500 dark:text-slate-400">Featured Placement</dt>
                            <dd className="font-medium">{activeBiz.isFeatured ? 'Yes' : 'No'}</dd>
                          </div>
                          <div className="py-3 flex items-center justify-between gap-4">
                            <dt className="text-slate-500 dark:text-slate-400">Owner Account</dt>
                            <dd className="font-medium truncate">{currentUser.email}</dd>
                          </div>
                        </dl>
                      )}
                    </GlassCard>
                  )}
                </motion.div>
              </AnimatePresence>
            </>
          )}
        </main>
      </div>

      {partnersConfig?.showSection && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-10">
          <PartnersCarousel
            partners={partners}
            lang={lang}
            titleEn={partnersConfig.titleEn}
            titleDv={partnersConfig.titleDv}
            categoryFilter={partnersConfig.categoryFilter}
            speedSeconds={partnersConfig.speedSeconds}
            direction={partnersConfig.direction}
            pauseOnHover={partnersConfig.pauseOnHover}
            logoHeightPx={partnersConfig.logoHeightPx}
            logoMaxWidthPx={partnersConfig.logoMaxWidthPx}
            itemGapPx={partnersConfig.itemGapPx}
            stripPaddingPx={partnersConfig.stripPaddingPx}
          />
        </div>
      )}
    </div>
  );
}
