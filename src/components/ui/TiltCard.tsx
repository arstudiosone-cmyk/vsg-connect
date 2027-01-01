import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';

interface TiltCardProps {
  children: ReactNode;
  className?: string;
  /** Maximum rotation angle in degrees (kept subtle for premium restraint) */
  maxTiltDeg?: number;
  /** Optional subtle scale applied seamlessly alongside tilt on hover */
  hoverScale?: number;
  /** Optional upward hover lift in pixels kept in sync with tilt and sheen */
  hoverLiftPx?: number;
  /** Show soft specular sheen following the pointer */
  glare?: boolean;
}

/**
 * Lightweight pointer-driven 3D perspective tilt card.
 * Automatically disables itself on touch/coarse-pointer devices and when prefers-reduced-motion is enabled.
 */
export function TiltCard({
  children,
  className,
  maxTiltDeg = 4.2,
  hoverScale = 1,
  hoverLiftPx = 0,
  glare = true,
}: TiltCardProps) {
  const prefersReduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [finePointer, setFinePointer] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setFinePointer(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const enabled = finePointer && !prefersReduced;

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!enabled || !cardRef.current) return;
      const el = cardRef.current;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const rotY = (px - 0.5) * 2 * maxTiltDeg;
      const rotX = -(py - 0.5) * 2 * maxTiltDeg;
      const liftPart = hoverLiftPx !== 0 ? ` translateY(-${hoverLiftPx}px)` : '';
      const scalePart = hoverScale !== 1 ? ` scale(${hoverScale})` : '';

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        el.style.transform = `perspective(960px)${liftPart} rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)${scalePart} translateZ(0)`;
        el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
        el.dataset.tilting = 'true';
      });
    },
    [enabled, hoverLiftPx, hoverScale, maxTiltDeg],
  );

  const handlePointerLeave = useCallback(() => {
    if (!cardRef.current) return;
    const el = cardRef.current;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    el.style.transform = '';
    delete el.dataset.tilting;
  }, []);

  return (
    <div
      ref={cardRef}
      onPointerMove={enabled ? handlePointerMove : undefined}
      onPointerLeave={enabled ? handlePointerLeave : undefined}
      className={cn(
        'relative will-change-transform transition-[transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] data-[tilting=true]:duration-100 group/tilt',
        className,
      )}
    >
      {children}
      {enabled && glare && (
        <div
          aria-hidden="true"
          className="tilt-sheen pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 group-data-[tilting=true]/tilt:opacity-100 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-20"
        />
      )}
    </div>
  );
}
