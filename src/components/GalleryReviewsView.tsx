import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Camera,
  Film,
  MessageSquarePlus,
  Star,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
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
import { PublicReveal } from './public/PublicMotion';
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
  { id: 'scenery', en: 'Scenery', dv: 'މަންޒަރު' },
  { id: 'culture', en: 'Culture', dv: 'ސަގާފަތް' },
  { id: 'food', en: 'Food', dv: 'ކާނާ' },
  { id: 'activities', en: 'Activities', dv: 'ހަރަކާތް' },
] as const;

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
    if (!showMediaModal && !showReviewModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMediaModal(false);
        setShowReviewModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showMediaModal, showReviewModal]);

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
      setMediaError('Enter a valid HTTPS URL.');
      return;
    }
    if (mediaTitleEn.trim().length < 2) {
      setMediaStatus('error');
      setMediaError('Title must be at least 2 characters.');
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
        fallbackMessage: 'Could not submit right now. Try again.',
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
      setReviewError('Choose a place or business.');
      return;
    }
    if (comment.trim().length < 5) {
      setReviewStatus('error');
      setReviewError('Enter at least 5 characters.');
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
        fallbackMessage: 'Could not submit review. Try again.',
      });
      setReviewStatus('error');
      setReviewError(userMessage);
    }
  };

  const orderedSections = useMemo(
    () =>
      getOrderedSectionsForPage(
        mergePageConfigurationWithDefaults('gallery', pageSections),
      ).filter((sec) => sec.type !== 'gallery_curated'),
    [pageSections],
  );

  const openMediaModal = () => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setMediaStatus('idle');
    setMediaError(null);
    setShowMediaModal(true);
  };

  const openReviewModal = () => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setReviewStatus('idle');
    setReviewError(null);
    setShowReviewModal(true);
  };

  const renderSection = (sec: PageSectionConfig) => {
    switch (sec.type) {
      case 'gallery_reviews':
        return (
          <section key={sec.id} className="space-y-3 sm:space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'dv' ? 'ރިވިއުތައް' : 'Verified Reviews'}
              </h2>
              {allowReviews && (
                <Button variant="secondary" size="sm" onClick={openReviewModal} className="self-start sm:self-auto">
                  <MessageSquarePlus className="w-4 h-4" />
                  {copy.submitReview}
                </Button>
              )}
            </div>

            {visibleReviews.length === 0 ? (
              <GlassCard variant="solid" className="p-5 sm:p-8 text-center">
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  {copy.noReviewsYet}
                </p>
              </GlassCard>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                {visibleReviews.map((rev, idx) => (
                  <PublicReveal key={rev.id} index={idx} yOffset={10}>
                    <GlassCard variant="dashboard" className="p-3.5 sm:p-5 space-y-2 sm:space-y-2.5 h-full">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="truncate">
                          {rev.targetName} · {rev.authorName}
                        </span>
                        <span className="inline-flex items-center gap-1 text-amber-500 font-mono tabular-nums shrink-0">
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

      case 'gallery_community':
        return (
          <section key={sec.id} className="space-y-3 sm:space-y-5">
            <div className="glass-panel-strong liquid-specular rounded-2xl p-3 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'dv' ? 'މުޖުތަމަޢުގެ ހިއްސާތައް' : 'Community Submissions'}
              </h2>
              <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-1.5 -mx-1 px-1 pb-0.5 sm:pb-0">
                {GALLERY_CATEGORIES.map((c) => {
                  const active = catFilter === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCatFilter(c.id)}
                      className={`relative px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              <GlassCard variant="solid" className="p-5 sm:p-8 text-center space-y-2.5 sm:space-y-3">
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  {copy.noGalleryYet}
                </p>
                {allowGallerySubmissions && (
                  <Button variant="secondary" size="sm" onClick={openMediaModal}>
                    <Camera className="w-4 h-4" />
                    {copy.submitPhotoOrVideo}
                  </Button>
                )}
              </GlassCard>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5">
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
                                Open video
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
                      <div className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="capitalize">{item.category} · {item.authorName}</span>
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
                          <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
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
    <div className="space-y-6 sm:space-y-10 pb-8 sm:pb-14">
      <SectionHeader
        title={lang === 'dv' ? 'މުޖުތަމަޢުގެ ޚިޔާލުތައް' : 'Community Reviews'}
        description={
          lang === 'dv'
            ? 'ށ. ގޮއިދޫގެ ތަންތަނާއި ވިޔަފާރިތަކާމެދު ރިވިއުތައް.'
            : 'Verified feedback on Sh. Goidhoo places and businesses.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {allowReviews && (
              <Button size="sm" onClick={openReviewModal}>
                <MessageSquarePlus className="w-4 h-4" />
                {copy.submitReview}
              </Button>
            )}
            {allowGallerySubmissions && (
              <Button variant="secondary" size="sm" onClick={openMediaModal}>
                <Camera className="w-4 h-4" />
                {copy.submitPhotoOrVideo}
              </Button>
            )}
          </div>
        }
      />

      {orderedSections.map((sec) => renderSection(sec))}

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
              className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-4"
            >
              <motion.form
                initial={{ opacity: 0, scale: 0.97, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleSubmitMedia}
                className="glass-panel-strong liquid-specular w-full max-w-lg max-h-[90svh] overflow-y-auto no-scrollbar rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4"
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
                  placeholder="ސުރުޚީ (ދިވެހި)"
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
                  placeholder="HTTPS URL"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  required
                />

                <FieldTextarea
                  rows={2}
                  placeholder="Short caption..."
                  value={mediaCaptionEn}
                  onChange={(e) => setMediaCaptionEn(e.target.value)}
                />

                {mediaError && <p className="text-xs text-rose-500">{mediaError}</p>}
                {mediaStatus === 'done' && (
                  <p className="text-xs text-emerald-500">Submitted for approval.</p>
                )}

                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setShowMediaModal(false)}>
                    Close
                  </Button>
                  <Button type="submit" size="sm" disabled={mediaStatus === 'saving'}>
                    {mediaStatus === 'saving' ? 'Submitting...' : 'Submit'}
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
              className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-2.5 sm:p-4"
            >
              <motion.form
                initial={{ opacity: 0, scale: 0.97, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleSubmitReview}
                className="glass-panel-strong liquid-specular w-full max-w-lg max-h-[90svh] overflow-y-auto no-scrollbar rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4"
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
                    <option value="place">Island Place</option>
                    <option value="business" disabled={approvedBusinesses.length === 0}>
                      Business ({approvedBusinesses.length})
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
                  placeholder="Share your experience..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  required
                />

                {reviewError && <p className="text-xs text-rose-500">{reviewError}</p>}
                {reviewStatus === 'done' && (
                  <p className="text-xs text-emerald-500">Submitted for approval.</p>
                )}

                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setShowReviewModal(false)}>
                    Close
                  </Button>
                  <Button type="submit" size="sm" disabled={reviewStatus === 'saving'}>
                    {reviewStatus === 'saving' ? 'Submitting...' : 'Submit'}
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
