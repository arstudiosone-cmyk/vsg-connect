import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type {
  Language,
  MarqueeDirection,
  PartnerCategoryFilter,
  SitePartner,
} from '../types/vsg';
import {
  buildInfiniteMarqueeSequence,
  filterAndSortActivePartners,
  normalizePartnerCarouselSizing,
  pickLocalizedText,
  sanitizeExternalUrl,
  sanitizePartnerLogoUrl,
  sanitizePartnerRelationshipLabel,
} from '../utils/vsgLogic';

interface PartnersCarouselProps {
  partners: SitePartner[];
  lang: Language;
  titleEn: string;
  titleDv: string;
  categoryFilter: PartnerCategoryFilter;
  speedSeconds: number;
  direction: MarqueeDirection;
  pauseOnHover?: boolean;
  logoHeightPx?: number;
  logoMaxWidthPx?: number;
  itemGapPx?: number;
  stripPaddingPx?: number;
  isPreview?: boolean;
}

function wrapModulo(value: number, mod: number): number {
  if (!Number.isFinite(mod) || mod <= 0) return 0;
  return ((value % mod) + mod) % mod;
}

export function PartnersCarousel({
  partners,
  lang,
  titleEn,
  titleDv,
  categoryFilter,
  speedSeconds,
  direction,
  pauseOnHover = true,
  logoHeightPx,
  logoMaxWidthPx,
  itemGapPx,
  stripPaddingPx,
  isPreview = false,
}: PartnersCarouselProps) {
  const activePartners = useMemo(
    () =>
      filterAndSortActivePartners(partners, categoryFilter).filter((p) =>
        Boolean(sanitizePartnerLogoUrl(p.logo_url)),
      ),
    [partners, categoryFilter],
  );

  const hasAnyRelationshipLabel = useMemo(
    () => activePartners.some((p) => Boolean(sanitizePartnerRelationshipLabel(p.relationship_label))),
    [activePartners],
  );

  const halfSequence = useMemo(
    () => buildInfiniteMarqueeSequence(activePartners, 10),
    [activePartners],
  );

  const clampedSpeed = Math.min(60, Math.max(10, Number(speedSeconds) || 28));
  const sizing = useMemo(
    () =>
      normalizePartnerCarouselSizing({
        logoHeightPx,
        logoMaxWidthPx,
        itemGapPx,
        stripPaddingPx,
      }),
    [logoHeightPx, logoMaxWidthPx, itemGapPx, stripPaddingPx],
  );
  const heading = pickLocalizedText(lang, titleEn, titleDv) || 'Sponsors & Partners';

  const [userPaused, setUserPaused] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const firstHalfRef = useRef<HTMLDivElement | null>(null);
  const halfWidthRef = useRef<number>(0);
  const offsetRef = useRef<number>(0);
  const easingFromRef = useRef<number | null>(null);
  const easingDeltaRef = useRef<number>(0);
  const easingStartMsRef = useRef<number>(0);
  const dragActiveRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const dragStartOffsetRef = useRef<number>(0);
  const dragMovedRef = useRef<boolean>(false);
  const lastFrameMsRef = useRef<number | null>(null);

  const stepWidthPx = useMemo(
    () => Math.max(120, Math.round(sizing.logoMaxWidthPx + sizing.itemGapPx)),
    [sizing.itemGapPx, sizing.logoMaxWidthPx],
  );

  const applyTransform = useCallback((rawOffset: number) => {
    const half = halfWidthRef.current;
    const wrapped = half > 0 ? wrapModulo(rawOffset, half) : 0;
    offsetRef.current = wrapped;
    if (trackRef.current) {
      trackRef.current.style.transform = `translate3d(${-wrapped}px, 0, 0)`;
    }
  }, []);

  const measureHalfWidth = useCallback(() => {
    if (!firstHalfRef.current) return;
    const width = firstHalfRef.current.scrollWidth;
    if (width > 0) {
      halfWidthRef.current = width;
      applyTransform(offsetRef.current);
    }
  }, [applyTransform]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (activeIndex >= activePartners.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, activePartners.length]);

  useEffect(() => {
    measureHalfWidth();
    if (typeof ResizeObserver === 'undefined' || !firstHalfRef.current) return;
    const ro = new ResizeObserver(() => measureHalfWidth());
    ro.observe(firstHalfRef.current);
    return () => ro.disconnect();
  }, [measureHalfWidth, halfSequence.length, sizing]);

  // Smooth infinite requestAnimationFrame marquee loop (never snaps back or fights CSS keyframes)
  useEffect(() => {
    if (activePartners.length === 0) return;

    if (prefersReducedMotion) {
      if (trackRef.current) {
        trackRef.current.style.transform = '';
      }
      return;
    }

    let rafId = 0;
    const EASING_DURATION_MS = 380;

    const tick = (now: number) => {
      const prev = lastFrameMsRef.current ?? now;
      const dtSec = Math.min(0.05, Math.max(0, (now - prev) / 1000));
      lastFrameMsRef.current = now;

      const half = halfWidthRef.current;

      if (easingFromRef.current !== null && half > 0) {
        const elapsed = now - easingStartMsRef.current;
        const t = Math.min(1, elapsed / EASING_DURATION_MS);
        // Cubic ease-out
        const eased = 1 - Math.pow(1 - t, 3);
        applyTransform(easingFromRef.current + easingDeltaRef.current * eased);
        if (t >= 1) {
          easingFromRef.current = null;
          easingDeltaRef.current = 0;
        }
      } else if (!userPaused && !hoverPaused && !dragActiveRef.current && half > 0) {
        const velocityPxPerSec = half / clampedSpeed;
        const sign = direction === 'ltr' ? -1 : 1;
        applyTransform(offsetRef.current + sign * velocityPxPerSec * dtSec);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    lastFrameMsRef.current = null;
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastFrameMsRef.current = null;
    };
  }, [
    activePartners.length,
    applyTransform,
    clampedSpeed,
    direction,
    hoverPaused,
    prefersReducedMotion,
    userPaused,
  ]);

  const animateByDelta = useCallback(
    (deltaPx: number) => {
      if (prefersReducedMotion || halfWidthRef.current <= 0) return;
      easingFromRef.current = offsetRef.current;
      easingDeltaRef.current = deltaPx;
      easingStartMsRef.current = performance.now();
    },
    [prefersReducedMotion],
  );

  const stepSlide = useCallback(
    (delta: 1 | -1) => {
      if (activePartners.length === 0) return;
      const total = activePartners.length;
      setActiveIndex((prev) => (prev + delta + total) % total);
      animateByDelta(delta * stepWidthPx);
    },
    [activePartners.length, animateByDelta, stepWidthPx],
  );

  const jumpToSlide = useCallback(
    (index: number) => {
      if (activePartners.length === 0) return;
      const total = activePartners.length;
      const bounded = ((index % total) + total) % total;
      const deltaIdx = bounded - activeIndex;
      setActiveIndex(bounded);
      if (deltaIdx !== 0) {
        animateByDelta(deltaIdx * stepWidthPx);
      }
    },
    [activeIndex, activePartners.length, animateByDelta, stepWidthPx],
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (activePartners.length <= 1 || prefersReducedMotion) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    easingFromRef.current = null;
    dragActiveRef.current = true;
    dragStartXRef.current = e.clientX;
    dragStartOffsetRef.current = offsetRef.current;
    dragMovedRef.current = false;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback when pointer capture is unavailable
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragActiveRef.current) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 6) {
      dragMovedRef.current = true;
    }
    applyTransform(dragStartOffsetRef.current - dx);
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragActiveRef.current) return;
    const dx = e.clientX - dragStartXRef.current;
    dragActiveRef.current = false;
    setIsDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (Math.abs(dx) >= 48 && activePartners.length > 0) {
      const total = activePartners.length;
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      setActiveIndex((prev) => (prev + dir + total) % total);
    }
  };

  if (activePartners.length === 0) {
    if (!isPreview) return null;
    return (
      <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-900/15 dark:border-white/15 rounded-2xl">
        Add and enable at least one partner or sponsor logo to preview the live carousel.
      </div>
    );
  }

  const showControls = activePartners.length > 1;
  const activePartner = activePartners[activeIndex] ?? activePartners[0];

  const renderLogoNode = (partner: SitePartner, key: string, isDuplicate: boolean) => {
    const safeLogo = sanitizePartnerLogoUrl(partner.logo_url);
    if (!safeLogo) return null;
    const safeLink = sanitizeExternalUrl(partner.website_url);
    const relationshipLabel = sanitizePartnerRelationshipLabel(partner.relationship_label);

    const content = (
      <div className="flex flex-col items-center justify-end gap-1.5 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]">
        {relationshipLabel && (
          <span className="text-[10px] font-medium tracking-[0.06em] text-slate-500 dark:text-slate-400 leading-tight whitespace-nowrap text-center select-none">
            {relationshipLabel}
          </span>
        )}
        <img
          src={safeLogo}
          alt={isDuplicate ? '' : partner.name}
          loading="eager"
          decoding="async"
          draggable={false}
          onLoad={measureHalfWidth}
          className="partner-marquee-logo object-contain select-none"
        />
      </div>
    );

    const itemAlignClass = hasAnyRelationshipLabel ? 'items-end' : 'items-center';

    if (safeLink) {
      return (
        <a
          key={key}
          href={safeLink}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={isDuplicate ? undefined : `${partner.name} website`}
          aria-hidden={isDuplicate ? 'true' : undefined}
          tabIndex={isDuplicate ? -1 : 0}
          onClick={(e) => {
            if (dragMovedRef.current) {
              e.preventDefault();
              dragMovedRef.current = false;
            }
          }}
          className={`group partner-marquee-item inline-flex ${itemAlignClass} justify-center shrink-0 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/70 rounded-xl ${
            isDuplicate ? 'partner-marquee-duplicate' : ''
          }`}
        >
          {content}
        </a>
      );
    }

    return (
      <div
        key={key}
        aria-hidden={isDuplicate ? 'true' : undefined}
        className={`group partner-marquee-item inline-flex ${itemAlignClass} justify-center shrink-0 py-2 ${
          isDuplicate ? 'partner-marquee-duplicate' : ''
        }`}
      >
        {content}
      </div>
    );
  };

  const sectionStyle = {
    '--partner-logo-height': `${sizing.logoHeightPx}px`,
    '--partner-logo-max-width': `${sizing.logoMaxWidthPx}px`,
    '--partner-item-pad-x': `${Math.round(sizing.itemGapPx / 2)}px`,
    '--partner-strip-pad-y': `${sizing.stripPaddingPx}px`,
  } as CSSProperties;

  const sequenceAlignClass = hasAnyRelationshipLabel ? 'items-end' : 'items-center';

  return (
    <section
      aria-label={heading}
      aria-roledescription="carousel"
      style={sectionStyle}
      onKeyDown={(e) => {
        if (!showControls) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepSlide(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepSlide(1);
        }
      }}
      className={
        isPreview
          ? 'partner-marquee-section space-y-3 rounded-2xl glass-surface liquid-specular px-3 sm:px-4'
          : 'partner-marquee-section rounded-2xl sm:rounded-3xl glass-surface liquid-specular px-3 sm:px-5 space-y-2.5 sm:space-y-4'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-600 dark:text-slate-300">
          {heading}
        </p>

        {showControls && (
          <div className="inline-flex items-center gap-1 sm:gap-1.5 glass-control rounded-xl p-0.5 sm:p-1">
            <button
              type="button"
              onClick={() => stepSlide(-1)}
              aria-label={lang === 'dv' ? 'ކުރީގެ ބައިވެރިޔާ' : 'Previous slide'}
              className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setUserPaused((p) => !p)}
              disabled={prefersReducedMotion}
              aria-pressed={userPaused}
              aria-label={
                prefersReducedMotion
                  ? 'Autoplay paused for reduced motion preference'
                  : userPaused
                    ? 'Resume carousel autoplay'
                    : 'Pause carousel autoplay'
              }
              className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg inline-flex items-center justify-center text-teal-700 dark:text-teal-300 hover:bg-teal-500/12 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {userPaused || prefersReducedMotion ? (
                <Play className="w-3.5 h-3.5" />
              ) : (
                <Pause className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => stepSlide(1)}
              aria-label={lang === 'dv' ? 'ޖެހިގެން އޮތް ބައިވެރިޔާ' : 'Next slide'}
              className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/8 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Forced LTR wrapper ensures seamless infinite wrap works identically in EN and Dhivehi RTL.
          Edge fade mask sits on the static outer wrapper so iOS Safari never freezes or clips the moving track. */}
      <div
        dir="ltr"
        className={`partner-marquee-mask ${
          showControls && !prefersReducedMotion
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
        }`}
        onMouseEnter={() => {
          if (pauseOnHover) setHoverPaused(true);
        }}
        onMouseLeave={() => {
          if (pauseOnHover) setHoverPaused(false);
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        <div className="partner-marquee-viewport touch-pan-y select-none">
          <div ref={trackRef} className="partner-marquee-track">
            <div ref={firstHalfRef} className={`flex flex-nowrap ${sequenceAlignClass} shrink-0`}>
              {halfSequence.map((partner, idx) =>
                renderLogoNode(partner, `seq-a-${partner.id}-${idx}`, false),
              )}
            </div>
            <div
              className={`flex flex-nowrap ${sequenceAlignClass} shrink-0 partner-marquee-duplicate`}
              aria-hidden="true"
            >
              {halfSequence.map((partner, idx) =>
                renderLogoNode(partner, `seq-b-${partner.id}-${idx}`, true),
              )}
            </div>
          </div>
        </div>
      </div>

      {showControls && (
        <div className="flex items-center justify-center gap-2 pt-0.5">
          <div
            role="tablist"
            aria-label={lang === 'dv' ? 'ބައިވެރިންގެ ލިސްޓު' : 'Carousel slides'}
            className="inline-flex items-center gap-1.5"
          >
            {activePartners.slice(0, 12).map((partner, idx) => {
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={partner.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Slide ${idx + 1}: ${partner.name}`}
                  onClick={() => jumpToSlide(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    isCurrent
                      ? 'w-6 bg-teal-600 dark:bg-teal-400'
                      : 'w-1.5 bg-slate-400/50 dark:bg-slate-500/60 hover:bg-teal-500/70'
                  }`}
                />
              );
            })}
          </div>
          <span className="sr-only" aria-live="polite">
            {activePartner
              ? `Slide ${activeIndex + 1} of ${activePartners.length}: ${activePartner.name}`
              : ''}
          </span>
        </div>
      )}
    </section>
  );
}
