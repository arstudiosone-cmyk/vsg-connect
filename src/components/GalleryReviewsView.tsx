import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Maximize2,
  MessageSquarePlus,
  Star,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AUTHENTIC_IMAGES,
  DEFAULT_GOIDHOO_PHOTO_CREDIT,
} from '../data/goidhooAuthentic';
import { UI_COPY } from '../i18n/translations';
import { submitGalleryItem, submitReviewItem } from '../services/firestoreService';
import type {
  BusinessListing,
  GallerySubmission,
  IslandPlace,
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
  formatApprovalStatusLabel,
  pickLocalizedText,
  sanitizeExternalUrl,
} from '../utils/vsgLogic';
import { CustomEditorialSection } from './CustomEditorialSection';
import { ResilientImage } from './ResilientImage';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  ModalPortal,
  SectionHeader,
  StatusIndicator,
} from './ui/GlassPrimitives';
import { TiltCard } from './ui/TiltCard';
import {
  PublicMediaAperture,
  PublicReveal,
  PublicScrollDriftItem,
} from './public/PublicMotion';
import {
  PUBLIC_CROSSFADE_DURATION_S,
  PUBLIC_MOTION_EASE,
} from '../utils/publicMotion';

interface GalleryReviewsViewProps {
  lang: Language;
  galleryItems: GallerySubmission[];
  reviews: ReviewSubmission[];
  places: IslandPlace[];
  businesses: BusinessListing[];
  allowGallerySubmissions: boolean;
  allowReviews: boolean;
  currentUser: { uid: string; displayName: string; email: string } | null;
  pageSections?: PageSectionConfig[];
  onNavigate?: (section: MainSection) => void;
  onRequireSignIn: () => void;
  onRefreshCommunity: () => Promise<void>;
}

const GALLERY_CATEGORIES = [
  { id: 'all', en: 'All', dv: 'ހުރިހާ' },
  { id: 'scenery', en: 'Scenery', dv: 'ޤުދުރަތީ މަންޒަރު' },
  { id: 'culture', en: 'Culture', dv: 'ސަގާފަތް' },
  { id: 'food', en: 'Food', dv: 'ކާނާ' },
  { id: 'activities', en: 'Activities', dv: 'ހަރަކާތްތައް' },
] as const;

