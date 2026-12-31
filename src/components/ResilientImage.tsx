import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '../lib/utils';
import { sanitizeMediaImageUrl } from '../utils/aboutAndPageBuilder';
import { sanitizeExternalUrl } from '../utils/vsgLogic';

interface ResilientImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync';
  allowDataImage?: boolean;
}

export function ResilientImage({
  src,
  alt,
  className,
  fallbackLabel,
  loading = 'lazy',
  decoding = 'async',
  allowDataImage = false,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const safeSrc = allowDataImage ? sanitizeMediaImageUrl(src) : sanitizeExternalUrl(src);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#eef3f1] via-[#f5f7f6] to-[#e4f1ef] dark:from-[#091422] dark:via-[#0d1c2e] dark:to-[#09272b] text-slate-500 dark:text-slate-400 p-4 text-center',
          className,
        )}
      >
        <ImageOff className="w-6 h-6 opacity-60 text-teal-600/70 dark:text-teal-400/70" />
        <span className="text-xs font-medium max-w-[18ch] truncate">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading={loading}
      decoding={decoding}
      referrerPolicy="no-referrer"
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
      className={cn(
        'transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]',
        loaded ? 'opacity-100' : 'opacity-90',
        className,
      )}
    />
  );
}
