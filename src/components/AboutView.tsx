import { useEffect, useMemo } from 'react';
import {
  Compass,
  ExternalLink,
  Globe,
  Handshake,
  HeartHandshake,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  Newspaper,
  Store,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AUTHENTIC_IMAGES,
  DEFAULT_GOIDHOO_PHOTO_CREDIT,
  DEFAULT_TEAM_MEMBERS,
  resolveAuthenticGoidhooImage,
} from '../data/goidhooAuthentic';
import type {
  IslandPlace,
  Language,
  MainSection,
  PageSectionConfig,
  SiteConfigPayload,
  TeamMember,
} from '../types/vsg';
import {
  getOrderedSectionsForPage,
  getVisibleTeamMembers,
  mergePageConfigurationWithDefaults,
  sanitizeMediaImageUrl,
} from '../utils/aboutAndPageBuilder';
import { pickLocalizedText, sanitizeExternalUrl, sanitizeMailtoHref } from '../utils/vsgLogic';
import { BrandLogo } from './BrandLogo';
import { CustomEditorialSection } from './CustomEditorialSection';
import { JoinOurTeamForm } from './JoinOurTeamForm';
import { ResilientImage } from './ResilientImage';
import { GlassCard, ModalPortal, SectionHeader } from './ui/GlassPrimitives';
import { EditorialReveal } from './ui/ParallaxLayers';
import { TiltCard } from './ui/TiltCard';
import {
  PublicMaskedLine,
  PublicMediaAperture,
  PublicReveal,
  PublicScrollDriftItem,
} from './public/PublicMotion';

interface AboutViewProps {
  lang: Language;
  siteConfig: SiteConfigPayload;
  places: IslandPlace[];
  teamMembers?: TeamMember[];
  pageSections?: PageSectionConfig[];
  activePlace: IslandPlace | null;
  onSelectPlace: (place: IslandPlace | null) => void;
  onNavigate?: (section: MainSection) => void;
}

const FOCUS_ICON_MAP: Record<string, typeof Compass> = {
  Compass,
  Store,
  MapPin,
  Newspaper,
  Globe,
};

