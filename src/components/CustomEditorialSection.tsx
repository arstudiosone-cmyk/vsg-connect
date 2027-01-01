import { ArrowRight, ExternalLink } from 'lucide-react';
import { DEFAULT_GOIDHOO_PHOTO_CREDIT, resolveAuthenticGoidhooImage } from '../data/goidhooAuthentic';
import type { Language, MainSection, PageSectionConfig } from '../types/vsg';
import { sanitizeMediaImageUrl } from '../utils/aboutAndPageBuilder';
import { pickLocalizedText, sanitizeExternalUrl } from '../utils/vsgLogic';
import { ResilientImage } from './ResilientImage';
import { Button, GlassCard } from './ui/GlassPrimitives';
import { PublicMediaAperture, PublicReveal } from './public/PublicMotion';

interface CustomEditorialSectionProps {
  section: PageSectionConfig;
  lang: Language;
  onNavigate?: (section: MainSection) => void;
}

export function CustomEditorialSection({
  section,
  lang,
  onNavigate,
}: CustomEditorialSectionProps) {
  const title = pickLocalizedText(lang, section.titleEn, section.titleDv);
  const subtitle = pickLocalizedText(lang, section.subtitleEn, section.subtitleDv);
  const body = pickLocalizedText(lang, section.bodyEn, section.bodyDv);
  const ctaLabel = pickLocalizedText(lang, section.ctaLabelEn, section.ctaLabelDv);

  const rawImage = section.imageUrl?.trim();
  const safeDataImage = rawImage?.startsWith('data:image/')
    ? sanitizeMediaImageUrl(rawImage)
    : null;
  const resolved = safeDataImage
    ? { url: safeDataImage, credit: section.imageCredit }
    : rawImage && !rawImage.startsWith('data:')
      ? resolveAuthenticGoidhooImage(rawImage, section.imageCredit)
      : null;

  const ctaTarget = section.ctaTarget?.trim() ?? '';
  const isInternalNav =
    ctaTarget === 'home' ||
    ctaTarget === 'marketplace' ||
    ctaTarget === 'gallery' ||
    ctaTarget === 'about' ||
    ctaTarget === 'profile';
  const externalCtaUrl = !isInternalNav ? sanitizeExternalUrl(ctaTarget) : null;

  return (
    <PublicReveal>
      <section aria-label={title} className="w-full">
        <GlassCard variant="solid" className="overflow-hidden">
          <div className={resolved ? 'grid grid-cols-1 lg:grid-cols-12 items-stretch' : ''}>
            {resolved && (
              <div className="lg:col-span-5 flex flex-col justify-between bg-slate-950/5 dark:bg-black/20">
                <PublicMediaAperture depth={12} className="h-40 sm:h-64 lg:h-full lg:min-h-[260px]">
                  <ResilientImage
                    src={resolved.url}
                    alt={title}
                    allowDataImage
                    className="w-full h-full object-cover"
                  />
                </PublicMediaAperture>
                {(resolved.credit || section.imageCredit) && (
                  <div className="px-4 py-2 border-t border-slate-900/8 dark:border-white/8 text-[10.5px] text-slate-500 dark:text-slate-400 text-end">
                    <span dir="ltr" className="ltr-isolate">
                      {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                      {resolved.credit || section.imageCredit || DEFAULT_GOIDHOO_PHOTO_CREDIT}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className={`${resolved ? 'lg:col-span-7' : ''} p-4 sm:p-8 space-y-3 sm:space-y-4 flex flex-col justify-center`}>
              {subtitle && (
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-teal-700 dark:text-teal-300">
                  {subtitle}
                </p>
              )}
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {title}
              </h2>
              {body && (
                <div className="space-y-3 text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {body}
                </div>
              )}

              {ctaLabel && (isInternalNav || externalCtaUrl) && (
                <div className="pt-2">
                  {isInternalNav && onNavigate ? (
                    <Button
                      size="sm"
                      onClick={() => onNavigate(ctaTarget as MainSection)}
                    >
                      <span>{ctaLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  ) : externalCtaUrl ? (
                    <a
                      href={externalCtaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] text-white text-xs font-medium shadow-sm hover:brightness-106 transition-all"
                    >
                      <span>{ctaLabel}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </GlassCard>
      </section>
    </PublicReveal>
  );
}
