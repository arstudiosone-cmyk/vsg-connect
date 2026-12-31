import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  ChevronDown,
  ExternalLink,
  MapPin,
  Newspaper,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import {
  DEFAULT_GOIDHOO_PHOTO_CREDIT,
  GOIDHOO_COORDS,
  resolveAuthenticGoidhooImage,
} from '../data/goidhooAuthentic';
import { UI_COPY } from '../i18n/translations';
import type {
  AdvertisementItem,
  CommunityEvent,
  IslandPlace,
  Language,
  MainSection,
  NewsArticle,
  PageSectionConfig,
  SiteConfigPayload,
  SitePartner,
} from '../types/vsg';
import {
  getOrderedSectionsForPage,
  mergePageConfigurationWithDefaults,
} from '../utils/aboutAndPageBuilder';
import { pickLocalizedText, sanitizeExternalUrl } from '../utils/vsgLogic';
import { BrandLogo } from './BrandLogo';
import { CustomEditorialSection } from './CustomEditorialSection';
import { IslandProfileSection } from './IslandProfileSection';
import { PartnersCarousel } from './PartnersCarousel';
import { ResilientImage } from './ResilientImage';
import { Button, GlassCard, ModalPortal, StatusIndicator } from './ui/GlassPrimitives';
import {
  EditorialReveal,
  useParallaxCapability,
} from './ui/ParallaxLayers';
import { TiltCard } from './ui/TiltCard';
import {
  PublicMaskedLine,
  PublicMediaAperture,
  PublicReveal,
} from './public/PublicMotion';
import {
  PUBLIC_CROSSFADE_DURATION_S,
  PUBLIC_MOTION_EASE,
} from '../utils/publicMotion';

interface HomeViewProps {
  lang: Language;
  siteConfig: SiteConfigPayload;
  news: NewsArticle[];
  events: CommunityEvent[];
  places: IslandPlace[];
  ads: AdvertisementItem[];
  partners: SitePartner[];
  pageSections?: PageSectionConfig[];
  onNavigate: (section: MainSection) => void;
}

type NewsFilterKind = 'all' | 'news' | 'announcement';