function getInitials(name: string, position: string): string {
  const source = name.trim() || position.trim() || 'VSG';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AboutView({
  lang,
  siteConfig,
  teamMembers = DEFAULT_TEAM_MEMBERS,
  pageSections,
  activePlace,
  onSelectPlace,
  onNavigate,
}: AboutViewProps) {
  const about = siteConfig.about;

  useEffect(() => {
    if (!activePlace) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelectPlace(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePlace, onSelectPlace]);

  const orderedSections = useMemo(
    () =>
      getOrderedSectionsForPage(
        mergePageConfigurationWithDefaults('about', pageSections),
      ),
    [pageSections],
  );

  const publishedTeam = useMemo(
    () => getVisibleTeamMembers(teamMembers, false),
    [teamMembers],
  );

  const resolvedHero = useMemo(() => {
    const raw = about.aboutHeroImageUrl?.trim();
    if (raw && raw.startsWith('data:image/')) {
      return { url: raw, credit: about.aboutHeroImageCredit };
    }
    return resolveAuthenticGoidhooImage(
      raw || AUTHENTIC_IMAGES.reefLagoon,
      about.aboutHeroImageCredit,
    );
  }, [about.aboutHeroImageCredit, about.aboutHeroImageUrl]);

  const resolvedStoryImg = useMemo(() => {
    const raw = about.storyImageUrl?.trim();
    if (raw && raw.startsWith('data:image/')) {
      return { url: raw, credit: about.storyImageCredit };
    }
    return resolveAuthenticGoidhooImage(
      raw || AUTHENTIC_IMAGES.boduMagu,
      about.storyImageCredit,
    );
  }, [about.storyImageCredit, about.storyImageUrl]);

  const resolvedActivePlaceImage = useMemo(
    () =>
      activePlace
        ? resolveAuthenticGoidhooImage(activePlace.imageUrl, activePlace.imageCredit)
        : null,
    [activePlace],
  );

  const renderSection = (sec: PageSectionConfig) => {
    switch (sec.type) {
      case 'about_intro': {
        const heroTitle = pickLocalizedText(
          lang,
          about.aboutHeroTitleEn || sec.titleEn,
          about.aboutHeroTitleDv || sec.titleDv,
        );
        const introHeading = pickLocalizedText(
          lang,
          about.introSectionTitleEn || sec.titleEn,
          about.introSectionTitleDv || sec.titleDv,
        );
        const paragraphs =
          lang === 'dv' && about.introDv
            ? [about.introDv]
            : about.introParagraphsEn && about.introParagraphsEn.length > 0
              ? about.introParagraphsEn
              : [about.introEn];

        return (
          <div key={sec.id} className="space-y-8">
            {/* Editorial Parallax Hero Banner */}
            <figure className="space-y-2.5">
              <div className="relative rounded-3xl overflow-hidden border border-slate-900/15 dark:border-white/14 shadow-[0_24px_56px_-22px_rgba(2,8,23,0.5)] min-h-[260px] sm:min-h-[340px] flex items-end">
                <PublicMediaAperture depth={18} className="absolute inset-0 -z-20">
                  <ResilientImage
                    src={resolvedHero.url}
                    alt="Turquoise lagoon and shoreline of Shaviyani Goidhoo"
                    className="w-full h-full object-cover"
                  />
                </PublicMediaAperture>
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 bg-gradient-to-t from-[#04101c]/88 via-[#04101c]/42 to-[#04101c]/16"
                />
                <div className="relative z-10 p-6 sm:p-8 lg:p-10 max-w-3xl space-y-3 text-white">
                  <div className="pb-1">
                    <BrandLogo size="lg" surface="dark" />
                  </div>
                  <p className="text-xs font-medium text-teal-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    {lang === 'dv' ? 'ށ. ގޮއިދޫ — ދިވެހިރާއްޖެ' : 'Shaviyani Goidhoo, Maldives'}
                  </p>
                  <h1 className="text-2xl sm:text-4xl font-extrabold tracking-[-0.025em]">
                    <PublicMaskedLine delay={0.06}>
                      {heroTitle}
                    </PublicMaskedLine>
                  </h1>
                  {sec.subtitleEn && (
                    <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                      {pickLocalizedText(lang, sec.subtitleEn, sec.subtitleDv)}
                    </p>
                  )}
                </div>
              </div>
              <figcaption className="px-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-end">
                <span dir="ltr" className="ltr-isolate">
                  {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                  {resolvedHero.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT}
                </span>
              </figcaption>
            </figure>

            {/* Section 1: About Visit Shaviyani Goidhoo */}
            <EditorialReveal>
              <GlassCard variant="dashboard" className="p-6 sm:p-8 lg:p-10 space-y-5">
                <SectionHeader
                  kicker={lang === 'dv' ? 'އަޅުގަނޑުމެންގެ މަސައްކަތް' : 'Island Initiative'}
                  title={introHeading}
                />
                <div className="space-y-4 text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed max-w-4xl">
                  {paragraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>
              </GlassCard>
            </EditorialReveal>
          </div>
        );
      }

      case 'about_story': {
        const storyHeading = pickLocalizedText(
          lang,
          about.storySectionTitleEn || sec.titleEn,
          about.storySectionTitleDv || sec.titleDv,
        );
        const storyParagraphs =
          lang === 'dv' && about.storyDv
            ? [about.storyDv]
            : about.storyParagraphsEn && about.storyParagraphsEn.length > 0
              ? about.storyParagraphsEn
              : [];

        return (
          <EditorialReveal key={sec.id}>
            <section aria-label={storyHeading}>
              <GlassCard variant="solid" className="overflow-hidden">
                <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  <div className="lg:col-span-5 flex flex-col justify-between bg-slate-950/5 dark:bg-black/20">
                    <PublicMediaAperture depth={14} className="h-64 sm:h-72 lg:h-full lg:min-h-[340px]">
                      <ResilientImage
                        src={resolvedStoryImg.url}
                        alt="Bodu Magu and village street in Shaviyani Goidhoo"
                        className="w-full h-full object-cover"
                      />
                    </PublicMediaAperture>
                    <div className="px-4 py-2 border-t border-slate-900/8 dark:border-white/8 text-[11px] text-slate-500 dark:text-slate-400 text-end">
                      <span dir="ltr" className="ltr-isolate">
                        {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                        {resolvedStoryImg.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT}
                      </span>
                    </div>
                  </div>

                  <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 space-y-4 flex flex-col justify-center">
                    <SectionHeader
                      kicker={lang === 'dv' ? 'ފެށުނު ގޮތް' : 'How It Started'}
                      title={storyHeading}
                    />
                    <div className="space-y-4 text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                      {storyParagraphs.map((paragraph, index) => (
                        <p key={index}>{paragraph}</p>
                      ))}
                    </div>
                  </div>
                </div>
              </GlassCard>
            </section>
          </EditorialReveal>
        );
      }

      case 'about_mission_vision': {
        const order =
          sec.blockOrder && sec.blockOrder.length >= 2
            ? sec.blockOrder
            : ['mission', 'vision'];
        return (
          <EditorialReveal key={sec.id}>
            <section aria-label={sec.titleEn} className="space-y-5">
              <SectionHeader
                kicker={lang === 'dv' ? 'މަޤްޞަދު' : 'Purpose & Direction'}
                title={pickLocalizedText(
                  lang,
                  about.missionVisionTitleEn || sec.titleEn,
                  about.missionVisionTitleDv || sec.titleDv,
                )}
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {order.map((blockKey) => {
                  const isMission = blockKey === 'mission';
                  const blockTitle = isMission
                    ? pickLocalizedText(
                        lang,
                        about.missionTitleEn || 'Our Mission',
                        about.missionTitleDv || 'އަޅުގަނޑުމެންގެ މަޤްޞަދު',
                      )
                    : pickLocalizedText(
                        lang,
                        about.visionTitleEn || 'Our Vision',
                        about.visionTitleDv || 'އަޅުގަނޑުމެންގެ ތަޞައްވުރު',
                      );
                  const blockBody = isMission
                    ? pickLocalizedText(lang, about.missionEn, about.missionDv)
                    : pickLocalizedText(lang, about.visionEn, about.visionDv);

                  return (
                    <GlassCard key={blockKey} variant="dashboard" className="p-6 sm:p-7 space-y-3 h-full">
                      <div className="flex items-center gap-2.5 text-teal-700 dark:text-teal-300">
                        {isMission ? (
                          <Compass className="w-5 h-5 shrink-0" />
                        ) : (
                          <Globe className="w-5 h-5 shrink-0" />
                        )}
                        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {blockTitle}
                        </h3>
                      </div>
                      <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                        {blockBody}
                      </p>
                    </GlassCard>
                  );
                })}
              </div>
            </section>
          </EditorialReveal>
        );
      }

      case 'about_focus_areas': {
        const items = about.focusItems ?? [];
        if (items.length === 0) return null;
        return (
          <EditorialReveal key={sec.id}>
            <section aria-label={sec.titleEn} className="space-y-5">
              <SectionHeader
                kicker={lang === 'dv' ? 'މައިގަނޑު ދާއިރާތައް' : 'Core Pillars'}
                title={pickLocalizedText(
                  lang,
                  about.focusTitleEn || sec.titleEn,
                  about.focusTitleDv || sec.titleDv,
                )}
                description={pickLocalizedText(
                  lang,
                  about.focusSubtitleEn,
                  about.focusSubtitleDv,
                )}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-5">
                {items.map((item, idx) => {
                  const Icon = FOCUS_ICON_MAP[item.iconName ?? 'Compass'] || Compass;
                  const total = items.length;
                  const remainderLg = total % 3;
                  const isLastTwoOfFive = remainderLg === 2 && idx >= total - 2;
                  const isLastOneOfFour = remainderLg === 1 && total > 1 && idx === total - 1;
                  const isOddLastSm = total % 2 === 1 && total > 1 && idx === total - 1;
                  const spanClass = `${isOddLastSm ? 'sm:col-span-2 ' : ''}${
                    isLastTwoOfFive
                      ? 'lg:col-span-3'
                      : isLastOneOfFour
                        ? 'lg:col-span-6'
                        : 'lg:col-span-2'
                  }`;
                  return (
                    <PublicScrollDriftItem key={item.id} index={idx} intensity={0.45} className={`h-full ${spanClass}`}>
                    <TiltCard className="h-full rounded-2xl" maxTiltDeg={3.5}>
                    <GlassCard variant="dashboard" interactive className="p-6 space-y-3 h-full">
                      <div className="w-10 h-10 rounded-xl glass-control flex items-center justify-center text-teal-600 dark:text-teal-400">
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {pickLocalizedText(lang, item.titleEn, item.titleDv)}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {pickLocalizedText(lang, item.descriptionEn, item.descriptionDv)}
                      </p>
                    </GlassCard>
                    </TiltCard>
                    </PublicScrollDriftItem>
                  );
                })}
              </div>
            </section>
          </EditorialReveal>
        );
      }

      case 'about_team': {
        return (
          <EditorialReveal key={sec.id}>
            <section aria-label={sec.titleEn} className="space-y-5">
              <SectionHeader
                kicker={lang === 'dv' ? 'ޓީމު' : 'Contributors'}
                title={pickLocalizedText(
                  lang,
                  about.teamTitleEn || sec.titleEn,
                  about.teamTitleDv || sec.titleDv,
                )}
                description={pickLocalizedText(
                  lang,
                  about.teamSubtitleEn,
                  about.teamSubtitleDv,
                )}
              />

              {publishedTeam.length === 0 ? (
                <GlassCard variant="solid" className="p-6 text-center text-sm text-slate-600 dark:text-slate-300">
                  Team profiles are currently being updated.
                </GlassCard>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {publishedTeam.map((member, idx) => {
                    const hasName = member.name.trim().length > 0;
                    const displayHeading = hasName ? member.name.trim() : member.position;
                    const safePhotoUrl = sanitizeMediaImageUrl(member.photoUrl);
                    const hasPhoto = Boolean(safePhotoUrl);
                    const fbUrl = sanitizeExternalUrl(member.socialLinks?.facebook);
                    const igUrl = sanitizeExternalUrl(member.socialLinks?.instagram);
                    const liUrl = sanitizeExternalUrl(member.socialLinks?.linkedin);
                    const webUrl = sanitizeExternalUrl(member.socialLinks?.website);
                    const hasSocials = Boolean(fbUrl || igUrl || liUrl || webUrl);

                    return (
                      <PublicReveal key={member.id} index={idx} yOffset={12} className="h-full">
                      <GlassCard
                        variant="solid"
                        className="p-6 sm:p-7 flex flex-col justify-between gap-4 h-full"
                      >
                        <div className="space-y-4">
                          <div className="flex items-start gap-4">
                            {hasPhoto && safePhotoUrl ? (
                              <img
                                src={safePhotoUrl}
                                alt={displayHeading}
                                referrerPolicy="no-referrer"
                                className="w-16 h-16 rounded-2xl object-cover border border-slate-900/12 dark:border-white/15 shrink-0"
                              />
                            ) : (
                              <div
                                aria-hidden="true"
                                className="w-16 h-16 rounded-2xl bg-slate-900/6 dark:bg-white/8 border border-slate-900/10 dark:border-white/12 flex items-center justify-center text-base font-bold text-teal-700 dark:text-teal-300 shrink-0"
                              >
                                {hasName ? (
                                  getInitials(member.name, member.position)
                                ) : (
                                  <UserCheck className="w-6 h-6" />
                                )}
                              </div>
                            )}

                            <div className="min-w-0 space-y-1">
                              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                                {displayHeading}
                              </h3>
                              <p className="text-xs sm:text-sm font-medium text-teal-700 dark:text-teal-300">
                                {hasName
                                  ? member.position
                                  : lang === 'dv'
                                    ? 'ދަރުމަވެރި މަޤާމު — ބައިވެރިންނަށް ހުޅުވާލެވިފައި'
                                    : 'Team Role — Open for Community Contribution'}
                              </p>
                            </div>
                          </div>

                          {member.bio && (
                            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                              {member.bio}
                            </p>
                          )}

                          {member.responsibilities && member.responsibilities.length > 0 && (
                            <div className="space-y-1.5 pt-2 border-t border-slate-900/8 dark:border-white/8">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                                {lang === 'dv' ? 'ޒިންމާތައް' : 'Key Responsibilities'}
                              </p>
                              <ul className="space-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 list-disc ps-4">
                                {member.responsibilities.map((resp, idx) => (
                                  <li key={idx}>{resp}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        {hasSocials && (
                          <div className="pt-3 border-t border-slate-900/8 dark:border-white/8 flex flex-wrap items-center gap-3 text-xs">
                            {fbUrl && (
                              <a
                                href={fbUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-300"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Facebook</span>
                              </a>
                            )}
                            {igUrl && (
                              <a
                                href={igUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-300"
                              >
                                <Instagram className="w-3.5 h-3.5" />
                                <span>Instagram</span>
                              </a>
                            )}
                            {liUrl && (
                              <a
                                href={liUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-300"
                              >
                                <Linkedin className="w-3.5 h-3.5" />
                                <span>LinkedIn</span>
                              </a>
                            )}
                            {webUrl && (
                              <a
                                href={webUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-300"
                              >
                                <Globe className="w-3.5 h-3.5" />
                                <span>Website</span>
                              </a>
                            )}
                          </div>
                        )}
                      </GlassCard>
                      </PublicReveal>
                    );
                  })}
                </div>
              )}
            </section>
          </EditorialReveal>
        );
      }

      case 'about_voluntary': {
        const volHeading = pickLocalizedText(
          lang,
          about.voluntaryTitleEn || sec.titleEn,
          about.voluntaryTitleDv || sec.titleDv,
        );
        const volParagraphs =
          lang === 'dv' && about.voluntaryDv
            ? [about.voluntaryDv]
            : about.voluntaryParagraphsEn && about.voluntaryParagraphsEn.length > 0
              ? about.voluntaryParagraphsEn
              : [];

        return (
          <EditorialReveal key={sec.id}>
            <section aria-label={volHeading}>
              <GlassCard variant="solid" className="p-6 sm:p-8 lg:p-10 space-y-5">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl glass-control flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                    <HeartHandshake className="w-5 h-5" />
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {volHeading}
                  </h2>
                </div>
                <div className="space-y-4 text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed max-w-4xl">
                  {volParagraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
              </GlassCard>
            </section>
          </EditorialReveal>
        );
      }

      case 'about_join_team': {
        const joinHeading = pickLocalizedText(
          lang,
          about.joinTeamTitleEn || sec.titleEn,
          about.joinTeamTitleDv || sec.titleDv,
        );
        const joinParagraphs =
          lang === 'dv' && about.joinTeamDv
            ? [about.joinTeamDv]
            : about.joinTeamParagraphsEn && about.joinTeamParagraphsEn.length > 0
              ? about.joinTeamParagraphsEn
              : [];

        return (
          <EditorialReveal key={sec.id}>
            <section id="join-our-team" aria-label={joinHeading} className="space-y-6">
              <GlassCard variant="solid" className="p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2.5 text-teal-700 dark:text-teal-300 text-xs font-semibold uppercase tracking-[0.08em]">
                  <Handshake className="w-4 h-4 shrink-0" />
                  <span>
                    {pickLocalizedText(
                      lang,
                      about.joinTeamSubtitleEn || 'Join Our Team',
                      about.joinTeamSubtitleDv || 'ޓީމާ ގުޅިލައްވާ',
                    )}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  {joinHeading}
                </h2>
                <div className="space-y-3 text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed max-w-3xl">
                  {joinParagraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
              </GlassCard>

              <JoinOurTeamForm
                lang={lang}
                applicationsOpen={about.allowTeamApplications !== false}
              />
            </section>
          </EditorialReveal>
        );
      }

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
    <div className="space-y-12 pb-14">
      {orderedSections.map((sec) => renderSection(sec))}

      {/* Contact & Editorial Verification Notice */}
      <GlassCard variant="solid" className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>{lang === 'dv' ? 'ގުޅޭނެ މަޢުލޫމާތު' : 'Platform & Verification Notice'}</span>
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {pickLocalizedText(lang, about.councilNoteEn, about.councilNoteDv)}
          </p>
        </div>
        {about.contactEmail && sanitizeMailtoHref(about.contactEmail) && (
          <a
            href={sanitizeMailtoHref(about.contactEmail)!}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] hover:brightness-106 text-white text-xs font-medium shadow-[0_8px_18px_-6px_var(--accent-shadow),inset_0_1px_0_rgba(255,255,255,0.26)] border border-[color:var(--accent-border)] transition-all shrink-0"
          >
            <Mail className="w-3.5 h-3.5" />
            {about.contactEmail}
          </a>
        )}
      </GlassCard>

      {/* Place Detail Liquid Glass Modal */}
      <ModalPortal>
        <AnimatePresence>
          {activePlace && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label={activePlace.nameEn}
              onClick={(e) => {
                if (e.target === e.currentTarget) onSelectPlace(null);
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
                    src={resolvedActivePlaceImage?.url ?? ''}
                    alt={activePlace.nameEn}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Close place details"
                    onClick={() => onSelectPlace(null)}
                    className="absolute top-3 end-3 w-9 h-9 rounded-full bg-slate-950/75 text-white flex items-center justify-center hover:bg-slate-950/90 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="px-6 py-2.5 border-b border-slate-900/10 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400">
                  <span dir="ltr" className="ltr-isolate">
                    {lang === 'dv' ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Photo credit: '}
                    {resolvedActivePlaceImage?.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT}
                  </span>
                </div>
                <div className="p-6 space-y-3">
                  <p className="text-xs text-teal-600 dark:text-teal-400 font-mono tabular-nums">
                    {activePlace.category} ·{' '}
                    <span dir="ltr" className="ltr-isolate">
                      {activePlace.latitude.toFixed(5)}, {activePlace.longitude.toFixed(5)}
                    </span>
                  </p>
                  <h3 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {pickLocalizedText(lang, activePlace.nameEn, activePlace.nameDv)}
                  </h3>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {pickLocalizedText(lang, activePlace.summaryEn, activePlace.summaryDv)}
                  </p>
                  {activePlace.historyEn && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-900/10 dark:border-white/10">
                      {pickLocalizedText(lang, activePlace.historyEn, activePlace.historyDv)}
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
