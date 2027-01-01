import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BedDouble,
  Bike,
  Bookmark,
  CarFront,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Send,
  Share2,
  Sprout,
  Star,
  Store,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { UI_COPY } from '../i18n/translations';
import { submitEnquiry } from '../services/firestoreService';
import type {
  AdvertisementItem,
  BusinessListing,
  CategoryItem,
  Language,
  MainSection,
  PageSectionConfig,
  ReviewSubmission,
} from '../types/vsg';
import {
  getOrderedSectionsForPage,
  mergePageConfigurationWithDefaults,
} from '../utils/aboutAndPageBuilder';
import { handleApiError } from '../utils/errorClassification';
import {
  computeVerifiedRatingSummary,
  filterBusinesses,
  formatCategorySlugLabel,
  formatTelephoneHref,
  formatWhatsAppUrl,
  pickLocalizedText,
  sanitizeExternalUrl,
} from '../utils/vsgLogic';
import { CustomEditorialSection } from './CustomEditorialSection';
import { ResilientImage } from './ResilientImage';
import {
  Button,
  FieldInput,
  FieldTextarea,
  GlassCard,
  ModalPortal,
  SectionHeader,
} from './ui/GlassPrimitives';
import { EditorialReveal } from './ui/ParallaxLayers';
import { TiltCard } from './ui/TiltCard';
import { PublicScrollDriftItem } from './public/PublicMotion';
import {
  PUBLIC_CROSSFADE_DURATION_S,
  PUBLIC_MOTION_EASE,
} from '../utils/publicMotion';

interface MarketplaceViewProps {
  lang: Language;
  categories: CategoryItem[];
  businesses: BusinessListing[];
  reviews: ReviewSubmission[];
  ads: AdvertisementItem[];
  selectedCategory: string;
  onSelectCategory: (slug: string) => void;
  savedBusinessIds: Set<string>;
  currentUser: { uid: string; displayName: string; email: string } | null;
  pageSections?: PageSectionConfig[];
  onNavigate?: (section: MainSection) => void;
  onRequireSignIn: () => void;
  onToggleSave: (business: BusinessListing) => Promise<void>;
  onOpenBusinessPortal: () => void;
  activeBusiness: BusinessListing | null;
  onSelectBusiness: (business: BusinessListing | null) => void;
}

const CATEGORY_ICON_MAP: Record<string, typeof Store> = {
  shops: Store,
  restaurants: Utensils,
  guesthouses: BedDouble,
  'local-products': Sprout,
  'bike-rentals': Bike,
  'buggy-services': CarFront,
  'other-services': Wrench,
};

