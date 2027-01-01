import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { cn } from '../../lib/utils';
import { computeParallaxCapability } from '../../utils/vsgLogic';
import { PUBLIC_MOTION_EASE, PUBLIC_REVEAL_DURATION_S } from '../../utils/publicMotion';

export function useParallaxCapability() {
  const prefersReduced = useReducedMotion();
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return computeParallaxCapability(Boolean(prefersReduced), viewportWidth);
}

interface ParallaxMediaFrameProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** Maximum pixel shift over the scroll range (positive moves down on scroll) */
  depth?: number;
  scaleRange?: [number, number];
}

export function ParallaxMediaFrame({
  children,
  className,
  innerClassName,
  depth = 20,
  scaleRange = [1.02, 1.07],
}: ParallaxMediaFrameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { enabled, scaleFactor } = useParallaxCapability();
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 28,
    mass: 0.5,
    restDelta: 0.001,
  });

  const shift = Math.round(depth * scaleFactor);
  const y = useTransform(smoothProgress, [0, 1], [-shift, shift]);
  const scale = useTransform(
    smoothProgress,
    [0, 1],
    enabled ? scaleRange : [1, 1],
  );

  return (
    <div ref={containerRef} className={cn('relative overflow-hidden', className)}>
      <motion.div
        style={enabled ? { y, scale } : undefined}
        className={cn('absolute inset-0 will-change-transform', innerClassName)}
      >
        {children}
      </motion.div>
    </div>
  );
}

interface ParallaxLayerProps {
  children: ReactNode;
  className?: string;
  /** Vertical offset range in px over element scroll progression */
  offsetY?: [number, number];
}

export function ParallaxLayer({
  children,
  className,
  offsetY = [-14, 14],
}: ParallaxLayerProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { enabled, scaleFactor } = useParallaxCapability();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 28,
    mass: 0.5,
    restDelta: 0.001,
  });

  const y = useTransform(
    smoothProgress,
    [0, 1],
    [offsetY[0] * scaleFactor, offsetY[1] * scaleFactor],
  );

  return (
    <div ref={ref} className={cn('relative', className)}>
      <motion.div style={enabled ? { y } : undefined} className="will-change-transform">
        {children}
      </motion.div>
    </div>
  );
}

interface EditorialRevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  yOffset?: number;
}

export function EditorialReveal({
  children,
  className,
  delay = 0,
  yOffset = 14,
}: EditorialRevealProps) {
  const prefersReduced = useReducedMotion();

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
        delay,
        ease: PUBLIC_MOTION_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
