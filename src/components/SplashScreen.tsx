import { useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { Button } from './ui/GlassPrimitives';

interface SplashScreenProps {
  ready: boolean;
  error?: string | null;
  progressLabel?: string;
  onRetry?: () => void;
  onDismissed?: () => void;
}

/**
 * Branded animated splash screen shown once during initial startup while
 * essential initialization runs (Firebase Auth restore, session check, public
 * site configuration). Uses zero artificial delays and honors
 * prefers-reduced-motion cleanly.
 */
export function SplashScreen({
  ready,
  error,
  progressLabel = 'Initializing...',
  onRetry,
  onDismissed,
}: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);
  const [mounted, setMounted] = useState(true);
  const onDismissedRef = useRef(onDismissed);

  useEffect(() => {
    onDismissedRef.current = onDismissed;
  }, [onDismissed]);

  useEffect(() => {
    if (!ready || error || exiting) return;
    setExiting(true);
  }, [ready, error, exiting]);

  useEffect(() => {
    if (!exiting) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(
      () => {
        setMounted(false);
        onDismissedRef.current?.();
      },
      prefersReduced ? 20 : 320,
    );
    return () => window.clearTimeout(timer);
  }, [exiting]);

  if (!mounted) return null;

  return (
    <div
      role={error ? 'alertdialog' : 'status'}
      aria-live="polite"
      aria-busy={!ready && !error}
      aria-label="VSG Connect loading"
      className={`vsg-splash-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#050d16] text-slate-100 px-6 ${
        exiting ? 'vsg-splash-exit' : ''
      }`}
    >
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        <div className="vsg-splash-logo mb-6">
          <BrandLogo size="hero" surface="dark" />
        </div>

        <h1 className="vsg-splash-title inline-flex items-baseline justify-center gap-2 text-2xl sm:text-3xl font-bold tracking-[0.14em] text-white uppercase">
          <span>VSG CONNECT</span>
          <span className="text-[11px] font-semibold tracking-[0.16em] text-teal-400">
            Beta
          </span>
        </h1>

        <p className="vsg-splash-subtitle mt-2.5 text-sm text-teal-200/85 font-medium">
          Discover. Connect. Experience Goidhoo.
        </p>

        {!error ? (
          <div className="vsg-splash-progress mt-8 w-44 flex flex-col items-center gap-3">
            <div className="w-full h-1 rounded-full bg-white/12 overflow-hidden">
              <div className="vsg-splash-bar h-full w-2/5 rounded-full bg-gradient-to-r from-teal-400 via-cyan-300 to-teal-500" />
            </div>
            <span className="text-[11px] font-medium tracking-wide text-slate-400">
              {progressLabel}
            </span>
          </div>
        ) : (
          <div className="mt-7 w-full rounded-2xl border border-rose-500/35 bg-rose-950/80 p-4 space-y-3">
            <div className="flex items-center justify-center gap-2 text-rose-300 text-sm font-semibold">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Unable to finish loading</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{error}</p>
            {onRetry && (
              <div className="pt-1 flex justify-center">
                <Button size="sm" onClick={onRetry}>
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
