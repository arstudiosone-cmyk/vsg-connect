import { useEffect, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type MouseEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { AnimatePresence, motion, type HTMLMotionProps } from 'motion/react';
import { cn } from '../../lib/utils';

export type GlassSurfaceVariant =
  | 'glass'
  | 'solid'
  | 'nav'
  | 'interactive'
  | 'elevated'
  | 'dashboard';

const GLASS_VARIANT_CLASSES: Record<GlassSurfaceVariant, string> = {
  glass: 'glass-surface',
  solid: 'solid-surface',
  nav: 'glass-nav',
  interactive: 'glass-interactive',
  elevated: 'glass-elevated',
  dashboard: 'glass-dashboard',
};

export function GlassCard({
  className,
  children,
  interactive = false,
  variant = 'glass',
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean; variant?: GlassSurfaceVariant }) {
  return (
    <div
      className={cn(
        GLASS_VARIANT_CLASSES[variant],
        'rounded-2xl transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
        interactive &&
          'hover:-translate-y-0.5 hover:border-teal-600/32 dark:hover:border-teal-400/32 hover:shadow-[0_18px_40px_-20px_rgba(5,13,22,0.18)] dark:hover:shadow-[0_22px_46px_-20px_rgba(0,0,0,0.80)]',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function SurfaceCard({
  className,
  children,
  interactive = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <GlassCard variant="solid" interactive={interactive} className={className} {...props}>
      {children}
    </GlassCard>
  );
}

interface ButtonProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'onAnimationStart' | 'onDragStart' | 'onDragEnd' | 'onDrag'
  > {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isSuccess?: boolean;
  successLabel?: string;
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  children,
  disabled,
  isSuccess,
  successLabel,
  onClick,
  ...props
}: ButtonProps) {
  const [pulseSuccess, setPulseSuccess] = useState(false);

  useEffect(() => {
    if (!isSuccess) return;
    setPulseSuccess(true);
    const id = window.setTimeout(() => setPulseSuccess(false), 620);
    return () => window.clearTimeout(id);
  }, [isSuccess]);

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (!disabled) {
      setPulseSuccess(true);
      window.setTimeout(() => setPulseSuccess(false), 520);
    }
    onClick?.(e);
  };

  const variants = {
    primary:
      'bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] hover:brightness-106 text-white shadow-[0_10px_22px_-8px_var(--accent-shadow)] border border-[color:var(--accent-border)] disabled:opacity-50',
    secondary:
      'bg-[#f6f9f8] dark:bg-[#101f31] hover:bg-slate-200/70 dark:hover:bg-[#162940] border border-slate-900/12 dark:border-white/14 text-slate-900 dark:text-slate-100 disabled:opacity-50',
    ghost:
      'hover:bg-slate-900/6 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 disabled:opacity-50',
    danger:
      'bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white shadow-[0_8px_18px_-8px_rgba(225,29,72,0.44)] disabled:opacity-50',
  };

  // 8-point grid padding & heights (compact on mobile, full scale on sm+)
  const sizes = {
    sm: 'px-3.5 py-2 text-xs rounded-xl min-h-[38px] sm:px-4 sm:min-h-[40px]',
    md: 'px-4 py-2 text-xs sm:text-sm rounded-xl min-h-[42px] sm:px-6 sm:min-h-[48px]',
    lg: 'px-4 py-2.5 text-sm rounded-xl min-h-[44px] sm:px-8 sm:py-4 sm:text-base sm:rounded-2xl sm:min-h-[56px]',
  };

  const showSuccessContent = Boolean(isSuccess);

  return (
    <motion.button
      type={type}
      disabled={disabled}
      onClick={handleClick}
      whileHover={disabled ? undefined : { y: -2, scale: 1.015 }}
      whileTap={disabled ? undefined : { y: 0, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 460, damping: 28, mass: 0.6 }}
      className={cn(
        'btn-micro inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap shrink-0 transition-[background-color,border-color,color,filter,box-shadow] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent cursor-pointer disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        (pulseSuccess || isSuccess) && 'btn-micro-success',
        showSuccessContent && 'brightness-105',
        className,
      )}
      {...(props as HTMLMotionProps<'button'>)}
    >
      <AnimatePresence mode="wait" initial={false}>
        {showSuccessContent ? (
          <motion.span
            key="btn-success"
            initial={{ opacity: 0, y: 6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.92 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="inline-flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" strokeWidth={2.75} />
            <span>{successLabel ?? 'Done'}</span>
          </motion.span>
        ) : (
          <motion.span
            key="btn-idle"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.14 }}
            className="inline-flex items-center justify-center gap-2"
          >
            {children}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

export function FieldInput({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full px-3.5 sm:px-4 py-2 rounded-xl text-sm min-h-[44px] sm:min-h-[48px] bg-white dark:bg-[#0d1b2a] border border-slate-900/12 dark:border-white/16 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400/80 focus:outline-none focus:ring-2 focus:ring-[color:var(--accent-ring)]/70 focus:border-[color:var(--accent-ring)] transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]',
        className,
      )}
      {...props}
    />
  );
}

export function FieldSelect({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full px-3.5 sm:px-4 py-2 rounded-xl text-sm min-h-[44px] sm:min-h-[48px] bg-white dark:bg-[#0d1b2a] border border-slate-900/12 dark:border-white/16 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[color:var(--accent-ring)]/70 focus:border-[color:var(--accent-ring)] transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function FieldTextarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full px-4 py-4 rounded-xl text-sm bg-white dark:bg-[#0d1b2a] border border-slate-900/12 dark:border-white/16 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400/80 focus:outline-none focus:ring-2 focus:ring-[color:var(--accent-ring)]/70 focus:border-[color:var(--accent-ring)] transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]',
        className,
      )}
      {...props}
    />
  );
}

export function SectionHeader({
  kicker,
  title,
  description,
  action,
}: {
  kicker?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-4">
      <div className="space-y-1.5 sm:space-y-2 max-w-3xl">
        {kicker && (
          <p className="type-label text-teal-700 dark:text-teal-300">
            {kicker}
          </p>
        )}
        <h2 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-[-0.028em] text-slate-900 dark:text-slate-50 leading-[1.08] sm:leading-[1.06]">
          {title}
        </h2>
        {description && (
          <p className="text-sm sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-[62ch]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function StatusIndicator({
  tone = 'neutral',
  label,
}: {
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  label: string;
}) {
  const toneStyles: Record<typeof tone, string> = {
    success: 'text-emerald-700 dark:text-emerald-300',
    warning: 'text-amber-700 dark:text-amber-300',
    danger: 'text-rose-700 dark:text-rose-300',
    info: 'text-teal-700 dark:text-teal-300',
    neutral: 'text-slate-600 dark:text-slate-300',
  };
  const markStyles: Record<typeof tone, string> = {
    success: 'bg-emerald-500',
    warning: 'bg-amber-500',
    danger: 'bg-rose-500',
    info: 'bg-teal-500',
    neutral: 'bg-slate-400',
  };

  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', toneStyles[tone])}>
      <span aria-hidden="true" className={cn('w-1.5 h-1.5 rounded-sm shrink-0', markStyles[tone])} />
      <span>{label}</span>
    </span>
  );
}

export function ModalPortal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
