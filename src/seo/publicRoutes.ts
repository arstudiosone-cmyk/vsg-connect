import {
  DEFAULT_CATEGORIES,
  DEFAULT_SITE_CONFIG,
  DEFAULT_TEAM_MEMBERS,
  GOIDHOO_COORDS,
  VERIFIED_GOIDHOO_PLACES,
} from '../data/goidhooAuthentic.ts';
import type { MainSection, PortalView } from '../types/vsg.ts';
import {
  DEFAULT_LEGAL_POLICIES,
  POLICY_ROUTE_PATHS,
  POLICY_SLUGS,
  type PolicySlug,
} from '../utils/legalPolicies.ts';

export const PRODUCTION_ORIGIN = 'https://vsg-connect.pages.dev';
export const DEFAULT_OG_IMAGE_PATH = '/pwa-512x512.png';
export const SITE_NAME = 'VSG Connect';

export type PublicPageId =
  | 'home'
  | 'marketplace'
  | 'gallery'
  | 'about'
  | PolicySlug;

export interface PublicRouteDefinition {
  id: PublicPageId;
  path: string;
  section?: Exclude<MainSection, 'profile'>;
  policySlug?: PolicySlug;
  title: string;
  description: string;
  changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  priority: string;
  ogType: 'website' | 'article';
  lastmod?: string;
}

export const PUBLIC_SECTION_PATHS: Record<MainSection, string> = {
  home: '/',
  marketplace: '/marketplace',
  gallery: '/gallery',
  about: '/about',
  profile: '/profile',
};

const INDEXABLE_SECTIONS: readonly Exclude<MainSection, 'profile'>[] = [
  'home',
  'marketplace',
  'gallery',
  'about',
] as const;

const SECTION_SEO_COPY: Record<
  Exclude<MainSection, 'profile'>,
  {
    title: string;
    description: string;
    changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly';
    priority: string;
  }
> = {
  home: {
    title: 'VSG Connect — Shaviyani Goidhoo, Maldives',
    description:
      'Discover. Connect. Experience Shaviyani Goidhoo. Explore verified local businesses, island news, events, landmarks, and community life in Shaviyani Atoll.',
    changefreq: 'weekly',
    priority: '1.0',
  },
  marketplace: {
    title: 'Marketplace & Local Businesses — VSG Connect',
    description:
      'Browse verified shops, cafés, guesthouses, Maldives GAP farms, bike rentals, electric buggy transfers, and island services in Shaviyani Goidhoo.',
    changefreq: 'daily',
    priority: '0.9',
  },
  gallery: {
    title: 'Gallery & Community Reviews — VSG Connect',
    description:
      'Explore photography, scenery, culture, food, and verified community reviews of places and local businesses in Shaviyani Goidhoo, Maldives.',
    changefreq: 'weekly',
    priority: '0.8',
  },
  about: {
    title: 'About Visit Shaviyani Goidhoo — VSG Connect',
    description:
      'Learn about Visit Shaviyani Goidhoo, our voluntary community team, island history, geography, verified landmarks, and how to join or contact us.',
    changefreq: 'monthly',
    priority: '0.9',
  },
};

const POLICY_DESCRIPTIONS: Record<PolicySlug, string> = {
  'privacy-policy':
    'Read how VSG Connect collects, stores, uses, and protects personal and community information across Shaviyani Goidhoo’s digital portal.',
  'terms-and-conditions':
    'Review the Terms & Conditions governing public browsing, accounts, business listings, reviews, and community submissions on VSG Connect.',
  'cookie-policy':
    'Inspect the exact cookies, local storage, session storage, and optional analytics consent controls used by VSG Connect.',
};

export const PUBLIC_INDEXABLE_ROUTES: readonly PublicRouteDefinition[] = [
  ...INDEXABLE_SECTIONS.map((section): PublicRouteDefinition => ({
    id: section,
    path: PUBLIC_SECTION_PATHS[section],
    section,
    title: SECTION_SEO_COPY[section].title,
    description: SECTION_SEO_COPY[section].description,
    changefreq: SECTION_SEO_COPY[section].changefreq,
    priority: SECTION_SEO_COPY[section].priority,
    ogType: 'website',
  })),
  ...POLICY_SLUGS.map((slug): PublicRouteDefinition => {
    const doc = DEFAULT_LEGAL_POLICIES[slug];
    return {
      id: slug,
      path: POLICY_ROUTE_PATHS[slug],
      policySlug: slug,
      title: `${doc.title} — VSG Connect`,
      description: POLICY_DESCRIPTIONS[slug],
      changefreq: 'yearly',
      priority: '0.4',
      ogType: 'article',
      lastmod: doc.lastUpdated,
    };
  }),
];

