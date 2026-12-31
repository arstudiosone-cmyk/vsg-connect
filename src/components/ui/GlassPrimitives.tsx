import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { motion, type HTMLMotionProps } from 'motion/react';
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
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  children,
  disabled,
  ...props
}: ButtonProps) {
  const variants = {
    primary:
      'bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] hover:brightness-106 text-white shadow-[0_8px_18px_-8px_var(--accent-shadow)] border border-[color:var(--accent-border)] disabled:opacity-50',
    secondary:
      'bg-[#f6f9f8] dark:bg-[#101f31] hover:bg-slate-200/70 dark:hover:bg-[#162940] border border-slate-900/12 dark:border-white/14 text-slate-900 dark:text-slate-100 disabled:opacity-50',
    ghost:
      'hover:bg-slate-900/6 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 disabled:opacity-50',
    danger:
      'bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white shadow-[0_8px_18px_-8px_rgba(225,29,72,0.44)] disabled:opacity-50',
  };

  const sizes = {
    sm: 'px-3.5 py-2 text-xs rounded-xl min-h-[36px]',
    md: 'px-4 py-2.5 text-sm rounded-xl min-h-[42px]',
    lg: 'px-6 py-3 text-sm rounded-2xl min-h-[46px]',
  };

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 transition-[background-color,border-color,color,filter] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent-ring)] cursor-pointer disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className,
      )}
      {...(props as HTMLMotionProps<'button'>)}
    >
      {children}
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
        'w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px] bg-white dark:bg-[#0d1b2a] border border-slate-900/12 dark:border-white/16 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400/80 focus:outline-none focus:ring-2 focus:ring-[color:var(--accent-ring)]/70 focus:border-[color:var(--accent-ring)] transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]',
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
        'w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px] bg-white dark:bg-[#0d1b2a] border border-slate-900/12 dark:border-white/16 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[color:var(--accent-ring)]/70 focus:border-[color:var(--accent-ring)] transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer',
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
        'w-full px-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#0d1b2a] border border-slate-900/12 dark:border-white/16 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-400/80 focus:outline-none focus:ring-2 focus:ring-[color:var(--accent-ring)]/70 focus:border-[color:var(--accent-ring)] transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]',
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
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div className="space-y-1.5 max-w-2xl">
        {kicker && (
          <p className="text-xs font-semibold tracking-wide text-teal-700 dark:text-teal-300">
            {kicker}
          </p>
        )}
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight dark:tracking-[-0.018em] text-slate-900 dark:text-slate-50 leading-tight">
          {title}
        </h2>
        {description && (
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-[62ch]">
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
