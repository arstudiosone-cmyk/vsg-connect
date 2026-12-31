import { OFFICIAL_BRAND_LOGO_URL } from '../data/goidhooAuthentic';
import { cn } from '../lib/utils';

export type BrandLogoSize = 'sm' | 'nav' | 'md' | 'lg' | 'hero';
export type BrandLogoSurface = 'adaptive' | 'dark';

interface BrandLogoProps {
  size?: BrandLogoSize;
  surface?: BrandLogoSurface;
  className?: string;
}

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  sm: 'h-7 w-auto',
  nav: 'h-8 sm:h-9 w-auto',
  md: 'h-11 sm:h-12 w-auto',
  lg: 'h-14 sm:h-16 w-auto',
  hero: 'h-14 sm:h-16 lg:h-[72px] w-auto',
};

const CONTAINER_PADDING: Record<BrandLogoSize, string> = {
  sm: 'px-1.5 py-0.5 rounded-lg',
  nav: 'px-2 py-1 rounded-xl',
  md: 'px-2.5 py-1.5 rounded-xl',
  lg: 'px-3 py-2 rounded-2xl',
  hero: 'px-3 py-2 rounded-2xl',
};

/**
 * Renders the authoritative Visit Shaviyani Goidhoo brand emblem without
 * altering the original artwork (zero filters, shadows, crops, or color edits).
 * On light-mode adaptive surfaces, a clean dark-slate backing container
 * preserves full contrast for the logo's white Thaana lettering.
 */
export function BrandLogo({
  size = 'nav',
  surface = 'adaptive',
  className,
}: BrandLogoProps) {
  const needsAdaptiveContrast = surface === 'adaptive';

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center shrink-0 select-none',
        needsAdaptiveContrast
          ? cn(
              'bg-[#0a1924] dark:bg-transparent dark:p-0',
              CONTAINER_PADDING[size],
            )
          : '',
        className,
      )}
    >
      <img
        src={OFFICIAL_BRAND_LOGO_URL}
        alt="Visit Shaviyani Goidhoo"
        width={1146}
        height={954}
        loading="eager"
        decoding="sync"
        draggable={false}
        className={cn(SIZE_CLASSES[size], 'object-contain block')}
      />
    </span>
  );
}
