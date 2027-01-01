import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Fixed sky backdrop driven by GSAP ScrollTrigger.
 * Scrubs smoothly from deep Ocean Night -> Lagoon Twilight -> Luminous Coastal Day
 * using the original VSG Connect palette (ocean navy, teal, sky, warm sand/coral).
 */
export function NightToDayBackdrop() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const nightLayerRef = useRef<HTMLDivElement | null>(null);
  const twilightLayerRef = useRef<HTMLDivElement | null>(null);
  const dayLayerRef = useRef<HTMLDivElement | null>(null);
  const starsLayerRef = useRef<HTMLDivElement | null>(null);
  const sunGlowRef = useRef<HTMLDivElement | null>(null);
  const lagoonMistRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      return;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: document.documentElement,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 1.35,
          invalidateOnRefresh: true,
        },
      });

      // Stage 1 (0 -> 0.5): Deep ocean night fades smoothly into teal lagoon twilight
      tl.to(nightLayerRef.current, { opacity: 0.25, ease: 'sine.inOut', duration: 0.52 }, 0)
        .to(starsLayerRef.current, { opacity: 0.14, yPercent: -10, ease: 'sine.inOut', duration: 0.55 }, 0)
        .to(twilightLayerRef.current, { opacity: 0.95, ease: 'sine.inOut', duration: 0.48 }, 0.06)
        .to(lagoonMistRef.current, { opacity: 0.65, yPercent: -12, ease: 'sine.inOut', duration: 0.52 }, 0.04)
        .to(sunGlowRef.current, { opacity: 0.58, yPercent: -24, scale: 1.1, ease: 'sine.inOut', duration: 0.56 }, 0.08)

        // Stage 2 (0.5 -> 1.0): Twilight blossoms smoothly into bright coastal lagoon horizon
        .to(nightLayerRef.current, { opacity: 0, ease: 'sine.inOut', duration: 0.46 }, 0.48)
        .to(starsLayerRef.current, { opacity: 0, ease: 'sine.inOut', duration: 0.36 }, 0.48)
        .to(twilightLayerRef.current, { opacity: 0.26, ease: 'sine.inOut', duration: 0.5 }, 0.52)
        .to(dayLayerRef.current, { opacity: 1, ease: 'sine.inOut', duration: 0.54 }, 0.44)
        .to(lagoonMistRef.current, { opacity: 0.34, yPercent: -26, ease: 'sine.inOut', duration: 0.52 }, 0.48)
        .to(sunGlowRef.current, { opacity: 0.38, yPercent: -44, scale: 1.2, ease: 'sine.inOut', duration: 0.52 }, 0.48);
    }, root);

    return () => {
      ctx.revert();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-scroll-sky="night-to-day"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
    >
      {/* Base Deep Ocean Night Layer */}
      <div
        ref={nightLayerRef}
        className="absolute inset-0 will-change-[opacity]"
        style={{
          background:
            'linear-gradient(180deg, #040a12 0%, #050d16 50%, #091b2a 100%)',
        }}
      />

      {/* Lagoon Twilight Transition Layer */}
      <div
        ref={twilightLayerRef}
        className="absolute inset-0 opacity-0 will-change-[opacity]"
        style={{
          background:
            'linear-gradient(180deg, #071929 0%, #0b2d42 52%, #0e4a5c 84%, #156674 100%)',
        }}
      />

      {/* Bright Coastal Horizon Day Layer */}
      <div
        ref={dayLayerRef}
        className="absolute inset-0 opacity-0 will-change-[opacity]"
        style={{
          background:
            'linear-gradient(180deg, #0d3a52 0%, #155c72 48%, #217f94 82%, #4aa6b8 100%)',
        }}
      />

      {/* Subtle Starfield fading as dawn breaks */}
      <div
        ref={starsLayerRef}
        className="absolute inset-0 opacity-85 will-change-[opacity,transform]"
        style={{
          backgroundImage:
            'radial-gradient(1.5px 1.5px at 14% 18%, rgba(255,255,255,0.78), transparent 60%),' +
            'radial-gradient(1px 1px at 28% 12%, rgba(204,251,241,0.65), transparent 60%),' +
            'radial-gradient(1.5px 1.5px at 44% 26%, rgba(255,255,255,0.72), transparent 60%),' +
            'radial-gradient(1px 1px at 62% 14%, rgba(224,242,254,0.70), transparent 60%),' +
            'radial-gradient(2px 2px at 78% 22%, rgba(255,255,255,0.82), transparent 60%),' +
            'radial-gradient(1px 1px at 89% 11%, rgba(204,251,241,0.62), transparent 60%),' +
            'radial-gradient(1.2px 1.2px at 9% 38%, rgba(255,255,255,0.52), transparent 60%),' +
            'radial-gradient(1.2px 1.2px at 35% 42%, rgba(255,255,255,0.48), transparent 60%),' +
            'radial-gradient(1.4px 1.4px at 56% 36%, rgba(224,242,254,0.56), transparent 60%),' +
            'radial-gradient(1px 1px at 71% 44%, rgba(255,255,255,0.45), transparent 60%),' +
            'radial-gradient(1.5px 1.5px at 93% 34%, rgba(255,255,255,0.60), transparent 60%)',
        }}
      />

      {/* Teal Lagoon Atmospheric Horizon Band */}
      <div
        ref={lagoonMistRef}
        className="absolute inset-x-[-10%] bottom-[-18%] h-[68%] opacity-40 will-change-[opacity,transform]"
        style={{
          background:
            'radial-gradient(ellipse 72% 58% at 50% 72%, rgba(13, 148, 136, 0.34) 0%, rgba(20, 184, 166, 0.14) 52%, transparent 78%)',
        }}
      />

      {/* Subtle Warm Coral / Sand Dawn Horizon Glow */}
      <div
        ref={sunGlowRef}
        className="absolute left-1/2 bottom-[-38%] -translate-x-1/2 w-[125vw] max-w-[1600px] h-[66vh] opacity-18 will-change-[opacity,transform]"
        style={{
          background:
            'radial-gradient(ellipse 58% 50% at 50% 60%, rgba(216, 190, 148, 0.28) 0%, rgba(229, 122, 99, 0.12) 42%, transparent 74%)',
        }}
      />

      {/* Light-mode clean coastal mist veil */}
      <div className="absolute inset-0 bg-[#f2f6f5]/78 dark:bg-transparent transition-colors duration-300" />
    </div>
  );
}