export const DISALLOWED_ROBOTS_PATHS = [
  '/admin',
  '/admin/',
  '/superadmin',
  '/superadmin/',
  '/staff',
  '/staff/',
  '/business',
  '/business/',
  '/profile',
  '/profile/',
  '/api/',
] as const;

export function getPathForPublicSection(section: MainSection): string {
  return PUBLIC_SECTION_PATHS[section] ?? '/';
}

export function resolvePublicSectionFromLocation(
  pathname: string,
  search = '',
  hash = '',
): MainSection {
  const cleanPath = (pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  if (cleanPath === '/marketplace') return 'marketplace';
  if (cleanPath === '/gallery') return 'gallery';
  if (cleanPath === '/about') return 'about';
  if (cleanPath === '/profile') return 'profile';

  const cleanHash = (hash || '').replace(/^#\/?/, '').toLowerCase();
  if (cleanHash === 'marketplace') return 'marketplace';
  if (cleanHash === 'gallery') return 'gallery';
  if (cleanHash === 'about') return 'about';
  if (cleanHash === 'profile') return 'profile';

  try {
    const params = new URLSearchParams(search);
    const sectionParam = params.get('section')?.toLowerCase();
    if (
      sectionParam === 'home' ||
      sectionParam === 'marketplace' ||
      sectionParam === 'gallery' ||
      sectionParam === 'about' ||
      sectionParam === 'profile'
    ) {
      return sectionParam;
    }
  } catch {
    // Ignore malformed query strings
  }

  return 'home';
}

export function resolveOrigin(rawOrigin?: string | null): string {
  const candidate = (rawOrigin ?? '').trim().replace(/\/+$/, '');
  if (!candidate) return PRODUCTION_ORIGIN;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Fall back to production origin
  }
  return PRODUCTION_ORIGIN;
}

export interface ResolvedSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: 'index, follow' | 'noindex, nofollow, noarchive';
  ogType: 'website' | 'article';
  ogImageUrl: string;
}