const CURATED_GOIDHOO_GALLERY = [
  {
    src: AUTHENTIC_IMAGES.heroAerial,
    title: 'Shaviyani Goidhoo Aerial Overview',
    cat: 'Aerial',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
    featured: true,
  },
  {
    src: AUTHENTIC_IMAGES.harbourJetty,
    title: 'Sh. Goidhoo Harbour & Waterfront',
    cat: 'Harbour',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
  {
    src: AUTHENTIC_IMAGES.agricultureFarms,
    title: 'Goidhoo Agricultural Plantations',
    cat: 'Farming',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
  {
    src: AUTHENTIC_IMAGES.reefLagoon,
    title: 'Lagoon & Reef Shoreline',
    cat: 'Nature',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
  {
    src: AUTHENTIC_IMAGES.kulhiMangrove,
    title: 'Goidhoo Kulhi Mangrove Pond',
    cat: 'Ecology',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
  {
    src: AUTHENTIC_IMAGES.boduMagu,
    title: 'Bodu Magu & Village Centre',
    cat: 'Heritage',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
  {
    src: AUTHENTIC_IMAGES.beachJoali,
    title: 'Coastal Shade & Joalis by the Beach',
    cat: 'Island Life',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
  {
    src: AUTHENTIC_IMAGES.schoolTown,
    title: 'Sh. Goidhoo School & Town Grid',
    cat: 'Community',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
  {
    src: AUTHENTIC_IMAGES.coastlinePanorama,
    title: 'Goidhoo Shoreline',
    alt: 'Coastal view of Shaviyani Goidhoo shoreline',
    cat: 'Coastline',
    credit: DEFAULT_GOIDHOO_PHOTO_CREDIT,
  },
];

export function GalleryReviewsView({
  lang,
  galleryItems,
  reviews,
  places,
  businesses,
  allowGallerySubmissions,
  allowReviews,
  currentUser,
  pageSections,
  onNavigate,
  onRequireSignIn,
  onRefreshCommunity,
}: GalleryReviewsViewProps) {
  const copy = UI_COPY[lang];
  const [catFilter, setCatFilter] = useState<'all' | 'scenery' | 'culture' | 'food' | 'activities'>('all');
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Media submission form
  const [mediaTitleEn, setMediaTitleEn] = useState('');
  const [mediaTitleDv, setMediaTitleDv] = useState('');
  const [mediaCaptionEn, setMediaCaptionEn] = useState('');
  const [mediaCategory, setMediaCategory] = useState<'scenery' | 'culture' | 'food' | 'activities'>('scenery');
  const [mediaType, setMediaType] = useState<'photo' | 'video'>('photo');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaStatus, setMediaStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Review submission form
  const [targetType, setTargetType] = useState<'place' | 'business'>('place');
  const [targetId, setTargetId] = useState(places[0]?.id ?? '');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewStatus, setReviewStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!showMediaModal && !showReviewModal && lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMediaModal(false);
        setShowReviewModal(false);
        setLightboxIndex(null);
      }
      if (lightboxIndex !== null) {
        if (e.key === 'ArrowRight') {
          setLightboxIndex((prev) =>
            prev === null ? null : (prev + 1) % CURATED_GOIDHOO_GALLERY.length,
          );
        } else if (e.key === 'ArrowLeft') {
          setLightboxIndex((prev) =>
            prev === null
              ? null
              : (prev - 1 + CURATED_GOIDHOO_GALLERY.length) % CURATED_GOIDHOO_GALLERY.length,
          );
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showMediaModal, showReviewModal, lightboxIndex]);

  const visibleGallery = galleryItems.filter((item) => {
    if (item.status !== 'approved' && item.authorUid !== currentUser?.uid) return false;
    if (catFilter !== 'all' && item.category !== catFilter) return false;
    return true;
  });

  const visibleReviews = reviews.filter(
    (rev) => rev.status === 'approved' || rev.authorUid === currentUser?.uid,
  );

  const approvedBusinesses = businesses.filter((b) => b.status === 'approved');
  const targetOptions = useMemo(
    () =>
      targetType === 'place'
        ? places.map((p) => ({ id: p.id, name: pickLocalizedText(lang, p.nameEn, p.nameDv) }))
        : approvedBusinesses.map((b) => ({ id: b.id, name: pickLocalizedText(lang, b.nameEn, b.nameDv) })),
    [approvedBusinesses, lang, places, targetType],
  );

  useEffect(() => {
    if (targetOptions.length === 0) return;
    if (!targetOptions.some((opt) => opt.id === targetId)) {
      setTargetId(targetOptions[0].id);
    }
  }, [targetId, targetOptions]);

  const handleSubmitMedia = async (e: FormEvent) => {
    e.preventDefault();
    if (mediaStatus === 'saving') return;
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    const cleanUrl = sanitizeExternalUrl(mediaUrl);
    if (!cleanUrl) {
      setMediaStatus('error');
      setMediaError('Please provide a valid https:// or relative media URL.');
      return;
    }
    if (mediaTitleEn.trim().length < 2) {
      setMediaStatus('error');
      setMediaError('Please enter a title of at least 2 characters.');
      return;
    }
    setMediaStatus('saving');
    setMediaError(null);
    try {
      await submitGalleryItem({
        authorUid: currentUser.uid,
        authorName: currentUser.displayName,
        titleEn: mediaTitleEn.trim(),
        titleDv: mediaTitleDv.trim(),
        captionEn: mediaCaptionEn.trim(),
        category: mediaCategory,
        mediaType,
        mediaUrl: cleanUrl,
      });
      setMediaStatus('done');
      setMediaTitleEn('');
      setMediaTitleDv('');
      setMediaCaptionEn('');
      setMediaUrl('');
      await onRefreshCommunity();
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'gallery.submitMedia',
        fallbackMessage: 'Could not submit media right now. Please try again.',
      });
      setMediaStatus('error');
      setMediaError(userMessage);
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (reviewStatus === 'saving') return;
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    const selectedTarget = targetOptions.find((t) => t.id === targetId) ?? targetOptions[0];
    if (!selectedTarget) {
      setReviewStatus('error');
      setReviewError('Please choose an island place or verified business to review.');
      return;
    }
    if (comment.trim().length < 5) {
      setReviewStatus('error');
      setReviewError('Please share at least 5 characters in your review.');
      return;
    }
    setReviewStatus('saving');
    setReviewError(null);
    try {
      await submitReviewItem({
        targetType,
        targetId: selectedTarget.id,
        targetName: selectedTarget.name,
        authorUid: currentUser.uid,
        authorName: currentUser.displayName,
        rating,
        comment: comment.trim(),
      });
      setReviewStatus('done');
      setComment('');
      await onRefreshCommunity();
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'gallery.submitReview',
        fallbackMessage: 'Could not submit review right now. Please try again.',
      });
      setReviewStatus('error');
      setReviewError(userMessage);
    }
  };

  const activePhoto = lightboxIndex !== null ? CURATED_GOIDHOO_GALLERY[lightboxIndex] : null;
  const orderedSections = useMemo(
    () =>
      getOrderedSectionsForPage(
        mergePageConfigurationWithDefaults('gallery', pageSections),
      ),
    [pageSections],
  );

  const renderGallerySection = (sec: PageSectionConfig) => {
    switch (sec.type) {
      case 'gallery_curated':
        return (
      /* Immersive Editorial Photography Showcase */
      <section key={sec.id} className="space-y-6">
        <SectionHeader
          kicker={lang === 'dv' ? 'ށ. ގޮއިދޫގެ މަންޒަރުތައް' : 'Authentic Shaviyani Goidhoo'}
          title={lang === 'dv' ? 'ރަށުގެ ޙަޤީޤީ ފޮޓޯއާއި ޚިޔާލުތައް' : 'Gallery & Community Reviews'}
          description={
            lang === 'dv'
              ? 'ރަށުގެ ޤުދުރަތީ ރީތިކަމާއި، ދަނޑުވެރިކަމާއި، ސަގާފަތުގެ ފޮޓޯތައް. ޢާންމުކުރެވޭނީ އެޑްމިން ބެލުމަށްފަހު.'
              : 'Curated Shaviyani Goidhoo photography, farming life, shoreline scenery, and verified community reviews.'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              {allowGallerySubmissions && (
                <Button
                  size="sm"
                  onClick={() => {
                    if (!currentUser) {
                      onRequireSignIn();
                      return;
                    }
                    setMediaStatus('idle');
                    setMediaError(null);
                    setShowMediaModal(true);
                  }}
                >
                  <Camera className="w-4 h-4" />
                  {copy.submitPhotoOrVideo}
                </Button>
              )}
              {allowReviews && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (!currentUser) {
                      onRequireSignIn();
                      return;
                    }
                    setReviewStatus('idle');
                    setReviewError(null);
                    setShowReviewModal(true);
                  }}
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  {copy.submitReview}
                </Button>
              )}
            </div>
          }
        />

        {/* Bento Photography Grid with Parallax Hero Card & Lightbox Trigger */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {CURATED_GOIDHOO_GALLERY.map((photo, idx) => {
            const isHeroTile = Boolean(photo.featured);
            const isWideClosingTile =
              idx === CURATED_GOIDHOO_GALLERY.length - 1 &&
              (CURATED_GOIDHOO_GALLERY.length - 5) % 4 === 3;
            return (
              <PublicScrollDriftItem
                key={photo.title}
                index={idx}
                intensity={isHeroTile ? 0.35 : 0.6}
                className={
                  isHeroTile
                    ? 'sm:col-span-2 lg:col-span-2 lg:row-span-2'
                    : isWideClosingTile
                      ? 'sm:col-span-2 lg:col-span-2'
                      : ''
                }
              >
                <TiltCard className="h-full rounded-2xl" maxTiltDeg={3.0}>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  className="w-full h-full text-start glass-dashboard rounded-2xl overflow-hidden group hover:border-teal-500/35 transition-[border-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer flex flex-col"
                >
                  <PublicMediaAperture
                    depth={isHeroTile ? 14 : 9}
                    className={`w-full ${
                      isHeroTile
                        ? 'h-60 sm:h-72 lg:h-full lg:min-h-[420px] flex-1'
                        : isWideClosingTile
                          ? 'h-52 lg:h-48'
                          : 'h-48'
                    }`}
                  >
                    <ResilientImage
                      src={photo.src}
                      alt={photo.alt ?? photo.title}
                      className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover:scale-[1.035]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-slate-950/32 via-transparent to-transparent pointer-events-none"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-3 end-3 w-8 h-8 rounded-full bg-slate-950/55 backdrop-blur-md text-white border border-white/20 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </span>
                  </PublicMediaAperture>
                  <div className="px-4 py-2 border-y border-slate-900/8 dark:border-white/8 text-[10.5px] leading-snug text-slate-500 dark:text-slate-400 shrink-0 min-w-0">
                    <span dir="ltr" className="ltr-isolate block truncate">
                      {lang === 'dv' ? 'ފޮޓޯ: ' : 'Photo: '}
                      {photo.credit}
                    </span>
                  </div>
                  <div className="p-4 w-full shrink-0">
                    <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">{photo.cat}</p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 line-clamp-1">
                      {photo.title}
                    </p>
                  </div>
                </button>
                </TiltCard>
              </PublicScrollDriftItem>
            );
          })}
        </div>
      </section>
        );

      case 'gallery_community':
        return (
      /* Community Gallery Submissions */
      <section key={sec.id} className="space-y-6">
        <div className="glass-panel-strong liquid-specular rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'dv' ? 'މުޖުތަމަޢުގެ ފޮޓޯއާއި ވީޑިއޯ' : 'Community Photo & Video Submissions'}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {GALLERY_CATEGORIES.map((c) => {
              const active = catFilter === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(c.id)}
                  className={`relative px-3.5 py-2 min-h-[36px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:border-teal-500/40'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="gallery-cat-pill"
                      transition={{ duration: PUBLIC_CROSSFADE_DURATION_S + 0.08, ease: PUBLIC_MOTION_EASE }}
                      className="absolute inset-0 rounded-xl bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] shadow-sm -z-10"
                    />
                  )}
                  {lang === 'dv' ? c.dv : c.en}
                </button>
              );
            })}
          </div>
        </div>

        {visibleGallery.length === 0 ? (
          <GlassCard variant="solid" className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
              {copy.noGalleryYet}
            </p>
            {allowGallerySubmissions && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!currentUser) {
                    onRequireSignIn();
                    return;
                  }
                  setMediaStatus('idle');
                  setMediaError(null);
                  setShowMediaModal(true);
                }}
              >
                {copy.submitPhotoOrVideo}
              </Button>
            )}
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleGallery.map((item, idx) => (
              <PublicReveal key={item.id} index={idx} yOffset={12}>
              <GlassCard variant="dashboard" interactive className="overflow-hidden group h-full">
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950">
                  {item.mediaType === 'video' ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
                      <Film className="w-8 h-8 text-teal-400" />
                      {sanitizeExternalUrl(item.mediaUrl) && (
                        <a
                          href={sanitizeExternalUrl(item.mediaUrl)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-teal-400 hover:underline"
                        >
                          Open submitted video
                        </a>
                      )}
                    </div>
                  ) : (
                    <>
                      <ResilientImage
                        src={item.mediaUrl}
                        alt={item.titleEn}
                        className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-slate-950/28 via-transparent to-transparent pointer-events-none"
                      />
                    </>
                  )}
                </div>
                <div className="px-4 py-2 border-b border-slate-900/8 dark:border-white/8 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {lang === 'dv' ? 'ފޮޓޯ: ' : 'Photo: '}
                  {item.authorName}
                </div>
                <div className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">{item.category}</span>
                    {item.status !== 'approved' && (
                      <StatusIndicator
                        tone={item.status === 'pending' ? 'warning' : 'danger'}
                        label={formatApprovalStatusLabel(item.status, lang)}
                      />
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {pickLocalizedText(lang, item.titleEn, item.titleDv)}
                  </h3>
                  {item.captionEn && (
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {pickLocalizedText(lang, item.captionEn, item.captionDv)}
                    </p>
                  )}
                </div>
              </GlassCard>
              </PublicReveal>
            ))}
          </div>
        )}
      </section>
        );

      case 'gallery_reviews':
        return (
      /* Verified Reviews */
      <section key={sec.id} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'dv' ? 'މުޖުތަމަޢުގެ ރިވިއުތައް' : 'Verified Community Reviews'}
          </h2>
          {allowReviews && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (!currentUser) {
                  onRequireSignIn();
                  return;
                }
                setReviewStatus('idle');
                setReviewError(null);
                setShowReviewModal(true);
              }}
            >
              {copy.submitReview}
            </Button>
          )}
        </div>

        {visibleReviews.length === 0 ? (
          <GlassCard variant="solid" className="p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
              {copy.noReviewsYet}
            </p>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleReviews.map((rev, idx) => (
              <PublicReveal key={rev.id} index={idx} yOffset={10}>
              <GlassCard variant="dashboard" className="p-5 space-y-2.5 h-full">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {rev.targetName} · {rev.authorName}
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-500 font-mono tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-500" />
                    {rev.rating}/5
                  </span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {rev.comment}
                </p>
                {rev.status !== 'approved' && (
                  <StatusIndicator
                    tone={rev.status === 'pending' ? 'warning' : 'danger'}
                    label={formatApprovalStatusLabel(rev.status, lang)}
                  />
                )}
              </GlassCard>
              </PublicReveal>
            ))}
          </div>
        )}
      </section>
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
    <div className="space-y-14 pb-14">
      {orderedSections.map((sec) => renderGallerySection(sec))}

      {/* Fullscreen Liquid Glass Photo Lightbox */}
      <ModalPortal>
        <AnimatePresence>
          {activePhoto && lightboxIndex !== null && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={activePhoto.title}
              onClick={(e) => {
                if (e.target === e.currentTarget) setLightboxIndex(null);
              }}
              className="fixed inset-0 z-[80] bg-slate-950/82 backdrop-blur-xl flex items-center justify-center p-4"
            >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="glass-panel-hero liquid-specular w-full max-w-4xl rounded-3xl overflow-hidden"
            >
              <div className="relative bg-slate-950 aspect-[16/10] max-h-[68vh] w-full overflow-hidden">
                <ResilientImage
                  src={activePhoto.src}
                  alt={activePhoto.title}
                  loading="eager"
                  className="w-full h-full object-contain"
                />
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() =>
                    setLightboxIndex(
                      (lightboxIndex - 1 + CURATED_GOIDHOO_GALLERY.length) %
                        CURATED_GOIDHOO_GALLERY.length,
                    )
                  }
                  className="absolute start-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-950/75 text-white border border-white/20 flex items-center justify-center hover:bg-slate-950/90 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() =>
                    setLightboxIndex((lightboxIndex + 1) % CURATED_GOIDHOO_GALLERY.length)
                  }
                  className="absolute end-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-950/75 text-white border border-white/20 flex items-center justify-center hover:bg-slate-950/90 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Close photo lightbox"
                  onClick={() => setLightboxIndex(null)}
                  className="absolute top-3 end-3 w-10 h-10 rounded-full bg-slate-950/75 text-white border border-white/20 flex items-center justify-center hover:bg-slate-950/90 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-white">
                <div>
                  <p className="text-xs font-medium text-teal-300">{activePhoto.cat}</p>
                  <h3 className="text-base sm:text-lg font-semibold">{activePhoto.title}</h3>
                </div>
                <p dir="ltr" className="text-xs text-slate-300 ltr-isolate">
                  {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                  {activePhoto.credit}
                </p>
              </div>
            </motion.div>
          </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* Media Submission Modal */}
      <ModalPortal>
        <AnimatePresence>
          {showMediaModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label="Submit Photo or Video"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowMediaModal(false);
              }}
              className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-4"
            >
            <motion.form
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleSubmitMedia}
              className="glass-panel-strong liquid-specular w-full max-w-lg max-h-[90svh] overflow-y-auto no-scrollbar rounded-3xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {copy.submitPhotoOrVideo}
                </h3>
                <button
                  type="button"
                  aria-label="Close media modal"
                  onClick={() => setShowMediaModal(false)}
                  className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <FieldInput
                placeholder="Title (English)"
                value={mediaTitleEn}
                onChange={(e) => setMediaTitleEn(e.target.value)}
                required
              />
              <FieldInput
                dir="rtl"
                lang="dv"
                placeholder="ސުރުޚީ (ދިވެހި - އިޚްތިޔާރީ)"
                value={mediaTitleDv}
                onChange={(e) => setMediaTitleDv(e.target.value)}
              />

              <div className="grid grid-cols-2 gap-3">
                <FieldSelect
                  value={mediaCategory}
                  onChange={(e) =>
                    setMediaCategory(e.target.value as 'scenery' | 'culture' | 'food' | 'activities')
                  }
                >
                  <option value="scenery">Scenery</option>
                  <option value="culture">Culture</option>
                  <option value="food">Food</option>
                  <option value="activities">Activities</option>
                </FieldSelect>
                <FieldSelect
                  value={mediaType}
                  onChange={(e) => setMediaType(e.target.value as 'photo' | 'video')}
                >
                  <option value="photo">Photo</option>
                  <option value="video">Video</option>
                </FieldSelect>
              </div>

              <FieldInput
                placeholder="Photo or Video HTTPS URL"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                required
              />

              <FieldTextarea
                rows={2}
                placeholder="Caption or story behind this moment..."
                value={mediaCaptionEn}
                onChange={(e) => setMediaCaptionEn(e.target.value)}
              />

              {mediaError && <p className="text-xs text-rose-500">{mediaError}</p>}
              {mediaStatus === 'done' && (
                <p className="text-xs text-emerald-500">
                  Submitted for Superadmin approval. It will appear publicly once verified.
                </p>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowMediaModal(false)}>
                  Close
                </Button>
                <Button type="submit" size="sm" disabled={mediaStatus === 'saving'}>
                  {mediaStatus === 'saving' ? 'Submitting...' : 'Submit for Approval'}
                </Button>
              </div>
            </motion.form>
          </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* Review Submission Modal */}
      <ModalPortal>
        <AnimatePresence>
          {showReviewModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label="Submit Review"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowReviewModal(false);
              }}
              className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-4"
            >
            <motion.form
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleSubmitReview}
              className="glass-panel-strong liquid-specular w-full max-w-lg max-h-[90svh] overflow-y-auto no-scrollbar rounded-3xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {copy.submitReview}
                </h3>
                <button
                  type="button"
                  aria-label="Close review modal"
                  onClick={() => setShowReviewModal(false)}
                  className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <FieldSelect
                  value={targetType}
                  onChange={(e) => {
                    const next = e.target.value as 'place' | 'business';
                    setTargetType(next);
                    const first = next === 'place' ? places[0]?.id : approvedBusinesses[0]?.id;
                    setTargetId(first ?? '');
                  }}
                >
                  <option value="place">Island Place / Attraction</option>
                  <option value="business" disabled={approvedBusinesses.length === 0}>
                    Verified Business ({approvedBusinesses.length})
                  </option>
                </FieldSelect>

                <FieldSelect
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5 Stars
                    </option>
                  ))}
                </FieldSelect>
              </div>

              <FieldSelect
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
              >
                {targetOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
                  </option>
                ))}
              </FieldSelect>

              <FieldTextarea
                rows={3}
                placeholder="Describe your real experience at this location or business..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                required
              />

              {reviewError && <p className="text-xs text-rose-500">{reviewError}</p>}
              {reviewStatus === 'done' && (
                <p className="text-xs text-emerald-500">
                  Review submitted for moderation. It will appear publicly once approved.
                </p>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowReviewModal(false)}>
                  Close
                </Button>
                <Button type="submit" size="sm" disabled={reviewStatus === 'saving'}>
                  {reviewStatus === 'saving' ? 'Submitting...' : 'Submit Review'}
                </Button>
              </div>
            </motion.form>
          </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
}
