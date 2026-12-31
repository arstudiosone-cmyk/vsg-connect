import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { cn } from '../../lib/utils';
import {
  PUBLIC_MASK_DURATION_S,
  PUBLIC_MOTION_EASE,
  PUBLIC_REVEAL_DURATION_S,
  computePublicStaggerDelay,
  resolveDriftProfile,
} from '../../utils/publicMotion';

function useViewportWidth(): number {
  const [width, setWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;
    const onResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setWidth(window.innerWidth);
      });
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return width;
}

interface PublicMaskedLineProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  immediate?: boolean;
}

/**
 * Editorial masked vertical line reveal inspired by Minimal Goods'
 * .header_text-wrap / .header_text-move (overflow-hidden slide reveal).
 * Animates transform & opacity only; zero layout shift.
 */
export function PublicMaskedLine({
  children,
  className,
  delay = 0,
  immediate = true,
}: PublicMaskedLineProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <span className={cn('block', className)}>{children}</span>;
  }

  return (
    <span className={cn('block overflow-hidden pb-[0.06em] -mb-[0.06em]', className)}>
      <motion.span
        className="block will-change-transform"
        initial={{ y: '105%', opacity: 0.01 }}
        {...(immediate
          ? { animate: { y: '0%', opacity: 1 } }
          : {
              whileInView: { y: '0%', opacity: 1 },
              viewport: { once: true, amount: 0.25 },
            })}
        transition={{
          duration: PUBLIC_MASK_DURATION_S,
          delay,
          ease: PUBLIC_MOTION_EASE,
        }}
      >
        {children}
      </motion.span>
    </span>
  );
}

interface PublicRevealProps {
  children: ReactNode;
  className?: string;
  index?: number;
  delay?: number;
  yOffset?: number;
}

/**
 * Public-only damped entrance reveal using transform & opacity only.
 * Mirrors Minimal Goods' restrained editorial cadence.
 */
export function PublicReveal({
  children,
  className,
  index,
  delay,
  yOffset = 16,
}: PublicRevealProps) {
  const prefersReduced = useReducedMotion();
  const computedDelay =
    delay !== undefined
      ? delay
      : index !== undefined
        ? computePublicStaggerDelay(index)
        : 0;

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{
        duration: PUBLIC_REVEAL_DURATION_S,
        delay: computedDelay,
        ease: PUBLIC_MOTION_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface PublicScrollDriftItemProps {
  children: ReactNode;
  /** Zero-based card index used to select one of the 3 damped scroll tracks */
  index: number;
  className?: string;
  /** Optional intensity multiplier (default 0.75 keeps grids crisp & aligned) */
  intensity?: number;
  /** Optional entrance reveal delay override */
  delay?: number;
}

/**
 * 3-track damped differential scroll parallax modeled on Minimal Goods'
 * .grid_item:nth-child(3n+1 / 3n+2 / 3n+3) ScrollTrigger scrub cadences.
 * Automatically disables vertical drift below 768px and under prefers-reduced-motion.
 */
export function PublicScrollDriftItem({
  children,
  index,
  className,
  intensity = 0.75,
  delay,
}: PublicScrollDriftItemProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = Boolean(useReducedMotion());
  const viewportWidth = useViewportWidth();
  const profile = resolveDriftProfile(index, viewportWidth, prefersReduced, intensity);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: profile.stiffness,
    damping: profile.damping,
    mass: profile.mass,
    restDelta: 0.001,
  });

  const driftY = useTransform(smoothProgress, [0, 1], profile.rangeY);
  const entranceDelay = delay ?? computePublicStaggerDelay(index);

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div ref={containerRef} className={className}>
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.08 }}
        transition={{
          duration: PUBLIC_REVEAL_DURATION_S,
          delay: entranceDelay,
          ease: PUBLIC_MOTION_EASE,
        }}
        className="h-full"
      >
        <motion.div
          style={profile.enabled ? { y: driftY } : undefined}
          className={cn('h-full', profile.enabled && 'will-change-transform')}
        >
          {children}
        </motion.div>
      </motion.div>
    </div>
  );
}

interface PublicMediaApertureProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** Subtle vertical scroll shift in px */
  depth?: number;
  /** Initial zoom that settles cleanly toward endScale as the media scrolls into view */
  startScale?: number;
  endScale?: number;
}

/**
 * Scroll-scrubbed aperture media settle inspired by Minimal Goods'
 * .sticky-circle_element scroll progression, preserving VSG Connect's exact
 * card dimensions, borders, and rounded corners (no extra scroll spacer).
 */
export function PublicMediaAperture({
  children,
  className,
  innerClassName,
  depth = 14,
  startScale = 1.07,
  endScale = 1.01,
}: PublicMediaApertureProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = Boolean(useReducedMotion());
  const viewportWidth = useViewportWidth();
  const enabled = !prefersReduced && viewportWidth >= 640;

  const { scrollYProgress } = useScroll({
    target: frameRef,
    offset: ['start end', 'end start'],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 130,
    damping: 26,
    mass: 0.5,
    restDelta: 0.001,
  });

  const y = useTransform(smoothProgress, [0, 1], [-depth, depth]);
  const scale = useTransform(smoothProgress, [0, 0.55, 1], [startScale, endScale, startScale * 0.99]);

  return (
    <div ref={frameRef} className={cn('relative overflow-hidden', className)}>
      <motion.div
        style={enabled ? { y, scale } : undefined}
        className={cn('absolute inset-0 will-change-transform', innerClassName)}
      >
        {children}
      </motion.div>
    </div>
  );
}

/**
 * Subtle scroll-linked reading hairline inside the sticky public header bottom border.
 * Uses scaleX transform only; zero height/layout impact and inherits VSG Connect accent tokens.
 */
export function PublicHeaderScrollProgress({ className }: { className?: string }) {
  const prefersReduced = Boolean(useReducedMotion());
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 200,
    damping: 32,
    mass: 0.35,
    restDelta: 0.001,
  });

  if (prefersReduced) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className={cn(
        'pointer-events-none absolute inset-x-4 bottom-0 h-[1.5px] origin-left rtl:origin-right rounded-full bg-teal-500/55 dark:bg-teal-400/55 will-change-transform motion-reduce:hidden',
        className,
      )}
    />
  );
}

/**
 * Subtle scroll-linked brand wordmark scale wrapper for the public sticky header only,
 * echoing Minimal Goods' .nav_logo scroll settle without altering header layout metrics.
 */
export function PublicHeaderBrandScale({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = Boolean(useReducedMotion());
  const { scrollY } = useScroll();
  const rawScale = useTransform(scrollY, [0, 280], [1, 0.965]);
  const scale = useSpring(rawScale, {
    stiffness: 180,
    damping: 28,
    mass: 0.4,
  });

  return (
    <motion.span
      style={prefersReduced ? undefined : { scale }}
      className={cn('inline-flex items-center gap-2.5 origin-left rtl:origin-right will-change-transform', className)}
    >
      {children}
    </motion.span>
  );
}