export function HomeView({
  lang,
  siteConfig,
  news,
  events,
  places,
  ads,
  partners,
  pageSections,
  onNavigate,
}: HomeViewProps) {
  const copy = UI_COPY[lang];
  const homeCfg = siteConfig.home;
  const heroLayout = siteConfig.appearance?.heroLayout || 'split';
  const prefersReduced = useReducedMotion();
  const { enabled: parallaxEnabled, scaleFactor } = useParallaxCapability();

  const [newsFilter, setNewsFilter] = useState<NewsFilterKind>('all');
  const [activeBulletin, setActiveBulletin] = useState<NewsArticle | null>(null);
  const [activeAttraction, setActiveAttraction] = useState<IslandPlace | null>(null);

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroSectionRef,
    offset: ['start start', 'end start'],
  });

  // Multi-layer hero parallax speeds:
  // Layer 1 (background aerial photo): subtle downward shift + scale breathe
  // Layer 2 (accent horizon coastline strip): mid-speed counter float
  // Layer 3 (foreground editorial hero): subtle lift
  const bgY = useTransform(heroScrollProgress, [0, 1], [0, Math.round(58 * scaleFactor)]);
  const bgScale = useTransform(
    heroScrollProgress,
    [0, 1],
    parallaxEnabled ? [1.06, 1.0] : [1, 1],
  );
  const foregroundY = useTransform(
    heroScrollProgress,
    [0, 1],
    [0, Math.round(-8 * scaleFactor)],
  );
  const overlayOpacity = useTransform(heroScrollProgress, [0, 1], [1, 0.78]);

  useEffect(() => {
    if (!activeBulletin && !activeAttraction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveBulletin(null);
        setActiveAttraction(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeBulletin, activeAttraction]);

  const orderedSections = useMemo(
    () =>
      getOrderedSectionsForPage(
        mergePageConfigurationWithDefaults('home', pageSections),
      ),
    [pageSections],
  );

  const resolvedHero = resolveAuthenticGoidhooImage(
    homeCfg.heroImageUrl,
    homeCfg.heroImageCredit,
  );
  const heroCredit = resolvedHero.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT;

  const resolvedBulletinImage = useMemo(
    () =>
      activeBulletin?.imageUrl
        ? resolveAuthenticGoidhooImage(activeBulletin.imageUrl, activeBulletin.imageCredit)
        : null,
    [activeBulletin?.imageCredit, activeBulletin?.imageUrl],
  );

  const resolvedAttractionImage = useMemo(
    () =>
      activeAttraction
        ? resolveAuthenticGoidhooImage(activeAttraction.imageUrl, activeAttraction.imageCredit)
        : null,
    [activeAttraction],
  );

  const importantNotice = news.find((n) => n.isPublished && n.priority === 'important');
  const allPublishedNews = useMemo(() => news.filter((n) => n.isPublished), [news]);
  const filteredNews = useMemo(() => {
    if (!homeCfg.showNewsSection) return [];
    const list =
      newsFilter === 'all'
        ? allPublishedNews
        : allPublishedNews.filter((n) => n.kind === newsFilter);
    return list.slice(0, 6);
  }, [allPublishedNews, homeCfg.showNewsSection, newsFilter]);

  const upcomingEvents = homeCfg.showEventsSection
    ? events.filter((e) => e.isPublished).slice(0, 4)
    : [];
  const homeAd = ads.find((a) => a.isActive && a.placement === 'home_banner');

  const showNewsroom = homeCfg.showNewsSection;
  const showUpcomingEvents = homeCfg.showEventsSection;

  const scrollToBelowHero = () => {
    const el = heroSectionRef.current?.nextElementSibling;
    if (el) {
      el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const renderHomeSection = (sec: PageSectionConfig) => {
    switch (sec.type) {
      case 'home_important_notice':
        if (!importantNotice) return null;
        return (
          <div
            key={sec.id}
            role="region"
            aria-label="Important island announcement"
            className="glass-surface liquid-specular rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-amber-500/35"
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <Bell className="w-4 h-4 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
              <button
                type="button"
                onClick={() => setActiveBulletin(importantNotice)}
                className="text-start text-sm text-slate-800 dark:text-slate-100 hover:underline cursor-pointer truncate sm:whitespace-normal"
              >
                <span className="font-semibold">
                  {pickLocalizedText(lang, importantNotice.titleEn, importantNotice.titleDv)}
                </span>
                {importantNotice.summaryEn && (
                  <span className="text-slate-600 dark:text-slate-300">
                    {' — '}
                    {pickLocalizedText(lang, importantNotice.summaryEn, importantNotice.summaryDv)}
                  </span>
                )}
              </button>
            </div>
            <StatusIndicator
              tone="warning"
              label={lang === 'dv' ? 'މުހިންމު އިޢުލާން' : 'Island Notice'}
            />
          </div>
        );

      case 'home_hero':
        // Cinematic Full-Width Multi-Layer Parallax Hero
        return (
          <figure key={sec.id} ref={heroSectionRef} className="space-y-3">
        <div
          className={`relative rounded-[24px] sm:rounded-[32px] overflow-hidden border border-slate-900/15 dark:border-white/15 shadow-[0_32px_72px_-24px_rgba(2,8,23,0.62)] ${
            heroLayout === 'editorial'
              ? 'min-h-[500px] sm:min-h-[540px] lg:min-h-[580px]'
              : 'min-h-[460px] sm:min-h-[500px] lg:min-h-[540px]'
          } flex flex-col justify-between`}
        >
          {/* Depth Layer 1: Authentic Aerial Shaviyani Goidhoo Photography */}
          <motion.div
            style={parallaxEnabled ? { y: bgY, scale: bgScale } : undefined}
            className="absolute inset-0 -z-20 will-change-transform"
          >
            <ResilientImage
              src={resolvedHero.url}
              alt="Aerial view of Shaviyani Goidhoo, Maldives"
              loading="eager"
              decoding="sync"
              className="w-full h-full object-cover object-center"
              fallbackLabel="Shaviyani Goidhoo, Maldives"
            />
          </motion.div>

          {/* Depth Layer 2: Natural Ocean-Horizon Contrast Scrim */}
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-gradient-to-b from-[#04101c]/70 via-[#04101c]/44 to-[#04101c]/90 sm:from-[#04101c]/52 sm:via-[#04101c]/18 sm:to-[#04101c]/88"
          />

          {/* Top Coordinates Bar inside Hero */}
          <div className="relative z-20 px-5 sm:px-8 lg:px-10 pt-5 pb-2 sm:pt-7 sm:pb-0 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200/90">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-y-0.5 gap-x-2 leading-snug">
              <span className="inline-flex items-center gap-2 font-medium">
                <MapPin className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                <span>{lang === 'dv' ? GOIDHOO_COORDS.atollDv : GOIDHOO_COORDS.atollEn}</span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline opacity-50">
                ·
              </span>
              <span dir="ltr" className="font-mono tabular-nums ltr-isolate text-teal-200/95 ps-[22px] sm:ps-0">
                {GOIDHOO_COORDS.dms}
              </span>
            </div>

            <span className="text-[11px] font-medium text-slate-200/85 hidden sm:inline">
              {lang === 'dv'
                ? 'ރަސްމީ ރަށު ޕޯޓަލް'
                : 'Official Community & Discovery Portal'}
            </span>
          </div>

          {/* Foreground Layer 3: Editorial Content */}
          <motion.div
            style={parallaxEnabled ? { y: foregroundY, opacity: overlayOpacity } : undefined}
            className="relative z-10 px-4 sm:px-8 lg:px-10 py-4 sm:py-8 lg:py-10 mt-auto will-change-transform"
          >
            {/* Headline, Editorial Subtitle & Primary CTAs inside layered Liquid Glass Panel */}
            <div
              className={`glass-panel-hero liquid-specular rounded-2xl p-4 sm:p-7 lg:p-8 ${
                heroLayout === 'editorial'
                  ? 'max-w-3xl mx-auto text-center space-y-3.5 sm:space-y-5 flex flex-col items-center'
                  : 'max-w-2xl space-y-3.5 sm:space-y-5 flex flex-col items-start text-start'
              }`}
            >
              <div className="mb-1">
                <BrandLogo size="hero" surface="dark" />
              </div>
              <h1 className="text-[clamp(2.1rem,4.5vw,3.85rem)] font-extrabold tracking-[-0.025em] text-white leading-[1.06] drop-shadow-sm text-balance">
                <PublicMaskedLine delay={0.08}>
                  {pickLocalizedText(lang, homeCfg.heroTitleEn, homeCfg.heroTitleDv)}
                </PublicMaskedLine>
              </h1>

              <p
                className={`text-sm sm:text-base lg:text-[17px] text-slate-100/90 leading-relaxed max-w-[60ch] text-pretty ${
                  heroLayout === 'editorial' ? 'mx-auto' : ''
                }`}
              >
                {pickLocalizedText(lang, homeCfg.heroSubtitleEn, homeCfg.heroSubtitleDv)}
              </p>

              <div
                className={`flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1 w-full sm:w-auto ${
                  heroLayout === 'editorial' ? 'sm:justify-center' : ''
                }`}
              >
                <Button
                  size="lg"
                  className="w-full sm:w-auto justify-center"
                  onClick={() => onNavigate('marketplace')}
                >
                  {pickLocalizedText(
                    lang,
                    homeCfg.heroPrimaryCtaEn || copy.exploreMarketplace,
                    homeCfg.heroPrimaryCtaDv || copy.exploreMarketplace,
                  )}
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="w-full sm:w-auto min-h-[46px] px-5 py-3 rounded-2xl inline-flex items-center justify-center text-sm font-medium text-white bg-slate-950/55 hover:bg-slate-950/75 border border-white/28 transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] cursor-pointer text-center"
                >
                  {pickLocalizedText(
                    lang,
                    homeCfg.heroSecondaryCtaEn || copy.aboutIslandCta,
                    homeCfg.heroSecondaryCtaDv || copy.aboutIslandCta,
                  )}
                </button>
              </div>
            </div>

            {/* Bottom Notice + Restrained Scroll Indicator */}
            <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-white/15 flex items-end sm:items-center justify-between gap-4">
              <p className="text-[11px] sm:text-xs text-slate-200/85 leading-relaxed max-w-4xl">
                {pickLocalizedText(lang, homeCfg.featuredNoticeEn, homeCfg.featuredNoticeDv)}
              </p>

              <button
                type="button"
                onClick={scrollToBelowHero}
                aria-label={lang === 'dv' ? 'ތިރިއަށް ސްކްރޯލް ކުރޭ' : 'Scroll to island updates'}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-white/85 hover:text-teal-300 transition-colors cursor-pointer shrink-0"
              >
                <span className="hidden sm:inline">
                  {lang === 'dv' ? 'ތިރިއަށް' : 'Scroll'}
                </span>
                <span className="w-7 h-7 rounded-full bg-slate-950/50 border border-white/25 flex items-center justify-center transition-transform duration-150 group-hover:translate-y-0.5">
                  <ChevronDown className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          </motion.div>
        </div>

        {/* Photo Credit Caption Directly Below Hero */}
        <figcaption className="px-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {lang === 'dv'
              ? 'ށ. ގޮއިދޫ، ދިވެހިރާއްޖެ — ޙަޤީޤީ މަތީން ނަގާފައިވާ ފޮޓޯ'
              : 'Shaviyani Goidhoo, Maldives — Authentic aerial photograph'}
          </span>
          <span dir="ltr" className="ltr-isolate">
            {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
            {heroCredit}
          </span>
        </figcaption>
      </figure>
        );

      case 'home_partners':
        if (!siteConfig.partners?.showSection) return null;
        return (
        <PartnersCarousel
          key={sec.id}
          partners={partners}
          lang={lang}
          titleEn={siteConfig.partners.titleEn}
          titleDv={siteConfig.partners.titleDv}
          categoryFilter={siteConfig.partners.categoryFilter}
          speedSeconds={siteConfig.partners.speedSeconds}
          direction={siteConfig.partners.direction}
          pauseOnHover={siteConfig.partners.pauseOnHover}
          logoHeightPx={siteConfig.partners.logoHeightPx}
          logoMaxWidthPx={siteConfig.partners.logoMaxWidthPx}
          itemGapPx={siteConfig.partners.itemGapPx}
          stripPaddingPx={siteConfig.partners.stripPaddingPx}
        />
        );

      case 'home_ad_banner':
        if (!homeCfg.showAds || !homeAd) return null;
        return (
        <EditorialReveal key={sec.id}>
          <section aria-label="Community sponsor notice">
            <GlassCard variant="solid" interactive className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {homeAd.imageUrl && (
                  <ResilientImage
                    src={homeAd.imageUrl}
                    alt={homeAd.titleEn}
                    className="w-16 h-12 rounded-xl object-cover shrink-0 border border-slate-900/10 dark:border-white/10"
                  />
                )}
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'dv' ? 'ސްޕޮންސަރ' : 'Sponsored'} · {homeAd.sponsorName}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {pickLocalizedText(lang, homeAd.titleEn, homeAd.titleDv)}
                  </p>
                </div>
              </div>
              {sanitizeExternalUrl(homeAd.targetUrl) && (
                <a
                  href={sanitizeExternalUrl(homeAd.targetUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline whitespace-nowrap shrink-0"
                >
                  {lang === 'dv' ? 'ބައްލަވާ' : 'Visit Sponsor'}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </GlassCard>
          </section>
        </EditorialReveal>
        );

      case 'home_news_events': {
        if (!showNewsroom && !showUpcomingEvents) return null;
        const blockOrder =
          sec.blockOrder && sec.blockOrder.length >= 2
            ? sec.blockOrder
            : ['newsroom', 'events'];
        return (
        <section
          key={sec.id}
          aria-label="Island newsroom and upcoming events"
          className={`grid grid-cols-1 ${
            showNewsroom && showUpcomingEvents ? 'lg:grid-cols-12' : ''
          } gap-8 items-stretch`}
        >
          {blockOrder.map((blk) => {
            if (blk === 'newsroom' && showNewsroom) {
              return (
            <EditorialReveal
              key="newsroom"
              className={
                showUpcomingEvents
                  ? 'lg:col-span-7 flex flex-col gap-5 h-full'
                  : 'flex flex-col gap-5 h-full'
              }
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:min-h-[68px]">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl glass-control flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                      <Newspaper className="w-4 h-4" />
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight dark:tracking-[-0.018em] text-slate-900 dark:text-slate-50">
                      {copy.newsroomTitle}
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {lang === 'dv'
                      ? 'ށ. ގޮއިދޫގެ ރަސްމީ ޚަބަރުތަކާއި މުހިންމު އިޢުލާނުތައް.'
                      : 'Official island bulletins, civic notices, and community updates.'}
                  </p>
                </div>

                {/* Refined Glass Category Filters */}
                <div
                  role="tablist"
                  aria-label="Filter newsroom bulletins"
                  className="glass-control rounded-xl p-1 inline-flex items-center gap-1 self-start sm:self-center shrink-0"
                >
                  {(
                    [
                      { id: 'all', en: 'All', dv: 'ހުރިހާ' },
                      { id: 'news', en: 'News', dv: 'ޚަބަރު' },
                      { id: 'announcement', en: 'Announcements', dv: 'އިޢުލާން' },
                    ] as const
                  ).map((tab) => {
                    const active = newsFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setNewsFilter(tab.id)}
                        className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'text-teal-700 dark:text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="news-filter-indicator"
                            transition={{ duration: PUBLIC_CROSSFADE_DURATION_S + 0.08, ease: PUBLIC_MOTION_EASE }}
                            className="absolute inset-0 rounded-lg bg-white/90 dark:bg-white/14 shadow-sm border border-slate-900/8 dark:border-white/12 -z-10"
                          />
                        )}
                        {lang === 'dv' ? tab.dv : tab.en}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredNews.length > 0 ? (
                <div className="space-y-4">
                  {filteredNews.map((item, idx) => {
                    const resolvedItemImage = item.imageUrl
                      ? resolveAuthenticGoidhooImage(item.imageUrl, item.imageCredit)
                      : null;
                    const isLead = idx === 0;
                    const isBreaking = item.priority === 'important';

                    if (isLead) {
                      return (
                        <TiltCard key={item.id} maxTiltDeg={3}>
                          <GlassCard
                            variant="dashboard"
                            interactive
                            className={`p-5 space-y-3.5 ${
                              isBreaking ? 'border-amber-500/40' : ''
                            }`}
                          >
                            {resolvedItemImage && (
                              <figure className="space-y-1.5">
                                <PublicMediaAperture
                                  depth={12}
                                  className="h-56 sm:h-64 rounded-xl border border-slate-900/10 dark:border-white/10 group"
                                >
                                  <ResilientImage
                                    src={resolvedItemImage.url}
                                    alt={pickLocalizedText(lang, item.titleEn, item.titleDv)}
                                    className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover:scale-[1.035]"
                                  />
                                  <div
                                    aria-hidden="true"
                                    className="absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-transparent pointer-events-none"
                                  />
                                </PublicMediaAperture>
                                <figcaption className="text-[11px] text-slate-500 dark:text-slate-400 flex justify-end">
                                  <span dir="ltr" className="ltr-isolate">
                                    {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                                    {resolvedItemImage.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT}
                                  </span>
                                </figcaption>
                              </figure>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                <span className="font-medium capitalize text-teal-700 dark:text-teal-300">
                                  {item.kind === 'announcement'
                                    ? lang === 'dv'
                                      ? 'އިޢުލާން'
                                      : 'Announcement'
                                    : lang === 'dv'
                                      ? 'ޚަބަރު'
                                      : 'News'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <StatusIndicator
                                  tone={isBreaking ? 'warning' : 'info'}
                                  label={
                                    isBreaking
                                      ? lang === 'dv'
                                        ? 'މުހިންމު'
                                        : 'Important'
                                      : lang === 'dv'
                                        ? 'ފާހަގަކޮށްލެވޭ'
                                        : 'Featured'
                                  }
                                />
                              </div>

                              <button
                                type="button"
                                onClick={() => setActiveBulletin(item)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                              >
                                {lang === 'dv' ? 'ތަފްޞީލު ކިޔާ' : 'Read Bulletin'}
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <h3 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                              {pickLocalizedText(lang, item.titleEn, item.titleDv)}
                            </h3>

                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                              {pickLocalizedText(
                                lang,
                                item.summaryEn || item.bodyEn,
                                item.summaryDv || item.bodyDv,
                              )}
                            </p>
                          </GlassCard>
                        </TiltCard>
                      );
                    }

                    return (
                      <PublicReveal key={item.id} index={idx} yOffset={12}>
                      <GlassCard
                        variant="dashboard"
                        interactive
                        className={`p-4 flex flex-col sm:flex-row gap-4 items-stretch ${
                          isBreaking ? 'border-amber-500/40' : ''
                        }`}
                      >
                        {resolvedItemImage && (
                          <div className="sm:w-36 h-36 sm:h-auto rounded-xl overflow-hidden shrink-0 border border-slate-900/10 dark:border-white/10 group">
                            <ResilientImage
                              src={resolvedItemImage.url}
                              alt={pickLocalizedText(lang, item.titleEn, item.titleDv)}
                              className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                            />
                          </div>
                        )}
                        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-medium capitalize text-teal-700 dark:text-teal-300">
                                {item.kind === 'announcement'
                                  ? lang === 'dv'
                                    ? 'އިޢުލާން'
                                    : 'Announcement'
                                  : lang === 'dv'
                                    ? 'ޚަބަރު'
                                    : 'News'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <StatusIndicator
                                tone={isBreaking ? 'warning' : 'neutral'}
                                label={
                                  isBreaking
                                    ? lang === 'dv'
                                      ? 'މުހިންމު'
                                      : 'Important'
                                    : lang === 'dv'
                                      ? 'އަޕްޑޭޓް'
                                      : 'Update'
                                }
                              />
                            </div>
                            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                              {pickLocalizedText(lang, item.titleEn, item.titleDv)}
                            </h3>
                            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                              {pickLocalizedText(
                                lang,
                                item.summaryEn || item.bodyEn,
                                item.summaryDv || item.bodyDv,
                              )}
                            </p>
                          </div>
                          <div className="flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() => setActiveBulletin(item)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                            >
                              {lang === 'dv' ? 'ތަފްޞީލު ކިޔާ' : 'Read Bulletin'}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </GlassCard>
                      </PublicReveal>
                    );
                  })}
                </div>
              ) : (
                <GlassCard variant="solid" className="p-6 flex-1 flex items-center">
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {copy.noNewsYet}
                  </p>
                </GlassCard>
              )}
            </EditorialReveal>
              );
            }

            if (blk === 'events' && showUpcomingEvents) {
              return (
            <EditorialReveal
              key="events"
              delay={0.08}
              className={
                showNewsroom
                  ? 'lg:col-span-5 flex flex-col gap-5 h-full'
                  : 'flex flex-col gap-5 h-full'
              }
            >
              <div className="flex flex-col gap-5 flex-1 h-full">
                <div className="space-y-1 sm:min-h-[68px] flex flex-col justify-center">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl glass-control flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                      <Calendar className="w-4 h-4" />
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight dark:tracking-[-0.018em] text-slate-900 dark:text-slate-50">
                      {copy.upcomingEventsTitle}
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {lang === 'dv'
                      ? 'ރަށުގައި ބޭއްވޭ އިޖުތިމާޢީ ހަރަކާތްތަކާއި ބައްދަލުވުންތައް.'
                      : 'Scheduled island gatherings, workshops, and community programmes.'}
                  </p>
                </div>

                {upcomingEvents.length > 0 ? (
                  <div className="space-y-3.5">
                    {upcomingEvents.map((ev, evIdx) => (
                      <PublicReveal key={ev.id} index={evIdx} yOffset={12}>
                      <GlassCard variant="solid" interactive className="p-5 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span dir="ltr" className="font-mono font-medium tabular-nums ltr-isolate text-teal-700 dark:text-teal-300">
                            {ev.eventDate}
                          </span>
                          {ev.startTime && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span dir="ltr" className="font-mono tabular-nums ltr-isolate">
                                {ev.startTime}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                            <span>{pickLocalizedText(lang, ev.locationEn, ev.locationDv)}</span>
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {pickLocalizedText(lang, ev.titleEn, ev.titleDv)}
                        </h3>
                        {ev.descriptionEn && (
                          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                            {pickLocalizedText(lang, ev.descriptionEn, ev.descriptionDv)}
                          </p>
                        )}
                      </GlassCard>
                      </PublicReveal>
                    ))}
                  </div>
                ) : (
                  <GlassCard variant="solid" className="p-6 flex-1 flex items-center">
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {copy.noEventsYet}
                    </p>
                  </GlassCard>
                )}
              </div>
            </EditorialReveal>
              );
            }

            return null;
          })}
        </section>
        );
      }

      case 'home_island_profile':
        return (
          <IslandProfileSection
            key={sec.id}
            lang={lang}
            about={siteConfig.about}
            places={places}
            blockOrder={sec.blockOrder}
            onSelectPlace={setActiveAttraction}
          />
        );

      case 'custom_editorial':
        return (
          <CustomEditorialSection
            key={sec.id}
            section={sec}
            lang={lang}
            onNavigate={onNavigate}
          />
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-14 sm:space-y-16 pb-14">
      {orderedSections.map((sec) => renderHomeSection(sec))}

      {/* Full Bulletin Liquid Glass Modal */}
      <ModalPortal>
        <AnimatePresence>
          {activeBulletin && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={pickLocalizedText(lang, activeBulletin.titleEn, activeBulletin.titleDv)}
              onClick={(e) => {
                if (e.target === e.currentTarget) setActiveBulletin(null);
              }}
              className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-4"
            >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="glass-panel-strong liquid-specular w-full max-w-2xl max-h-[90svh] overflow-y-auto no-scrollbar rounded-3xl p-6 sm:p-7 space-y-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {activeBulletin.kind === 'announcement'
                        ? lang === 'dv'
                          ? 'އިޢުލާން'
                          : 'Announcement'
                        : lang === 'dv'
                          ? 'ޚަބަރު'
                          : 'News'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <StatusIndicator
                      tone={activeBulletin.priority === 'important' ? 'warning' : 'info'}
                      label={
                        activeBulletin.priority === 'important'
                          ? lang === 'dv'
                            ? 'މުހިންމު'
                            : 'Important'
                          : lang === 'dv'
                            ? 'އަޕްޑޭޓް'
                            : 'Update'
                      }
                    />
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
                    {pickLocalizedText(lang, activeBulletin.titleEn, activeBulletin.titleDv)}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close bulletin"
                  onClick={() => setActiveBulletin(null)}
                  className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {resolvedBulletinImage && (
                <figure className="space-y-1.5">
                  <div className="h-56 sm:h-64 rounded-2xl overflow-hidden border border-slate-900/10 dark:border-white/10">
                    <ResilientImage
                      src={resolvedBulletinImage.url}
                      alt={pickLocalizedText(lang, activeBulletin.titleEn, activeBulletin.titleDv)}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <figcaption className="text-[11px] text-slate-500 dark:text-slate-400 text-end">
                    <span dir="ltr" className="ltr-isolate">
                      {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                      {resolvedBulletinImage.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT}
                    </span>
                  </figcaption>
                </figure>
              )}

              <div className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                {pickLocalizedText(
                  lang,
                  activeBulletin.bodyEn || activeBulletin.summaryEn,
                  activeBulletin.bodyDv || activeBulletin.summaryDv,
                )}
              </div>
            </motion.div>
          </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
      {/* Attraction Detail Liquid Glass Modal */}
      <ModalPortal>
        <AnimatePresence>
          {activeAttraction && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={activeAttraction.nameEn}
              onClick={(e) => {
                if (e.target === e.currentTarget) setActiveAttraction(null);
              }}
              className="fixed inset-0 z-[80] bg-slate-950/75 flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="glass-panel-strong liquid-specular w-full max-w-xl max-h-[90svh] overflow-y-auto no-scrollbar rounded-3xl overflow-hidden"
              >
                <div className="relative h-56">
                  <ResilientImage
                    src={resolvedAttractionImage?.url ?? ''}
                    alt={activeAttraction.nameEn}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Close attraction details"
                    onClick={() => setActiveAttraction(null)}
                    className="absolute top-3 end-3 w-9 h-9 rounded-full bg-slate-950/75 text-white flex items-center justify-center hover:bg-slate-950/90 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="px-6 py-2.5 border-b border-slate-900/10 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400">
                  <span dir="ltr" className="ltr-isolate">
                    {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                    {resolvedAttractionImage?.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT}
                  </span>
                </div>
                <div className="p-6 space-y-3">
                  <p className="text-xs text-teal-600 dark:text-teal-400 font-mono tabular-nums">
                    {activeAttraction.category} ·{' '}
                    <span dir="ltr" className="ltr-isolate">
                      {activeAttraction.latitude.toFixed(5)}, {activeAttraction.longitude.toFixed(5)}
                    </span>
                  </p>
                  <h3 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {pickLocalizedText(lang, activeAttraction.nameEn, activeAttraction.nameDv)}
                  </h3>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {pickLocalizedText(lang, activeAttraction.summaryEn, activeAttraction.summaryDv)}
                  </p>
                  {activeAttraction.historyEn && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-900/10 dark:border-white/10">
                      {pickLocalizedText(lang, activeAttraction.historyEn, activeAttraction.historyDv)}
                    </p>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
}
