import { WifiOff } from 'lucide-react';
import type { Language } from '../types/vsg';

interface OfflineBannerProps {
  isOnline: boolean;
  lang: Language;
}

export function OfflineBanner({ isOnline, lang }: OfflineBannerProps) {
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-2 inset-x-3 z-50 flex justify-center pointer-events-none"
    >
      <div className="pointer-events-auto glass-panel-strong rounded-xl px-4 py-2 border border-amber-500/35 bg-amber-950/85 text-amber-100 text-xs font-medium shadow-lg flex items-center gap-2">
        <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>
          {lang === 'dv'
            ? 'ތިޔަ ބޭފުޅާ މިވަގުތު ހުންނެވީ އޮފްލައިންކޮށެވެ. ބައެއް މަޢުލޫމާތު އަޕްޑޭޓް ނުވެދާނެއެވެ.'
            : 'You are offline. Viewing cached content — some live updates may be unavailable.'}
        </span>
      </div>
    </div>
  );
}
