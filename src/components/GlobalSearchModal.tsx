import { useEffect, useState } from 'react';
import { Calendar, MapPin, Newspaper, Search, Store, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { UI_COPY } from '../i18n/translations';
import type {
  BusinessListing,
  CategoryItem,
  CommunityEvent,
  IslandPlace,
  Language,
  NewsArticle,
} from '../types/vsg';
import {
  formatCategorySlugLabel,
  pickLocalizedText,
  searchPlatformContent,
} from '../utils/vsgLogic';
import { FieldInput, ModalPortal } from './ui/GlassPrimitives';

interface GlobalSearchModalProps {
  open: boolean;
  initialQuery?: string;
  onClose: () => void;
  lang: Language;
  businesses: BusinessListing[];
  categories?: CategoryItem[];
  places: IslandPlace[];
  news: NewsArticle[];
  events: CommunityEvent[];
  onSelectBusiness: (b: BusinessListing) => void;
  onSelectPlace: (p: IslandPlace) => void;
  onGoHome: () => void;
}

export function GlobalSearchModal({
  open,
  initialQuery = '',
  onClose,
  lang,
  businesses,
  categories = [],
  places,
  news,
  events,
  onSelectBusiness,
  onSelectPlace,
  onGoHome,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const copy = UI_COPY[lang];

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
    }
  }, [open, initialQuery]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const results = searchPlatformContent(query, { businesses, places, news, events });
  const totalCount =
    results.businesses.length +
    results.places.length +
    results.news.length +
    results.events.length;

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="Global VSG Connect search"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
            className="fixed inset-0 z-[80] bg-slate-950/75 flex items-start justify-center p-2.5 pt-10 sm:p-4 sm:pt-20"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: -12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="glass-panel-strong liquid-specular w-full max-w-2xl max-h-[86svh] flex flex-col rounded-2xl sm:rounded-3xl overflow-hidden"
            >
            <div className="p-3 sm:p-4 border-b border-slate-900/10 dark:border-white/10 flex items-center gap-2.5 sm:gap-3">
              <Search className="w-4 h-4 text-teal-500 shrink-0" />
              <FieldInput
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={copy.searchPlaceholder}
                aria-label="Search across VSG Connect"
                className="border-0 shadow-none bg-transparent dark:bg-transparent backdrop-blur-none focus:ring-0 px-0 py-1"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white px-2 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  {lang === 'dv' ? 'ސާފުކުރޭ' : 'Clear'}
                </button>
              )}
              <button
                type="button"
                aria-label="Close search"
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-4 flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-4 sm:space-y-5">
              {!query.trim() ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                  {lang === 'dv'
                    ? 'ވިޔަފާރި، ތަންތަން، ޚަބަރު ނުވަތަ ހަރަކާތެއް ހޯދުމަށް ލިޔުއްވާ.'
                    : 'Type to search verified businesses, Sh. Goidhoo landmarks, news, and events.'}
                </p>
              ) : totalCount === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                  {lang === 'dv' ? 'ހޯދުނު މަޢުލޫމާތެއް ނެތް.' : `No matches found for "${query}".`}
                </p>
              ) : (
                <>
                  {results.businesses.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-1.5 px-1">
                        <Store className="w-3.5 h-3.5" />
                        Businesses ({results.businesses.length})
                      </p>
                      {results.businesses.map((b) => {
                        const matchedCat = categories.find((c) => c.slug === b.categorySlug);
                        const catLabel = matchedCat
                          ? pickLocalizedText(lang, matchedCat.nameEn, matchedCat.nameDv)
                          : formatCategorySlugLabel(b.categorySlug);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              onSelectBusiness(b);
                              onClose();
                            }}
                            className="w-full text-start p-3 rounded-xl hover:bg-slate-900/6 dark:hover:bg-white/8 transition-colors cursor-pointer"
                          >
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {pickLocalizedText(lang, b.nameEn, b.nameDv)}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {catLabel}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {results.places.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-1.5 px-1">
                        <MapPin className="w-3.5 h-3.5" />
                        Places & Landmarks ({results.places.length})
                      </p>
                      {results.places.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onSelectPlace(p);
                            onClose();
                          }}
                          className="w-full text-start p-3 rounded-xl hover:bg-slate-900/6 dark:hover:bg-white/8 transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {pickLocalizedText(lang, p.nameEn, p.nameDv)}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {pickLocalizedText(lang, p.summaryEn, p.summaryDv)}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.news.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-1.5 px-1">
                        <Newspaper className="w-3.5 h-3.5" />
                        News ({results.news.length})
                      </p>
                      {results.news.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onGoHome();
                            onClose();
                          }}
                          className="w-full text-start p-3 rounded-xl hover:bg-slate-900/6 dark:hover:bg-white/8 transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {pickLocalizedText(lang, n.titleEn, n.titleDv)}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}

                  {results.events.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-1.5 px-1">
                        <Calendar className="w-3.5 h-3.5" />
                        Events ({results.events.length})
                      </p>
                      {results.events.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => {
                            onGoHome();
                            onClose();
                          }}
                          className="w-full text-start p-3 rounded-xl hover:bg-slate-900/6 dark:hover:bg-white/8 transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {pickLocalizedText(lang, ev.titleEn, ev.titleDv)}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {ev.eventDate} · {ev.locationEn}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </ModalPortal>
  );
}