export function MarketplaceView({
  lang,
  categories,
  businesses,
  reviews,
  ads,
  selectedCategory,
  onSelectCategory,
  savedBusinessIds,
  currentUser,
  pageSections,
  onNavigate,
  onRequireSignIn,
  onToggleSave,
  onOpenBusinessPortal,
  activeBusiness,
  onSelectBusiness,
}: MarketplaceViewProps) {
  const copy = UI_COPY[lang];
  const [searchQuery, setSearchQuery] = useState('');
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Enquiry state inside detail modal
  const [senderContact, setSenderContact] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [checkInDate, setCheckInDate] = useState('');
  const [guests, setGuests] = useState('2');
  const [enquiryStatus, setEnquiryStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [enquiryError, setEnquiryError] = useState<string | null>(null);

  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setEnquiryStatus('idle');
    setEnquiryError(null);
  }, [activeBusiness?.id]);

  useEffect(() => {
    if (!activeBusiness) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelectBusiness(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeBusiness, onSelectBusiness]);

  const filtered = filterBusinesses(businesses, {
    query: searchQuery,
    categorySlug: selectedCategory,
    onlyApproved: true,
  });

  const marketAd = ads.find((a) => a.isActive && a.placement === 'marketplace_top');

  const handleShare = async (biz: BusinessListing) => {
    const shareText = `${biz.nameEn} — Shaviyani Goidhoo (VSG Connect)`;
    try {
      if (navigator.share) {
        await navigator.share({ title: biz.nameEn, text: shareText, url: window.location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText} · ${window.location.href}`);
      }
      setShareFeedback(lang === 'dv' ? 'ލިންކް ކޮޕީކުރެވިއްޖެ' : 'Link copied to share');
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
      shareTimerRef.current = window.setTimeout(() => {
        setShareFeedback(null);
        shareTimerRef.current = null;
      }, 2500);
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleSendEnquiry = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBusiness || enquiryStatus === 'sending') return;
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (senderContact.trim().length < 3 || subject.trim().length < 2 || message.trim().length < 5) {
      setEnquiryStatus('error');
      setEnquiryError('Please provide your contact info, a subject, and a brief message.');
      return;
    }
    setEnquiryStatus('sending');
    setEnquiryError(null);
    try {
      await submitEnquiry({
        businessId: activeBusiness.id,
        businessName: activeBusiness.nameEn,
        businessOwnerUid: activeBusiness.ownerUid,
        senderUid: currentUser.uid,
        senderName: currentUser.displayName,
        senderContact: senderContact.trim(),
        subject: subject.trim(),
        message: message.trim(),
        checkInDate: activeBusiness.categorySlug === 'guesthouses' ? checkInDate : undefined,
        guests: activeBusiness.categorySlug === 'guesthouses' ? Number(guests) || 1 : undefined,
      });
      setEnquiryStatus('sent');
      setSubject('');
      setMessage('');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'marketplace.submitEnquiry',
        fallbackMessage: 'Unable to send enquiry right now. Please try again.',
      });
      setEnquiryStatus('error');
      setEnquiryError(userMessage);
    }
  };

  const orderedSections = useMemo(
    () =>
      getOrderedSectionsForPage(
        mergePageConfigurationWithDefaults('marketplace', pageSections),
      ),
    [pageSections],
  );

  const renderMarketplaceSection = (sec: PageSectionConfig) => {
    switch (sec.type) {
      case 'marketplace_header':
        return (
      <SectionHeader
        key={sec.id}
        title={lang === 'dv' ? 'ބާޒާރު' : 'Marketplace'}
        description={
          lang === 'dv'
            ? 'ރަށުގެ ވިޔަފާރިތަކާއި ޚިދުމަތްތައް.'
            : 'Local shops, cafés, stays, rentals & services.'
        }
        action={
          <Button variant="secondary" size="sm" onClick={onOpenBusinessPortal}>
            <Store className="w-4 h-4" />
            {copy.registerBusinessCta}
          </Button>
        }
      />
        );

      case 'marketplace_ad':
        if (!marketAd) return null;
        return (
        <EditorialReveal key={sec.id}>
          <GlassCard variant="solid" interactive className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {marketAd.sponsorName}
              </span>
              <p className="font-medium text-slate-900 dark:text-slate-100">
                {pickLocalizedText(lang, marketAd.titleEn, marketAd.titleDv)}
              </p>
            </div>
            {sanitizeExternalUrl(marketAd.targetUrl) && (
              <a
                href={sanitizeExternalUrl(marketAd.targetUrl)!}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1"
              >
                {lang === 'dv' ? 'އިތުރަށް ބަލާ' : 'Learn more'}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </GlassCard>
        </EditorialReveal>
        );

      case 'marketplace_directory':
        return (
          <div key={sec.id} className="space-y-5 sm:space-y-9">
      {/* Floating Liquid Glass Search & Filtering Dock */}
      <div className="glass-elevated liquid-specular rounded-2xl p-3 sm:p-5 space-y-2.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-teal-500 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <FieldInput
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label="Search marketplace listings"
              className="ps-10"
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            {filtered.length}{' '}
            {lang === 'dv' ? 'ލިސްޓިންގ' : filtered.length === 1 ? 'listing' : 'listings'}
          </p>
        </div>

        <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 sm:gap-2 -mx-1 px-1 pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className={`relative isolate px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedCategory === 'all'
                ? 'text-white'
                : 'glass-control text-slate-700 dark:text-slate-300 hover:border-teal-500/40'
            }`}
          >
            {selectedCategory === 'all' && (
              <motion.span
                layoutId="market-cat-pill"
                transition={{ duration: PUBLIC_CROSSFADE_DURATION_S + 0.08, ease: PUBLIC_MOTION_EASE }}
                className="absolute inset-0 rounded-xl bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] shadow-sm z-0"
              />
            )}
            <span className="relative z-10">{copy.allCategories}</span>
          </button>
          {categories
            .filter((c) => c.isActive)
            .map((cat) => {
              const Icon = CATEGORY_ICON_MAP[cat.slug] || Store;
              const isSelected = selectedCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.slug)}
                  className={`relative isolate px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'text-white'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:border-teal-500/40'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="market-cat-pill"
                      transition={{ duration: PUBLIC_CROSSFADE_DURATION_S + 0.08, ease: PUBLIC_MOTION_EASE }}
                      className="absolute inset-0 rounded-xl bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] shadow-sm z-0"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" />
                  <span className="relative z-10">{pickLocalizedText(lang, cat.nameEn, cat.nameDv)}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Results Grid or Authentic Empty State */}
      {filtered.length === 0 ? (
        <GlassCard variant="solid" className="p-6 sm:p-10 text-center space-y-3 sm:space-y-4">
          <Store className="w-7 h-7 sm:w-8 sm:h-8 text-teal-600/70 dark:text-teal-400/70 mx-auto" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'dv' ? 'މި ބައިގައި ވިޔަފާރިއެއް ނެތް' : 'No verified listings here yet'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {copy.noBusinessesYet}
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenBusinessPortal}>
            {copy.registerBusinessCta}
          </Button>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-6">
          {filtered.map((biz, idx) => {
            const rating = computeVerifiedRatingSummary(reviews, biz.id);
            const cat = categories.find((c) => c.slug === biz.categorySlug);
            const isSaved = savedBusinessIds.has(biz.id);

            return (
              <PublicScrollDriftItem key={biz.id} index={idx} intensity={0.65} className="h-full">
                <TiltCard className="h-full rounded-2xl" maxTiltDeg={3.5} hoverScale={1.02} hoverLiftPx={4}>
                <GlassCard
                  variant="dashboard"
                  interactive
                  className="h-full overflow-hidden flex flex-col justify-between group duration-300 hover:translate-y-0 hover:border-teal-600/40 dark:hover:border-teal-400/40 hover:shadow-[0_24px_48px_-20px_rgba(5,13,22,0.22),0_0_0_1px_rgba(13,148,136,0.12)] dark:hover:shadow-[0_28px_56px_-18px_rgba(0,0,0,0.86),0_0_28px_-12px_rgba(20,184,166,0.22)]"
                >
                  <div>
                    <div className="relative aspect-[4/3] w-full overflow-hidden">
                      <ResilientImage
                        src={biz.coverImageUrl}
                        alt={biz.nameEn}
                        className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:group-hover:scale-[1.05]"
                        fallbackLabel={biz.nameEn}
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-transparent pointer-events-none"
                      />
                    </div>
                    <div className="p-3.5 sm:p-5 space-y-2 sm:space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-teal-700 dark:text-teal-300">
                          {cat ? pickLocalizedText(lang, cat.nameEn, cat.nameDv) : formatCategorySlugLabel(biz.categorySlug)}
                        </span>
                        {rating.average !== null && (
                          <span className="inline-flex items-center gap-1 text-amber-500 font-mono tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-amber-500" />
                            {rating.average.toFixed(1)} ({rating.count})
                          </span>
                        )}
                      </div>
                      <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {pickLocalizedText(lang, biz.nameEn, biz.nameDv)}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {pickLocalizedText(lang, biz.taglineEn || biz.descriptionEn, biz.taglineDv || biz.descriptionDv)}
                      </p>
                    </div>
                  </div>

                  <div className="px-3.5 pb-3.5 sm:px-5 sm:pb-5 flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      onClick={() => {
                        setEnquiryStatus('idle');
                        setEnquiryError(null);
                        onSelectBusiness(biz);
                      }}
                    >
                      {copy.viewDetails}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={isSaved ? `Unsave ${biz.nameEn}` : `Save ${biz.nameEn}`}
                      onClick={() => (currentUser ? onToggleSave(biz) : onRequireSignIn())}
                    >
                      <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-teal-500 text-teal-500' : ''}`} />
                    </Button>
                  </div>
                </GlassCard>
                </TiltCard>
              </PublicScrollDriftItem>
            );
          })}
        </div>
      )}
          </div>
        );

      case 'custom_editorial':
        return (
          <CustomEditorialSection
            key={sec.id}
            section={sec}
            lang={lang}
            onNavigate={onNavigate}
          />
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5 sm:space-y-9 pb-8 sm:pb-14">
      {orderedSections.map((sec) => renderMarketplaceSection(sec))}

      {/* Business Detail & Enquiry Liquid Glass Modal */}
      <ModalPortal>
        <AnimatePresence>
          {activeBusiness && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={activeBusiness.nameEn}
              onClick={(e) => {
                if (e.target === e.currentTarget) onSelectBusiness(null);
              }}
              className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
            >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="glass-panel-strong liquid-specular w-full max-w-2xl max-h-[90svh] flex flex-col rounded-2xl sm:rounded-3xl overflow-hidden my-2 sm:my-4"
            >
              <div className="relative h-40 sm:h-64 shrink-0">
                <ResilientImage
                  src={activeBusiness.coverImageUrl}
                  alt={activeBusiness.nameEn}
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-slate-950/45 via-transparent to-transparent pointer-events-none"
                />
                <button
                  type="button"
                  aria-label="Close business details"
                  onClick={() => onSelectBusiness(null)}
                  className="absolute top-3 end-3 w-9 h-9 rounded-full bg-slate-950/75 text-white border border-white/20 flex items-center justify-center hover:bg-slate-950/90 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 flex-1 min-h-0 overflow-y-auto no-scrollbar">
                {(() => {
                  const activeCat = categories.find((c) => c.slug === activeBusiness.categorySlug);
                  const activeCatLabel = activeCat
                    ? pickLocalizedText(lang, activeCat.nameEn, activeCat.nameDv)
                    : formatCategorySlugLabel(activeBusiness.categorySlug);
                  const whatsappUrl = formatWhatsAppUrl(
                    activeBusiness.whatsapp,
                    `Hello ${activeBusiness.nameEn}, I found your listing on VSG Connect.`,
                  );
                  const telHref = formatTelephoneHref(activeBusiness.phone);
                  return (
                    <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-teal-600 dark:text-teal-400 font-medium">
                      {activeCatLabel}
                      {activeBusiness.openingHours ? ` · ${activeBusiness.openingHours}` : ''}
                    </p>
                    <h3 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
                      {pickLocalizedText(lang, activeBusiness.nameEn, activeBusiness.nameDv)}
                    </h3>
                    {activeBusiness.addressEn && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {pickLocalizedText(lang, activeBusiness.addressEn, activeBusiness.addressDv)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        currentUser ? onToggleSave(activeBusiness) : onRequireSignIn()
                      }
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${
                          savedBusinessIds.has(activeBusiness.id) ? 'fill-teal-500 text-teal-500' : ''
                        }`}
                      />
                      {savedBusinessIds.has(activeBusiness.id) ? copy.savedBusiness : copy.saveBusiness}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => handleShare(activeBusiness)}>
                      <Share2 className="w-3.5 h-3.5" />
                      {copy.shareLabel}
                    </Button>
                  </div>
                </div>

                {shareFeedback && (
                  <p className="text-xs text-teal-600 dark:text-teal-400">{shareFeedback}</p>
                )}

                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {pickLocalizedText(lang, activeBusiness.descriptionEn, activeBusiness.descriptionDv)}
                </p>

                {activeBusiness.productsServices && activeBusiness.productsServices.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {lang === 'dv' ? 'ލިބެންހުރި ޚިދުމަތްތަކާއި ތަކެތި' : 'Products & Services'}
                    </h4>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {activeBusiness.productsServices.join(' · ')}
                    </p>
                  </div>
                )}

                {activeBusiness.accommodationDetails && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-900/10 dark:border-white/10">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {lang === 'dv' ? 'ހުރުމުގެ މަޢުލޫމާތު' : 'Accommodation Information'}
                    </h4>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {activeBusiness.accommodationDetails}
                    </p>
                  </div>
                )}

                {/* Direct Verified Contact Links */}
                {(whatsappUrl || telHref) && (
                  <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-900/10 dark:border-white/10">
                    {whatsappUrl && (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    )}
                    {telHref && (
                      <a
                        href={telHref}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl glass-control text-slate-900 dark:text-white text-xs font-medium"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        {activeBusiness.phone}
                      </a>
                    )}
                  </div>
                )}

                {/* Enquiry & Booking Request Form */}
                <form
                  onSubmit={handleSendEnquiry}
                  className="space-y-3 pt-4 border-t border-slate-900/10 dark:border-white/10"
                >
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {copy.sendEnquiry}
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <FieldInput
                      placeholder={lang === 'dv' ? 'ގުޅޭނެ ނަންބަރު ނުވަތަ އީމެއިލް' : 'Your phone or email'}
                      value={senderContact}
                      onChange={(e) => setSenderContact(e.target.value)}
                      required
                    />
                    <FieldInput
                      placeholder={lang === 'dv' ? 'މައުޟޫޢު' : 'Subject (e.g. Room or Rental Enquiry)'}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      required
                    />
                  </div>

                  {activeBusiness.categorySlug === 'guesthouses' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FieldInput
                        type="date"
                        value={checkInDate}
                        onChange={(e) => setCheckInDate(e.target.value)}
                        aria-label="Preferred check-in date"
                      />
                      <FieldInput
                        type="number"
                        min={1}
                        max={30}
                        value={guests}
                        onChange={(e) => setGuests(e.target.value)}
                        placeholder="Guests"
                        aria-label="Number of guests"
                      />
                    </div>
                  )}

                  <FieldTextarea
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={lang === 'dv' ? 'ތަފްޞީލު ލިޔުއްވާ...' : 'Write your message or booking request...'}
                    required
                  />

                  {enquiryError && <p className="text-xs text-rose-500">{enquiryError}</p>}
                  {enquiryStatus === 'sent' && (
                    <p className="text-xs text-emerald-500">
                      {lang === 'dv'
                        ? 'ތިޔަ ފޮނުއްވި މެސެޖު ވިޔަފާރީގެ ވެރިފަރާތަށް ފޮނުވިއްޖެ.'
                        : 'Your enquiry has been delivered to the business owner.'}
                    </p>
                  )}

                  <Button type="submit" size="sm" disabled={enquiryStatus === 'sending'}>
                    <Send className="w-3.5 h-3.5" />
                    {enquiryStatus === 'sending' ? 'Sending...' : copy.sendEnquiry}
                  </Button>
                </form>
                    </>
                  );
                })()}
              </div>
            </motion.div>
          </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
}
