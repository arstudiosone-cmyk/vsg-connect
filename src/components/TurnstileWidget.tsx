import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { Language } from '../types/vsg';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          action?: string;
          theme?: 'light' | 'dark' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => boolean | void;
        },
      ) => string;
      remove: (widgetId: string) => void;
      reset: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileScriptPromise: Promise<boolean> | null = null;

function isConfigErrorCode(code: string | undefined): boolean {
  if (!code) return false;
  return code === '400020' || code === '400010' || code === '400070' || code === '110200' || code === '110100' || code === '110110';
}

function getTurnstileErrorMessage(errorCode: string | null, lang: Language): string {
  if (errorCode === '400020' || errorCode === '110100' || errorCode === '110110') {
    return lang === 'dv'
      ? `ބޮޓް ވެރިފިކޭޝަން ސައިޓްކީ ޞައްޙައެއް ނޫނެވެ (ކޯޑް ${errorCode}). ސައިޓް އެޑްމިނިސްޓްރޭޓަރާ ގުޅުއްވާ.`
      : `Bot verification failed to initialize (invalid sitekey, code ${errorCode}). Please contact the site administrator.`;
  }
  if (errorCode === '110200') {
    return lang === 'dv'
      ? 'މި ޑޮމެއިންއަށް ބޮޓް ވެރިފިކޭޝަން ހުއްދަދެވިފައެއް ނުވެއެވެ (ކޯޑް 110200).'
      : 'Bot verification is not authorized for this domain (code 110200). Please contact the site administrator.';
  }
  if (errorCode) {
    return lang === 'dv'
      ? `ރައްކާތެރިކަމުގެ ޗެކް ފުރިހަމައެއް ނުވިއެވެ (ކޯޑް ${errorCode}).`
      : `Verification widget encountered an error (code ${errorCode}). Please refresh and retry.`;
  }
  return lang === 'dv'
    ? 'ރައްކާތެރިކަމުގެ ޗެކް ލޯޑުނުވިއެވެ. ޕޭޖް ރިފްރެޝްކޮށްލައްވާ.'
    : 'Verification widget could not load. Please check your connection and retry.';
}

function loadTurnstileScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.turnstile) return Promise.resolve(true);
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.turnstile)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.turnstile));
    script.onerror = () => {
      turnstileScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export function isTurnstileConfigured(): boolean {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim();
  return Boolean(siteKey);
}

export async function verifyTurnstileTokenWithServer(
  token: string,
  action?: string,
): Promise<{ verified: boolean; error?: string }> {
  try {
    const res = await fetch('/api/turnstile/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, action }),
    });
    if (res.status === 404 || res.status === 503) {
      return {
        verified: false,
        error: 'Turnstile server verification endpoint is not configured on this host.',
      };
    }
    const payload = (await res.json()) as { verified?: boolean; error?: string };
    return {
      verified: payload.verified === true,
      error: payload.error,
    };
  } catch {
    return { verified: false, error: 'Unable to verify bot protection right now.' };
  }
}

export interface TurnstileWidgetProps {
  action?: string;
  lang?: Language;
  theme?: 'light' | 'dark' | 'auto';
  className?: string;
  onVerify: (token: string) => void;
  onExpire?: () => void;
  onError?: (errorCode?: string) => void;
}

export function TurnstileWidget({
  action,
  lang = 'en',
  theme = 'auto',
  className = '',
  onVerify,
  onExpire,
  onError,
}: TurnstileWidgetProps) {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onVerifyRef = useRef(onVerify);
  const onExpireRef = useRef(onExpire);
  const onErrorRef = useRef(onError);
  const [widgetError, setWidgetError] = useState<{ failed: boolean; code: string | null }>({
    failed: false,
    code: null,
  });

  useEffect(() => {
    onVerifyRef.current = onVerify;
    onExpireRef.current = onExpire;
    onErrorRef.current = onError;
  }, [onVerify, onExpire, onError]);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let active = true;
    setWidgetError({ failed: false, code: null });

    loadTurnstileScript().then((ok) => {
      if (!active || !containerRef.current) return;
      if (!ok || !window.turnstile) {
        setWidgetError({ failed: true, code: null });
        onErrorRef.current?.();
        return;
      }

      try {
        if (widgetIdRef.current) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme,
          callback: (token) => {
            setWidgetError({ failed: false, code: null });
            onVerifyRef.current(token);
          },
          'expired-callback': () => onExpireRef.current?.(),
          'error-callback': (errorCode) => {
            const normalizedCode = typeof errorCode === 'string' && errorCode.trim() ? errorCode.trim() : null;
            setWidgetError({ failed: true, code: normalizedCode });
            onErrorRef.current?.(normalizedCode ?? undefined);
            // Stop automatic retry loops for deterministic sitekey/domain configuration errors
            return isConfigErrorCode(normalizedCode ?? undefined);
          },
        });
      } catch {
        setWidgetError({ failed: true, code: null });
        onErrorRef.current?.();
      }
    });

    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Widget may already be detached during route transitions
        }
        widgetIdRef.current = null;
      }
    };
  }, [action, siteKey, theme]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <ShieldCheck className="w-3.5 h-3.5 text-teal-500 shrink-0" />
        <span>
          {lang === 'dv' ? 'ބޮޓް ރައްކާތެރިކަން (ކްލައުޑްފްލެއާ ޓާންސްޓައިލް)' : 'Protected by Cloudflare Turnstile'}
        </span>
      </div>
      <div ref={containerRef} className="min-h-[65px]" />
      {widgetError.failed && (
        <p role="alert" className="text-xs text-amber-600 dark:text-amber-300 leading-relaxed">
          {getTurnstileErrorMessage(widgetError.code, lang)}
        </p>
      )}
    </div>
  );
}
