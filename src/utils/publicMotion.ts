import type { PortalView } from '../types/vsg';

/**
 * Motion constants derived from live inspection of https://minimal-goods.webflow.io/
 * (GSAP ScrollTrigger scrub cadences: 0.8 / 1 / 1.5 / 2 and 100ms opacity cross-fade).
 * Kept strictly in transform/opacity space to protect VSG Connect layout and palette.
 */
export const PUBLIC_MOTION_EASE = [0.22, 1, 0.36, 1] as const;
export const PUBLIC_CROSSFADE_DURATION_S = 0.1;
export const PUBLIC_REVEAL_DURATION_S = 0.52;
export const PUBLIC_MASK_DURATION_S = 0.62;
export const PUBLIC_PAGE_TRANSITION_S = 0.24;
export const PUBLIC_STAGGER_STEP_S = 0.055;
export const PUBLIC_STAGGER_MAX_S = 0.22;

/**
 * Protected portals never receive public animation enhancements.
 */
export function isPublicMotionAllowedPortal(portal: PortalView): boolean {
  return portal === 'public';
}

export interface DriftProfile {
  enabled: boolean;
  /** Track index matching reference :nth-child(3n+1 | 3n+2 | 3n+3) cadence */
  track: 0 | 1 | 2;
  /** Scroll-linked vertical pixel offset [startY, endY] */
  rangeY: [number, number];
  /** Spring stiffness tuned to mirror reference scrub 1 / 2 / 1.5 damping */
  stiffness: number;
  /** Spring damping tuned for smooth non-bouncy settle */
  damping: number;
  /** Spring mass */
  mass: number;
}

const DESKTOP_DRIFT_TRACKS: ReadonlyArray<{
  rangeY: [number, number];
  stiffness: number;
  damping: number;
  mass: number;
}> = [
  // Track 0 (3n+1): Reference scrub: 1, crisp gentle lift
  { rangeY: [8, -8], stiffness: 150, damping: 28, mass: 0.45 },
  // Track 1 (3n+2): Reference scrub: 2, deeper slower lag
  { rangeY: [16, -16], stiffness: 95, damping: 26, mass: 0.65 },
  // Track 2 (3n+3): Reference scrub: 1.5, intermediate fluid drift
  { rangeY: [12, -12], stiffness: 120, damping: 27, mass: 0.55 },
];

/**
 * Computes the scroll-linked differential drift parameters for a public grid item.
 * Automatically disables drift when reduced motion is requested or on compact viewports (< 768px)
 * so mobile layouts remain crisp, zero-overflow, and touch-friendly.
 */
export function resolveDriftProfile(
  itemIndex: number,
  viewportWidth: number,
  prefersReduced: boolean,
  intensity = 1,
): DriftProfile {
  const safeIndex = Number.isFinite(itemIndex) && itemIndex >= 0 ? Math.floor(itemIndex) : 0;
  const track = (safeIndex % 3) as 0 | 1 | 2;
  const base = DESKTOP_DRIFT_TRACKS[track];

  if (prefersReduced || !Number.isFinite(viewportWidth) || viewportWidth < 768) {
    return {
      enabled: false,
      track,
      rangeY: [0, 0],
      stiffness: base.stiffness,
      damping: base.damping,
      mass: base.mass,
    };
  }

  const widthFactor = viewportWidth >= 1280 ? 1 : viewportWidth >= 1024 ? 0.8 : 0.55;
  const clampedIntensity = Math.max(0, Math.min(1.5, Number.isFinite(intensity) ? intensity : 1));
  const multiplier = widthFactor * clampedIntensity;

  return {
    enabled: multiplier > 0,
    track,
    rangeY: [
      Math.round(base.rangeY[0] * multiplier * 10) / 10,
      Math.round(base.rangeY[1] * multiplier * 10) / 10,
    ],
    stiffness: base.stiffness,
    damping: base.damping,
    mass: base.mass,
  };
}

/**
 * Computes a bounded staggered entrance delay for public card grids.
 */
export function computePublicStaggerDelay(
  itemIndex: number,
  stepSec = PUBLIC_STAGGER_STEP_S,
  maxSec = PUBLIC_STAGGER_MAX_S,
): number {
  const safeIndex = Number.isFinite(itemIndex) && itemIndex > 0 ? Math.floor(itemIndex) : 0;
  const safeStep = Number.isFinite(stepSec) && stepSec > 0 ? stepSec : PUBLIC_STAGGER_STEP_S;
  const safeMax = Number.isFinite(maxSec) && maxSec >= 0 ? maxSec : PUBLIC_STAGGER_MAX_S;
  return Math.min(safeMax, Number((safeIndex * safeStep).toFixed(4)));
}

/**
 * Translates scroll progress [0, 1] into a subtle aperture scale settle,
 * echoing Minimal Goods' scroll-scrubbed sticky circle expansion without
 * altering VSG Connect's existing container dimensions or border radius.
 */
export function resolveApertureScale(
  scrollProgress: number,
  enabled: boolean,
  startScale = 1.07,
  endScale = 1.0,
): number {
  if (!enabled) return 1;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(scrollProgress) ? scrollProgress : 0));
  return Number((startScale + (endScale - startScale) * clamped).toFixed(4));
}

/**
 * Resolves a subtle scroll-scrubbed header wordmark transform echoing
 * Minimal Goods' .nav_logo scroll transition without shifting header height.
 */
export function resolveHeaderWordmarkScale(
  scrollY: number,
  prefersReduced: boolean,
  maxScrollPx = 280,
): number {
  if (prefersReduced) return 1;
  const safeMax = maxScrollPx > 0 ? maxScrollPx : 280;
  const t = Math.max(0, Math.min(1, (Number.isFinite(scrollY) ? scrollY : 0) / safeMax));
  // Subtle settle from 1.0 -> 0.965
  return Number((1 - t * 0.035).toFixed(4));
}
