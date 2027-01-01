import { Compass, Info, MapPin } from 'lucide-react';
import {
  AUTHENTIC_IMAGES,
  DEFAULT_GOIDHOO_PHOTO_CREDIT,
  GOIDHOO_COORDS,
  resolveAuthenticGoidhooImage,
} from '../data/goidhooAuthentic';
import type { IslandPlace, Language, SiteConfigPayload } from '../types/vsg';
import { pickLocalizedText } from '../utils/vsgLogic';
import { ResilientImage } from './ResilientImage';
import { GlassCard, SectionHeader } from './ui/GlassPrimitives';
import { TiltCard } from './ui/TiltCard';
import {
  PublicMediaAperture,
  PublicReveal,
  PublicScrollDriftItem,
} from './public/PublicMotion';

interface IslandProfileSectionProps {
  lang: Language;
  about: SiteConfigPayload['about'];
  places: IslandPlace[];
  blockOrder?: string[];
  onSelectPlace: (place: IslandPlace) => void;
}

export function IslandProfileSection({
  lang,
  about,
  places,
  blockOrder,
  onSelectPlace,
}: IslandProfileSectionProps) {
  const order =
    blockOrder && blockOrder.length > 0
      ? blockOrder.filter((key) => key !== 'map')
      : ['facts', 'history_tourism', 'landmarks'];

  return (
    <div className="space-y-7 sm:space-y-12">
      {order.map((blockKey) => {
        if (blockKey === 'facts') {
          return (
            <PublicReveal key="facts">
              <section aria-label="Shaviyani Goidhoo profile metrics" className="space-y-4 scroll-mt-24">
                <SectionHeader
                  title={lang === 'dv' ? 'ށ. ގޮއިދޫ' : 'Sh. Goidhoo'}
                  description={pickLocalizedText(lang, about.introEn, about.introDv)}
                />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  {[
                    {
                      labelEn: '2022 Census Population',
                      labelDv: '2022 ބޯހިމެނުމުގެ އާބާދީ',
                      value: String(GOIDHOO_COORDS.census2022Population),
                      sub: '2014: 497 · 2006: 416',
                      subLtr: true,
                    },
                    {
                      labelEn: 'Geographic Coordinates',
                      labelDv: 'ޖިއޮގްރަފީ ކޯޑިނޭޓްސް',
                      value: `${GOIDHOO_COORDS.lat.toFixed(4)}° N`,
                      sub: `${GOIDHOO_COORDS.lng.toFixed(4)}° E`,
                      subLtr: true,
                    },
                    {
                      labelEn: 'Dimensions & Area',
                      labelDv: 'ބޮޑުމިން',
                      value: `${GOIDHOO_COORDS.lengthKm} × ${GOIDHOO_COORDS.widthKm} km`,
                      sub: `~${GOIDHOO_COORDS.areaHectares} hectares`,
                      subLtr: true,
                    },
                    {
                      labelEn: 'Distance from Malé',
                      labelDv: 'މާލެއާ ދުރުމިން',
                      value: `${GOIDHOO_COORDS.distanceFromMaleKm} km`,
                      sub: lang === 'dv' ? 'އުތުރު ސަރަޙައްދު' : 'Northern Atolls',
                      subLtr: false,
                    },
                  ].map((item, idx) => (
                    <PublicReveal key={item.labelEn} index={idx} yOffset={12} className="h-full">
                    <GlassCard variant="dashboard" className="p-3 sm:p-5 h-full flex flex-col justify-between gap-0.5 sm:gap-1">
                      <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-tight">
                        {lang === 'dv' ? item.labelDv : item.labelEn}
                      </p>
                      <p className="text-base sm:text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        <span dir="ltr" className="ltr-isolate">
                          {item.value}
                        </span>
                      </p>
                      <p className="text-[10.5px] sm:text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {item.subLtr ? (
                          <span dir="ltr" className="ltr-isolate">
                            {item.sub}
                          </span>
                        ) : (
                          item.sub
                        )}
                      </p>
                    </GlassCard>
                    </PublicReveal>
                  ))}
                </div>
              </section>
            </PublicReveal>
          );
        }

        if (blockKey === 'history_tourism') {
          return (
            <div key="history_tourism" className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-6">
              <PublicReveal className="h-full">
                <TiltCard className="h-full rounded-2xl" maxTiltDeg={3.2}>
                <GlassCard
                  variant="dashboard"
                  className="overflow-hidden h-full flex flex-col justify-between group"
                >
                  <div>
                    <PublicMediaAperture depth={12} className="h-32 sm:h-52">
                      <ResilientImage
                        src={AUTHENTIC_IMAGES.palmCanopy}
                        alt="Lush coconut palm groves across Shaviyani Goidhoo"
                        className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover:scale-[1.035]"
                      />
                    </PublicMediaAperture>
                    <div className="px-4 sm:px-6 pt-1.5 sm:pt-2 text-[10px] sm:text-[10.5px] text-slate-500 dark:text-slate-400 text-end">
                      <span dir="ltr" className="ltr-isolate">
                        {DEFAULT_GOIDHOO_PHOTO_CREDIT}
                      </span>
                    </div>
                    <div className="p-4 pt-2 sm:p-6 sm:pt-3 space-y-2 sm:space-y-3">
                      <div className="flex items-center gap-2 text-teal-700 dark:text-teal-300 text-sm font-semibold">
                        <Compass className="w-4 h-4" />
                        <span>
                          {lang === 'dv'
                            ? 'ތާރީޚާއި ދަނޑުވެރިކަން'
                            : 'Island History & Agriculture'}
                        </span>
                      </div>
                      <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                        {pickLocalizedText(lang, about.historyEn, about.historyDv)}
                      </p>
                    </div>
                  </div>
                </GlassCard>
                </TiltCard>
              </PublicReveal>

              <PublicReveal delay={0.08} className="h-full">
                <TiltCard className="h-full rounded-2xl" maxTiltDeg={3.2}>
                <GlassCard
                  variant="dashboard"
                  className="overflow-hidden h-full flex flex-col justify-between group"
                >
                  <div>
                    <PublicMediaAperture depth={12} className="h-32 sm:h-52">
                      <ResilientImage
                        src={AUTHENTIC_IMAGES.beachJoali}
                        alt="Quiet coastal shade and joalis in Shaviyani Goidhoo"
                        className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover:scale-[1.035]"
                      />
                    </PublicMediaAperture>
                    <div className="px-4 sm:px-6 pt-1.5 sm:pt-2 text-[10px] sm:text-[10.5px] text-slate-500 dark:text-slate-400 text-end">
                      <span dir="ltr" className="ltr-isolate">
                        {DEFAULT_GOIDHOO_PHOTO_CREDIT}
                      </span>
                    </div>
                    <div className="p-4 pt-2 sm:p-6 sm:pt-3 space-y-2 sm:space-y-3">
                      <div className="flex items-center gap-2 text-teal-700 dark:text-teal-300 text-sm font-semibold">
                        <Info className="w-4 h-4" />
                        <span>
                          {lang === 'dv'
                            ? 'ފަތުރުވެރިކަމުގެ މަޢުލޫމާތު'
                            : 'Local Tourism & Hospitality'}
                        </span>
                      </div>
                      <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                        {pickLocalizedText(lang, about.tourismEn, about.tourismDv)}
                      </p>
                    </div>
                  </div>
                </GlassCard>
                </TiltCard>
              </PublicReveal>
            </div>
          );
        }

        if (blockKey === 'landmarks') {
          return (
            <section key="landmarks" className="space-y-3 sm:space-y-4">
              <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'dv' ? 'މުހިންމު ތަންތަން' : 'Island Landmarks'}
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-6">
                {places.map((place, idx) => {
                  const resolved = resolveAuthenticGoidhooImage(place.imageUrl, place.imageCredit);
                  const credit = resolved.credit || DEFAULT_GOIDHOO_PHOTO_CREDIT;
                  return (
                    <PublicScrollDriftItem key={place.id} index={idx} intensity={0.45} className="h-full">
                      <TiltCard className="h-full rounded-2xl" maxTiltDeg={3.6}>
                      <button
                        type="button"
                        onClick={() => onSelectPlace(place)}
                        className="w-full h-full glass-dashboard rounded-2xl overflow-hidden text-start hover:border-teal-500/35 active:scale-[0.98] transition-[border-color,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer flex flex-col justify-between group"
                      >
                        <div className="w-full">
                          <div className="relative aspect-[4/3] w-full overflow-hidden">
                            <ResilientImage
                              src={resolved.url}
                              alt={place.nameEn}
                              className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover:scale-[1.04]"
                              fallbackLabel={place.nameEn}
                            />
                            <div
                              aria-hidden="true"
                              className="absolute inset-0 bg-gradient-to-t from-slate-950/32 via-transparent to-transparent pointer-events-none"
                            />
                          </div>
                          <div className="px-2.5 py-1 sm:px-4 sm:py-2 border-b border-slate-900/8 dark:border-white/8 text-[9.5px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                            <span dir="ltr" className="block truncate max-w-full" title={credit}>
                              {lang === 'dv' ? 'ފޮޓޯ: ' : 'Photo: '}
                              {credit}
                            </span>
                          </div>
                        </div>
                        <div className="p-2.5 sm:p-4 space-y-1 sm:space-y-2 flex-1 flex flex-col justify-start">
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="capitalize font-semibold text-teal-600 dark:text-teal-400">
                              {place.category}
                            </span>
                            <span
                              dir="ltr"
                              className="hidden sm:inline-flex tabular-nums items-center gap-2 ltr-isolate shrink-0"
                            >
                              <MapPin className="w-3 h-3 text-teal-500 shrink-0" />
                              {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
                            </span>
                          </div>
                          <h3 className="text-[13px] sm:text-[15px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                            {pickLocalizedText(lang, place.nameEn, place.nameDv)}
                          </h3>
                          <p className="text-[11px] sm:text-[13px] leading-snug sm:leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2 sm:line-clamp-3">
                            {pickLocalizedText(lang, place.summaryEn, place.summaryDv)}
                          </p>
                        </div>
                      </button>
                      </TiltCard>
                    </PublicScrollDriftItem>
                  );
                })}
              </div>
            </section>
          );
        }

        return null;
      })}
    </div>
  );
}