export function resolveSeoMetadataForLocation(params: {
  portal: PortalView;
  section: MainSection;
  activePolicySlug: PolicySlug | null;
  origin?: string;
}): ResolvedSeoMetadata {
  const origin = resolveOrigin(params.origin);
  const ogImageUrl = `${origin}${DEFAULT_OG_IMAGE_PATH}`;

  if (params.portal === 'superadmin' || params.portal === 'staff') {
    return {
      title: 'Workspace — VSG Connect',
      description: 'Restricted management workspace for authorized VSG Connect administrators and staff.',
      canonicalUrl: `${origin}/`,
      robots: 'noindex, nofollow, noarchive',
      ogType: 'website',
      ogImageUrl,
    };
  }

  if (params.portal === 'business') {
    return {
      title: 'Business Portal — VSG Connect',
      description: 'Manage your Shaviyani Goidhoo business listing and customer enquiries on VSG Connect.',
      canonicalUrl: `${origin}/business`,
      robots: 'noindex, nofollow, noarchive',
      ogType: 'website',
      ogImageUrl,
    };
  }

  if (params.activePolicySlug) {
    const route = PUBLIC_INDEXABLE_ROUTES.find((r) => r.policySlug === params.activePolicySlug);
    if (route) {
      return {
        title: route.title,
        description: route.description,
        canonicalUrl: `${origin}${route.path}`,
        robots: 'index, follow',
        ogType: route.ogType,
        ogImageUrl,
      };
    }
  }

  if (params.section === 'profile') {
    return {
      title: 'Account & Profile — VSG Connect',
      description: 'Manage your VSG Connect account preferences, saved listings, and community submissions.',
      canonicalUrl: `${origin}/profile`,
      robots: 'noindex, nofollow, noarchive',
      ogType: 'website',
      ogImageUrl,
    };
  }

  const route =
    PUBLIC_INDEXABLE_ROUTES.find((r) => r.section === params.section) ?? PUBLIC_INDEXABLE_ROUTES[0];
  return {
    title: route.title,
    description: route.description,
    canonicalUrl: `${origin}${route.path}`,
    robots: 'index, follow',
    ogType: route.ogType,
    ogImageUrl,
  };
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildSitemapXml(
  origin: string = PRODUCTION_ORIGIN,
  routes: readonly PublicRouteDefinition[] = PUBLIC_INDEXABLE_ROUTES,
  defaultLastmod?: string,
): string {
  const safeOrigin = resolveOrigin(origin);
  const seen = new Set<string>();
  const urlEntries: string[] = [];

  for (const route of routes) {
    if (!route.path.startsWith('/') || route.path.includes('?') || route.path.includes('#')) {
      continue;
    }
    const normalizedPath =
      route.path === '/' ? '/' : route.path.replace(/\/+$/, '');
    const loc = `${safeOrigin}${normalizedPath}`;
    if (seen.has(loc)) continue;
    seen.add(loc);

    const lastmod = route.lastmod || defaultLastmod;
    const lines = [
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      ...(lastmod ? [`    <lastmod>${escapeXml(lastmod)}</lastmod>`] : []),
      `    <changefreq>${route.changefreq}</changefreq>`,
      `    <priority>${route.priority}</priority>`,
      '  </url>',
    ];
    urlEntries.push(lines.join('\n'));
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlEntries,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildRobotsTxt(origin: string = PRODUCTION_ORIGIN): string {
  const safeOrigin = resolveOrigin(origin);
  return [
    'User-agent: *',
    'Allow: /',
    ...DISALLOWED_ROBOTS_PATHS.map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${safeOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

function buildJsonLd(route: PublicRouteDefinition, origin: string): Record<string, unknown> {
  const canonicalUrl = `${origin}${route.path}`;
  if (route.id === 'home') {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: SITE_NAME,
          url: `${origin}/`,
          description: route.description,
          inLanguage: ['en', 'dv'],
        },
        {
          '@type': 'Organization',
          name: 'Visit Shaviyani Goidhoo',
          url: `${origin}/`,
          logo: `${origin}${DEFAULT_OG_IMAGE_PATH}`,
          areaServed: {
            '@type': 'Place',
            name: 'Shaviyani Goidhoo, Maldives',
            geo: {
              '@type': 'GeoCoordinates',
              latitude: GOIDHOO_COORDS.lat,
              longitude: GOIDHOO_COORDS.lng,
            },
          },
        },
      ],
    };
  }
  if (route.id === 'about') {
    return {
      '@context': 'https://schema.org',
      '@type': 'AboutPage',
      name: route.title,
      url: canonicalUrl,
      description: route.description,
      about: {
        '@type': 'Place',
        name: 'Shaviyani Goidhoo, Maldives',
        description: DEFAULT_SITE_CONFIG.about.introEn,
        geo: {
          '@type': 'GeoCoordinates',
          latitude: GOIDHOO_COORDS.lat,
          longitude: GOIDHOO_COORDS.lng,
        },
      },
    };
  }
  return {
    '@context': 'https://schema.org',
    '@type': route.ogType === 'article' ? 'WebPage' : 'CollectionPage',
    name: route.title,
    url: canonicalUrl,
    description: route.description,
    isPartOf: {
      '@type': 'WebSite',
      name: SITE_NAME,
      url: `${origin}/`,
    },
  };
}

function renderSharedHeader(activePath: string): string {
  const links: Array<{ href: string; label: string }> = [
    { href: '/', label: 'Home' },
    { href: '/marketplace', label: 'Marketplace' },
    { href: '/gallery', label: 'Gallery & Reviews' },
    { href: '/about', label: 'About Us' },
  ];
  const navHtml = links
    .map((item) => {
      const current = item.href === activePath ? ' aria-current="page"' : '';
      const cls =
        item.href === activePath
          ? 'text-teal-300 font-semibold'
          : 'text-slate-300 hover:text-white';
      return `<a href="${escapeHtml(item.href)}"${current} class="px-3 py-1.5 rounded-lg text-sm ${cls}">${escapeHtml(item.label)}</a>`;
    })
    .join('\n          ');

  return `<header class="border-b border-white/10 bg-[#050d16]/90">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        <a href="/" class="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-50">
          <span>${escapeHtml(SITE_NAME)}</span>
          <span class="text-[10px] font-semibold uppercase tracking-[0.12em] text-teal-400">Beta</span>
        </a>
        <nav aria-label="Primary navigation" class="flex items-center flex-wrap gap-1">
          ${navHtml}
        </nav>
      </div>
    </header>`;
}

function renderSharedFooter(): string {
  return `<footer class="border-t border-white/10 mt-14 bg-[#050d16]/80">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 sm:grid-cols-3 gap-8 text-sm text-slate-300">
        <div class="space-y-2">
          <p class="font-semibold text-slate-100">${escapeHtml(SITE_NAME)}</p>
          <p class="text-xs text-slate-400 leading-relaxed">Discover. Connect. Experience Goidhoo. A voluntary community digital platform by Visit Shaviyani Goidhoo connecting locals, visitors, and island businesses.</p>
        </div>
        <div class="space-y-2">
          <p class="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Explore</p>
          <ul class="space-y-1.5 text-xs">
            <li><a href="/" class="hover:text-teal-300">Home</a></li>
            <li><a href="/marketplace" class="hover:text-teal-300">Marketplace</a></li>
            <li><a href="/gallery" class="hover:text-teal-300">Gallery &amp; Reviews</a></li>
            <li><a href="/about" class="hover:text-teal-300">About Us</a></li>
          </ul>
        </div>
        <div class="space-y-2">
          <p class="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">Legal &amp; Privacy</p>
          <ul class="space-y-1.5 text-xs">
            <li><a href="/privacy-policy" class="hover:text-teal-300">Privacy Policy</a></li>
            <li><a href="/terms-and-conditions" class="hover:text-teal-300">Terms &amp; Conditions</a></li>
            <li><a href="/cookie-policy" class="hover:text-teal-300">Cookie Policy</a></li>
          </ul>
        </div>
      </div>
    </footer>`;
}

function renderRouteBodyHtml(route: PublicRouteDefinition): string {
  if (route.id === 'home') {
    const featuredPlaces = VERIFIED_GOIDHOO_PLACES.slice(0, 6);
    return `<section class="space-y-6">
        <p class="text-xs font-semibold uppercase tracking-[0.14em] text-teal-400">Shaviyani Atoll, Maldives &bull; ${escapeHtml(GOIDHOO_COORDS.dms)}</p>
        <h1 class="text-4xl sm:text-5xl font-bold tracking-tight text-slate-50">${escapeHtml(DEFAULT_SITE_CONFIG.home.heroTitleEn)}</h1>
        <p class="text-base sm:text-lg text-slate-300 max-w-3xl leading-relaxed">${escapeHtml(DEFAULT_SITE_CONFIG.home.heroSubtitleEn)}</p>
        <div class="flex flex-wrap gap-3 pt-2">
          <a href="/marketplace" class="px-5 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-medium">${escapeHtml(DEFAULT_SITE_CONFIG.home.heroPrimaryCtaEn ?? 'Browse Marketplace')}</a>
          <a href="/about" class="px-5 py-2.5 rounded-xl border border-white/15 text-slate-100 text-sm font-medium">${escapeHtml(DEFAULT_SITE_CONFIG.home.heroSecondaryCtaEn ?? 'Explore Island Guide')}</a>
        </div>
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">Important Island Note</h2>
        <p class="text-sm text-slate-300 leading-relaxed max-w-3xl">${escapeHtml(DEFAULT_SITE_CONFIG.home.featuredNoticeEn)}</p>
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">Island Profile</h2>
        <dl class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div class="rounded-2xl border border-white/10 p-4"><dt class="text-xs text-slate-400">2022 Census Population</dt><dd class="text-xl font-semibold text-slate-50">${GOIDHOO_COORDS.census2022Population}</dd></div>
          <div class="rounded-2xl border border-white/10 p-4"><dt class="text-xs text-slate-400">Island Area</dt><dd class="text-xl font-semibold text-slate-50">~${GOIDHOO_COORDS.areaHectares} ha</dd></div>
          <div class="rounded-2xl border border-white/10 p-4"><dt class="text-xs text-slate-400">Distance from Malé</dt><dd class="text-xl font-semibold text-slate-50">${GOIDHOO_COORDS.distanceFromMaleKm} km</dd></div>
          <div class="rounded-2xl border border-white/10 p-4"><dt class="text-xs text-slate-400">Dimensions</dt><dd class="text-xl font-semibold text-slate-50">${GOIDHOO_COORDS.lengthKm} × ${GOIDHOO_COORDS.widthKm} km</dd></div>
        </dl>
        <p class="text-sm text-slate-300 leading-relaxed max-w-3xl">${escapeHtml(DEFAULT_SITE_CONFIG.about.introEn)}</p>
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">Verified Island Landmarks</h2>
        <ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${featuredPlaces
            .map(
              (place) => `<li class="rounded-2xl border border-white/10 p-4 space-y-1.5">
            <h3 class="text-base font-semibold text-slate-100">${escapeHtml(place.nameEn)}</h3>
            <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(place.summaryEn)}</p>
          </li>`,
            )
            .join('\n          ')}
        </ul>
      </section>`;
  }

  if (route.id === 'about') {
    const about = DEFAULT_SITE_CONFIG.about;
    const namedTeam = DEFAULT_TEAM_MEMBERS.filter((m) => m.isPublished);
    return `<section class="space-y-4">
        <h1 class="text-4xl sm:text-5xl font-bold tracking-tight text-slate-50">${escapeHtml(about.aboutHeroTitleEn || 'About Visit Shaviyani Goidhoo')}</h1>
        ${(about.introParagraphsEn ?? [])
          .map((p) => `<p class="text-base text-slate-300 max-w-3xl leading-relaxed">${escapeHtml(p)}</p>`)
          .join('\n        ')}
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">${escapeHtml(about.storySectionTitleEn || 'Our Story')}</h2>
        ${(about.storyParagraphsEn ?? [])
          .map((p) => `<p class="text-sm text-slate-300 max-w-3xl leading-relaxed">${escapeHtml(p)}</p>`)
          .join('\n        ')}
      </section>
      <section class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <article class="rounded-2xl border border-white/10 p-6 space-y-2">
          <h2 class="text-xl font-semibold text-slate-100">${escapeHtml(about.missionTitleEn || 'Our Mission')}</h2>
          <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(about.missionEn || '')}</p>
        </article>
        <article class="rounded-2xl border border-white/10 p-6 space-y-2">
          <h2 class="text-xl font-semibold text-slate-100">${escapeHtml(about.visionTitleEn || 'Our Vision')}</h2>
          <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(about.visionEn || '')}</p>
        </article>
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">${escapeHtml(about.focusTitleEn || 'What We Focus On')}</h2>
        <ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${(about.focusItems ?? [])
            .map(
              (item) => `<li class="rounded-2xl border border-white/10 p-4 space-y-1.5">
            <h3 class="text-base font-semibold text-slate-100">${escapeHtml(item.titleEn)}</h3>
            <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(item.descriptionEn)}</p>
          </li>`,
            )
            .join('\n          ')}
        </ul>
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">${escapeHtml(about.teamTitleEn || 'Our Team')}</h2>
        <p class="text-sm text-slate-300 max-w-3xl leading-relaxed">${escapeHtml(about.teamSubtitleEn || '')}</p>
        <ul class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          ${namedTeam
            .map(
              (member) => `<li class="rounded-2xl border border-white/10 p-4 space-y-1">
            <h3 class="text-base font-semibold text-slate-100">${escapeHtml(member.name || member.position)}</h3>
            <p class="text-xs text-teal-400">${escapeHtml(member.position)}</p>
            <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(member.bio)}</p>
          </li>`,
            )
            .join('\n          ')}
        </ul>
      </section>
      <section class="space-y-3">
        <h2 class="text-2xl font-semibold text-slate-100">${escapeHtml(about.voluntaryTitleEn || 'Our Voluntary Commitment')}</h2>
        ${(about.voluntaryParagraphsEn ?? [])
          .slice(0, 3)
          .map((p) => `<p class="text-sm text-slate-300 max-w-3xl leading-relaxed">${escapeHtml(p)}</p>`)
          .join('\n        ')}
      </section>`;
  }

  if (route.id === 'marketplace') {
    return `<section class="space-y-4">
        <h1 class="text-4xl font-bold tracking-tight text-slate-50">Shaviyani Goidhoo Marketplace</h1>
        <p class="text-base text-slate-300 max-w-3xl leading-relaxed">Discover verified shops, cafés, guesthouses, Maldives GAP agricultural produce, bicycle rentals, electric buggy transfers, and local island services across Shaviyani Goidhoo.</p>
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">Business &amp; Service Categories</h2>
        <ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${DEFAULT_CATEGORIES.map(
            (cat) => `<li class="rounded-2xl border border-white/10 p-4 space-y-1.5">
            <h3 class="text-base font-semibold text-slate-100">${escapeHtml(cat.nameEn)}</h3>
            <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(cat.descriptionEn ?? '')}</p>
          </li>`,
          ).join('\n          ')}
        </ul>
      </section>`;
  }

  if (route.id === 'gallery') {
    return `<section class="space-y-4">
        <h1 class="text-4xl font-bold tracking-tight text-slate-50">Gallery &amp; Community Reviews</h1>
        <p class="text-base text-slate-300 max-w-3xl leading-relaxed">Explore moderated photography of Shaviyani Goidhoo’s coastlines, harbour, agricultural farms, mangroves, and village life alongside verified community reviews of island landmarks and businesses.</p>
      </section>
      <section class="space-y-4">
        <h2 class="text-2xl font-semibold text-slate-100">Featured Places on Shaviyani Goidhoo</h2>
        <ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${VERIFIED_GOIDHOO_PLACES.slice(0, 6)
            .map(
              (place) => `<li class="rounded-2xl border border-white/10 p-4 space-y-1.5">
            <h3 class="text-base font-semibold text-slate-100">${escapeHtml(place.nameEn)}</h3>
            <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(place.summaryEn)}</p>
          </li>`,
            )
            .join('\n          ')}
        </ul>
      </section>`;
  }

  if (route.policySlug) {
    const policy = DEFAULT_LEGAL_POLICIES[route.policySlug];
    return `<article class="space-y-6 max-w-3xl">
        <div class="space-y-2">
          <p class="text-xs font-semibold uppercase tracking-[0.14em] text-teal-400">Version ${escapeHtml(policy.version)} &bull; Effective ${escapeHtml(policy.effectiveDate)}</p>
          <h1 class="text-4xl font-bold tracking-tight text-slate-50">${escapeHtml(policy.title)}</h1>
          <p class="text-base text-slate-300 leading-relaxed">${escapeHtml(policy.subtitle)}</p>
        </div>
        ${policy.sections
          .map(
            (section) => `<section class="space-y-2">
          <h2 class="text-xl font-semibold text-slate-100">${escapeHtml(section.heading)}</h2>
          ${section.paragraphs.map((p) => `<p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(p)}</p>`).join('\n          ')}
          ${
            section.bullets && section.bullets.length > 0
              ? `<ul class="list-disc pl-5 space-y-1 text-sm text-slate-300">${section.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
              : ''
          }
        </section>`,
          )
          .join('\n        ')}
      </article>`;
  }

  return '';
}

function replaceOrInsertHeadTag(
  html: string,
  pattern: RegExp,
  tag: string,
): string {
  if (pattern.test(html)) {
    return html.replace(pattern, () => tag);
  }
  return html.replace('</head>', () => `    ${tag}\n  </head>`);
}

export function renderPrerenderedPageHtml(
  route: PublicRouteDefinition,
  templateHtml: string,
  origin: string = PRODUCTION_ORIGIN,
): string {
  const safeOrigin = resolveOrigin(origin);
  const canonicalUrl = `${safeOrigin}${route.path}`;
  const ogImageUrl = `${safeOrigin}${DEFAULT_OG_IMAGE_PATH}`;
  const jsonLdString = JSON.stringify(buildJsonLd(route, safeOrigin)).replaceAll(
    '<',
    '\\u003c',
  );

  let html = templateHtml;

  html = replaceOrInsertHeadTag(
    html,
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtml(route.title)}</title>`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+name="description"[^>]*>/i,
    `<meta name="description" content="${escapeHtml(route.description)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+name="robots"[^>]*>/i,
    `<meta name="robots" content="index, follow" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<link\s+rel="canonical"[^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+property="og:site_name"[^>]*>/i,
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+property="og:type"[^>]*>/i,
    `<meta property="og:type" content="${route.ogType}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+property="og:title"[^>]*>/i,
    `<meta property="og:title" content="${escapeHtml(route.title)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+property="og:description"[^>]*>/i,
    `<meta property="og:description" content="${escapeHtml(route.description)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+property="og:url"[^>]*>/i,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+property="og:image"[^>]*>/i,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+name="twitter:card"[^>]*>/i,
    `<meta name="twitter:card" content="summary_large_image" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+name="twitter:title"[^>]*>/i,
    `<meta name="twitter:title" content="${escapeHtml(route.title)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<meta\s+name="twitter:description"[^>]*>/i,
    `<meta name="twitter:description" content="${escapeHtml(route.description)}" />`,
  );
  html = replaceOrInsertHeadTag(
    html,
    /<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${jsonLdString}</script>`,
  );

  const staticContent = `<div data-prerendered="true" class="min-h-screen bg-[#050d16] text-slate-100">
    ${renderSharedHeader(route.path)}
    <main class="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      ${renderRouteBodyHtml(route)}
    </main>
    ${renderSharedFooter()}
  </div>`;

  html = html.replace(
    /<div\s+id="root"\s*>[\s\S]*?<\/div>/i,
    () => `<div id="root">${staticContent}</div>`,
  );

  return html;
}
