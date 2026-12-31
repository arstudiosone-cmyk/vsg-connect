import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastInput {
  tone: ToastTone;
  message: string;
  title?: string;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
}

interface ToastContextValue {
  notify: (input: ToastInput) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
  dismiss: (id: string) => void;
}

const DEFAULT_DURATIONS: Record<ToastTone, number> = {
  success: 4500,
  info: 4500,
  warning: 6000,
  error: 7000,
};

const MAX_VISIBLE_TOASTS = 4;

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<ToastTone, { border: string; icon: typeof CheckCircle2; iconColor: string }> = {
  success: {
    border: 'border-emerald-500/35 dark:border-emerald-400/35',
    icon: CheckCircle2,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  error: {
    border: 'border-rose-500/35 dark:border-rose-400/35',
    icon: AlertCircle,
    iconColor: 'text-rose-600 dark:text-rose-400',
  },
  warning: {
    border: 'border-amber-500/35 dark:border-amber-400/35',
    icon: AlertTriangle,
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  info: {
    border: 'border-teal-500/35 dark:border-teal-400/35',
    icon: Info,
    iconColor: 'text-teal-600 dark:text-teal-400',
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());
  const counterRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (input: ToastInput) => {
      const message = input.message.trim();
      if (!message) return;

      const duration = input.durationMs ?? DEFAULT_DURATIONS[input.tone];
      setToasts((prev) => {
        // Avoid duplicate notifications with identical tone + message currently visible
        const existingDup = prev.find((t) => t.tone === input.tone && t.message === message);
        if (existingDup) return prev;

        const id = `vsg-toast-${Date.now()}-${++counterRef.current}`;
        const timer = window.setTimeout(() => dismiss(id), duration);
        timersRef.current.set(id, timer);

        const next = [...prev, { ...input, message, id }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next[0];
          const oldTimer = timersRef.current.get(evicted.id);
          if (oldTimer !== undefined) {
            window.clearTimeout(oldTimer);
            timersRef.current.delete(evicted.id);
          }
          return next.slice(next.length - MAX_VISIBLE_TOASTS);
        }
        return next;
      });
    },
    [dismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      notify,
      success: (message, title) => notify({ tone: 'success', message, title }),
      error: (message, title) => notify({ tone: 'error', message, title }),
      warning: (message, title) => notify({ tone: 'warning', message, title }),
      info: (message, title) => notify({ tone: 'info', message, title }),
      dismiss,
    }),
    [notify, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed top-4 inset-x-4 sm:top-auto sm:bottom-5 sm:inset-x-auto sm:end-5 z-[110] flex flex-col gap-2.5 sm:w-full sm:max-w-sm"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const style = TONE_STYLES[toast.tone];
            const Icon = style.icon;
            return (
              <motion.div
                key={toast.id}
                role={toast.tone === 'error' ? 'alert' : 'status'}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className={`pointer-events-auto rounded-2xl bg-white dark:bg-[#0b1623] border ${style.border} shadow-[0_14px_32px_-12px_rgba(2,8,23,0.28)] dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.72)] px-4 py-3 flex items-start gap-3 text-slate-900 dark:text-slate-100`}
              >
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.iconColor}`} />
                <div className="min-w-0 flex-1 space-y-0.5">
                  {toast.title && (
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {toast.title}
                    </p>
                  )}
                  <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                    {toast.message}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismiss(toast.id)}
                  className="p-1 -m-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

const NOOP_TOAST: ToastContextValue = {
  notify: () => undefined,
  success: () => undefined,
  error: () => undefined,
  warning: () => undefined,
  info: () => undefined,
  dismiss: () => undefined,
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? NOOP_TOAST;
}
