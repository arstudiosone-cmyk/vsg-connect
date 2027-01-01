import { ExternalLink, MapPin } from 'lucide-react';
import {
  AUTHENTIC_IMAGES,
  DEFAULT_GOIDHOO_PHOTO_CREDIT,
} from '../data/goidhooAuthentic';
import type { IslandPlace, Language, SiteConfigPayload } from '../types/vsg';
import { pickLocalizedText } from '../utils/vsgLogic';
import { ResilientImage } from './ResilientImage';
import { PublicReveal } from './public/PublicMotion';

interface IslandProfileSectionProps {
  lang: Language;
  about: SiteConfigPayload['about'];
  places: IslandPlace[];
  blockOrder?: string[];
  onSelectPlace: (place: IslandPlace) => void;
}

const MINISTRY_GUESTHOUSE_REGISTER =
  'https://www.tourism.gov.mv/en/registered/facilities/filter-i326';

export function IslandProfileSection({
  lang,
  about,
  places,
  blockOrder,
  onSelectPlace,
}: IslandProfileSectionProps) {
  const isDv = lang === 'dv';
  const order = blockOrder?.length
    ? blockOrder.filter((key) => ['facts', 'history_tourism', 'landmarks'].includes(key))
    : ['facts', 'history_tourism', 'landmarks'];

  const attractionIds = [
    'goidhoo-kulhi-mangrove',
    'goidhoo-house-reef-beach',
    'goidhoo-agricultural-farms',
    'goidhoo-bodu-magu',
  ];
  const attractions = attractionIds
    .map((id) => places.find((place) => place.id === id))
    .filter((place): place is IslandPlace => Boolean(place));

  const attractionCopy: Record<string, { titleEn: string; titleDv: string; summaryEn: string; summaryDv: string; image: string; categoryEn: string; categoryDv: string }> = {
    'goidhoo-kulhi-mangrove': {
      titleEn: 'Futtaru Ashi & the island wetlands',
      titleDv: 'ފުއްޓަރު އަށި އަދި ކުޅި ސަރަޙައްދު',
      summaryEn: 'A small nature spot associated with Goidhoo’s mangrove landscape. Visit respectfully and check local access before entering sensitive wetland areas.',
      summaryDv: 'ގޮއިދޫގެ ކަނޑޫފާ އަދި ކުޅި ތިމާވެށީގެ ތަނެއް. ތަނަށް ވަދެވޭނެ ގޮތް މަހައްޗަށް ކައުންސިލާއި ރަށު މީހުންނާ ކަނޑައަޅާށެވެ.',
      image: AUTHENTIC_IMAGES.kulhiMangrove,
      categoryEn: 'Nature',
      categoryDv: 'ޤުދުރަތް',
    },
    'goidhoo-house-reef-beach': {
      titleEn: 'Goidhoo lagoon & reef',
      titleDv: 'ގޮއިދޫ ފަރާއި ލަގޫން',
      summaryEn: 'Explore the island shoreline and surrounding reef only in safe sea conditions. Arrange any snorkelling or boat trip with a local operator; do not touch coral or marine life.',
      summaryDv: 'ރަށު ގޮނޑުދޮށާއި ފަރު ބަލާލުމަށް ހަރުދަނާ ކަނޑު ހާލަތެއްގައި ދަތުރުކުރާށެވެ. ސްނޯކަލިންގ ނުވަތަ ދޯނިދަތުރަކަށް ރަށު ޚިދުމަތެއް ހޯދާށެވެ.',
      image: AUTHENTIC_IMAGES.reefLagoon,
      categoryEn: 'Coast & marine life',
      categoryDv: 'ކަނޑާއި ފަރު',
    },
    'goidhoo-agricultural-farms': {
      titleEn: 'Goidhoo farms',
      titleDv: 'ގޮއިދޫ ދަނޑުބިންތައް',
      summaryEn: 'Goidhoo is known for its farming and fresh produce. Ask local growers whether a farm visit can be arranged; access is by permission.',
      summaryDv: 'ގޮއިދޫއަކީ ދަނޑުވެރިކަމާއި ތާޒާ މޭވާއާއި ތަރުކާރީއަށް ފާހަގަކޮށްލެވޭ ރަށެކެވެ. ދަނޑަށް ޒިޔާރަތެއް ކުރެވޭނަމަ ދަނޑުވެރިންނާ ގުޅާށެވެ.',
      image: AUTHENTIC_IMAGES.agricultureFarms,
      categoryEn: 'Agriculture',
      categoryDv: 'ދަނޑުވެރިކަން',
    },
    'goidhoo-bodu-magu': {
      titleEn: 'Bodu Magu & local island life',
      titleDv: 'ބޮޑު މަގު އަދި ރަށު ދިރިއުޅުން',
      summaryEn: 'Walk the island’s main road to see everyday Goidhoo: homes, small shops, neighbourhoods and the pace of a northern Maldivian community.',
      summaryDv: 'ރަށު މައި މަގުން ދަތުރުކޮށް ގޮއިދޫގެ ދުވަހުގެ ދިރިއުޅުން، ގެތައް، ފިހާރަތައް އަދި މުޖުތަމަޢު ބަލާލާށެވެ.',
      image: AUTHENTIC_IMAGES.boduMagu,
      categoryEn: 'Island culture',
      categoryDv: 'ރަށު ސަގާފަތް',
    },
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      {order.map((blockKey) => {
        if (blockKey === 'facts') {
          return (
            <PublicReveal key="facts">
              <section aria-label="About Shaviyani Goidhoo" className="max-w-4xl space-y-3 scroll-mt-24">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-600 dark:text-teal-400">
                  {isDv ? 'ށ. ޝަވިޔާނީ' : 'SHAVIYANI ATOLL · MALDIVES'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50">
                  {isDv ? 'ގޮއިދޫގެ އަސާސީ ތަޖުރިބާ' : 'A closer look at Shaviyani Goidhoo'}
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
                  {isDv
                    ? 'ށ. ގޮއިދޫ އުތުރު މޯލްޑިވްސްގެ ށ. އަތޮޅުގައިވާ އެއް އާބާދީ ރަށެކެވެ. މި ރަށަކީ ދަނޑުވެރިކަމާއި، ކަނޑުފާއި، ކަނޑާއި ގުޅިފައިވާ ދިރިއުޅުމާއި މުޖުތަމަޢުގެ ވައިބަވައި ދައްކުވާ ރަށެކެވެ.'
                    : 'Sh. Goidhoo is an inhabited island in Shaviyani Atoll, in the northern Maldives. Its character is shaped by working farms, a quiet coastline, mangrove and wetland habitats, and a close-knit island community.'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span dir="ltr" className="ltr-isolate">6.4301° N, 72.9298° E</span>
                  {' · '}
                  {isDv ? 'އާބާދީ: 592 (2022 ބޯހިމެނުން)' : 'Population: 592 (2022 Census)'}
                </p>
              </section>
            </PublicReveal>
          );
        }

        if (blockKey === 'history_tourism') {
          return (
            <PublicReveal key="history_tourism">
              <section className="border-y border-slate-200 dark:border-white/10 py-5 sm:py-6">
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 md:items-center">
                  <div className="max-w-3xl space-y-2">
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {isDv ? 'ރަށުގެ ދިރިއުޅުން އަދި ފަތުރުވެރިކަން' : 'Local life, not a resort itinerary'}
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {isDv
                        ? 'ގޮއިދޫގައި ދަނޑުވެރިކަން، މަސްވެރިކަން، ރަށު ކުޑަ ފިހާރަތަކާއި ކެފޭތައް ދުވަހުގެ ދިރިއުޅުމުގެ ބައެކެވެ. ފަތުރުވެރިން ރަށު މީހުންގެ އިޒުނަ ހޯދައި ދަނޑުތަކާއި ކަނޑުފާތަކަށް ޒިޔާރަތް ކުރެވޭނެއެވެ.'
                        : 'The island is best experienced slowly: take a walk, meet local growers, enjoy island cafés and ask locally about beach, reef or boat visits. Farm visits and marine trips should be arranged with residents or a licensed operator rather than assumed to be open-access activities.'}
                    </p>
                  </div>
                  <div className="text-sm text-slate-500 dark:text-slate-400 md:text-end">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      {isDv ? 'ގެސްޓްހައުސްތައް' : 'Registered stays'}
                    </p>
                    <p>{isDv ? 'ވަގުތުން ވަގުތަށް ބަދަލުވެދާނެ' : 'Check current availability before travel'}</p>
                    <a
                      href={MINISTRY_GUESTHOUSE_REGISTER}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 hover:underline"
                    >
                      {isDv ? 'ވުޒާރާގެ ރަޖިސްޓަރީ ބައްލަވާ' : 'Ministry of Tourism register'}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {isDv
                    ? 'ރަޖިސްޓަރީގެ ތަފްޞީލްތައް ބަދަލުވެދާނެ؛ ދަތުރުކުރުމުގެ ކުރިން ގެސްޓްހައުސްއާ ގުޅާށެވެ.'
                    : 'The Ministry register currently lists four home stays in Goidhoo: 3 in 1 Oasis, Autumn Villa, Stay Sh. Goidhoo and Turtle Retreat. Listings and availability can change.'}
                </p>
              </section>
            </PublicReveal>
          );
        }

        if (blockKey === 'landmarks') {
          return (
            <section key="landmarks" aria-label="Things to see in Shaviyani Goidhoo" className="space-y-4">
              <div className="max-w-3xl space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-600 dark:text-teal-400">
                  {isDv ? 'ބަލާލަން ޖެހޭ ތަންތަން' : 'PLACES TO EXPLORE'}
                </p>
                <h3 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100">
                  {isDv ? 'ގޮއިދޫގެ ތަމްސީލީ ތަންތަން' : 'Discover the island'}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {isDv ? 'ރަށުގެ ޤުދުރަތީ ތަންތަނާއި ދިރިއުޅުމާ ގުޅޭ ތަންތަން.' : 'A short list of real places and experiences rooted in Goidhoo’s landscape and everyday life.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {attractions.map((place, index) => {
                  const copy = attractionCopy[place.id];
                  if (!copy) return null;
                  return (
                    <PublicReveal key={place.id} index={index} yOffset={10} className="h-full">
                      <button
                        type="button"
                        onClick={() => onSelectPlace(place)}
                        className="group w-full h-full overflow-hidden rounded-xl border border-slate-200 bg-white text-start transition-colors hover:border-teal-500/50 dark:border-white/10 dark:bg-[#0b1623] dark:hover:border-teal-400/40"
                      >
                        <div className="aspect-[16/10] overflow-hidden">
                          <ResilientImage
                            src={copy.image}
                            alt={copy.titleEn}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.025]"
                          />
                        </div>
                        <div className="space-y-2 p-4">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                            {isDv ? copy.categoryDv : copy.categoryEn}
                          </p>
                          <h4 className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
                            {isDv ? copy.titleDv : copy.titleEn}
                          </h4>
                          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            {isDv ? copy.summaryDv : copy.summaryEn}
                          </p>
                          <span className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-300">
                            <MapPin className="h-3.5 w-3.5" />
                            {isDv ? 'މެޕްގައި ބަލާ' : 'View on island map'}
                          </span>
                        </div>
                      </button>
                    </PublicReveal>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isDv ? 'ފޮޓޯ ކްރެޑިޓް: ' : 'Island photo credit: '}
                <span dir="ltr" className="ltr-isolate">{DEFAULT_GOIDHOO_PHOTO_CREDIT}</span>
              </p>
            </section>
          );
        }

        return null;
      })}
    </div>
  );
}
