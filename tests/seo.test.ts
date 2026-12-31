import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRobotsTxt,
  buildSitemapXml,
  DISALLOWED_ROBOTS_PATHS,
  escapeHtml,
  escapeXml,
  getPathForPublicSection,
  PRODUCTION_ORIGIN,
  PUBLIC_INDEXABLE_ROUTES,
  renderPrerenderedPageHtml,
  resolvePublicSectionFromLocation,
  resolveSeoMetadataForLocation,
} from '../src/seo/publicRoutes.ts';
import { POLICY_SLUGS } from '../src/utils/legalPolicies.ts';

const MINIMAL_TEMPLATE = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <title>Placeholder</title>
    <meta name="description" content="Placeholder" />
    <script type="module" crossorigin src="/assets/index-abc123.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

test('PUBLIC_INDEXABLE_ROUTES covers all real public pages and policies while excluding private/non-existent routes', () => {
  const paths = PUBLIC_INDEXABLE_ROUTES.map((r) => r.path);
  assert.deepEqual(new Set(paths), new Set([
    '/',
    '/marketplace',
    '/gallery',
    '/about',
    ...POLICY_SLUGS.map((slug) => `/${slug}`),
  ]));
  assert.equal(paths.length, new Set(paths).size);
  for (const excluded of ['/pricing', '/admin', '/superadmin', '/staff', '/business', '/profile']) {
    assert.equal(paths.includes(excluded), false, `Expected ${excluded} to be excluded from indexable routes`);
  }
});

test('resolvePublicSectionFromLocation and getPathForPublicSection map clean paths and legacy query params', () => {
  assert.equal(resolvePublicSectionFromLocation('/'), 'home');
  assert.equal(resolvePublicSectionFromLocation('/marketplace'), 'marketplace');
  assert.equal(resolvePublicSectionFromLocation('/marketplace/'), 'marketplace');
  assert.equal(resolvePublicSectionFromLocation('/gallery'), 'gallery');
  assert.equal(resolvePublicSectionFromLocation('/about/'), 'about');
  assert.equal(resolvePublicSectionFromLocation('/profile'), 'profile');
  assert.equal(resolvePublicSectionFromLocation('/', '?section=marketplace'), 'marketplace');
  assert.equal(resolvePublicSectionFromLocation('/', '', '#about'), 'about');
  assert.equal(resolvePublicSectionFromLocation('/unknown-path'), 'home');

  assert.equal(getPathForPublicSection('home'), '/');
  assert.equal(getPathForPublicSection('marketplace'), '/marketplace');
  assert.equal(getPathForPublicSection('gallery'), '/gallery');
  assert.equal(getPathForPublicSection('about'), '/about');
  assert.equal(getPathForPublicSection('profile'), '/profile');
});

test('resolveSeoMetadataForLocation produces unique public metadata and noindex for private/portal routes', () => {
  const home = resolveSeoMetadataForLocation({
    portal: 'public',
    section: 'home',
    activePolicySlug: null,
  });
  const about = resolveSeoMetadataForLocation({
    portal: 'public',
    section: 'about',
    activePolicySlug: null,
  });
  const marketplace = resolveSeoMetadataForLocation({
    portal: 'public',
    section: 'marketplace',
    activePolicySlug: null,
  });
  const privacy = resolveSeoMetadataForLocation({
    portal: 'public',
    section: 'home',
    activePolicySlug: 'privacy-policy',
  });

  assert.equal(home.robots, 'index, follow');
  assert.equal(home.canonicalUrl, `${PRODUCTION_ORIGIN}/`);
  assert.equal(about.canonicalUrl, `${PRODUCTION_ORIGIN}/about`);
  assert.equal(marketplace.canonicalUrl, `${PRODUCTION_ORIGIN}/marketplace`);
  assert.equal(privacy.canonicalUrl, `${PRODUCTION_ORIGIN}/privacy-policy`);
  assert.equal(new Set([home.title, about.title, marketplace.title, privacy.title]).size, 4);
  assert.equal(
    new Set([home.description, about.description, marketplace.description, privacy.description]).size,
    4,
  );

  for (const restricted of [
    resolveSeoMetadataForLocation({ portal: 'superadmin', section: 'home', activePolicySlug: null }),
    resolveSeoMetadataForLocation({ portal: 'staff', section: 'home', activePolicySlug: null }),
    resolveSeoMetadataForLocation({ portal: 'business', section: 'home', activePolicySlug: null }),
    resolveSeoMetadataForLocation({ portal: 'public', section: 'profile', activePolicySlug: null }),
  ]) {
    assert.equal(restricted.robots, 'noindex, nofollow, noarchive');
  }
});

test('buildSitemapXml generates valid deduplicated absolute URLs with no private or dev routes', () => {
  const xml = buildSitemapXml(PRODUCTION_ORIGIN, PUBLIC_INDEXABLE_ROUTES, '2026-12-29');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.equal(xml.includes('localhost'), false);
  assert.equal(xml.includes('?'), true); // XML declaration <?xml ...?>
  assert.equal(/<loc>[^<]*\?[^<]*<\/loc>/.test(xml), false);

  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, PUBLIC_INDEXABLE_ROUTES.length);
  assert.equal(new Set(locs).size, locs.length);
  for (const loc of locs) {
    assert.equal(loc.startsWith(`${PRODUCTION_ORIGIN}/`), true);
  }
  for (const disallowed of ['/admin', '/superadmin', '/staff', '/business', '/profile', '/pricing']) {
    assert.equal(locs.includes(`${PRODUCTION_ORIGIN}${disallowed}`), false);
  }
});

test('buildRobotsTxt disallows private routes and references production sitemap', () => {
  const robots = buildRobotsTxt(PRODUCTION_ORIGIN);
  assert.match(robots, /^User-agent: \*/m);
  assert.match(robots, /^Allow: \/$/m);
  for (const p of DISALLOWED_ROBOTS_PATHS) {
    assert.equal(robots.includes(`Disallow: ${p}`), true);
  }
  assert.equal(robots.includes(`Sitemap: ${PRODUCTION_ORIGIN}/sitemap.xml`), true);
});

test('renderPrerenderedPageHtml embeds meaningful HTML, metadata, JSON-LD, and preserves Vite script tag', () => {
  for (const route of PUBLIC_INDEXABLE_ROUTES) {
    const html = renderPrerenderedPageHtml(route, MINIMAL_TEMPLATE, PRODUCTION_ORIGIN);
    assert.match(html, /<h1[^>]*>[^<]+<\/h1>/);
    assert.equal(html.includes(`<link rel="canonical" href="${PRODUCTION_ORIGIN}${route.path}" />`), true);
    assert.equal(html.includes(`<title>${escapeHtml(route.title)}</title>`), true);
    assert.equal(html.includes('property="og:title"'), true);
    assert.equal(html.includes('property="og:description"'), true);
    assert.equal(html.includes('property="og:url"'), true);
    assert.equal(html.includes('type="application/ld+json"'), true);
    assert.equal(html.includes('<script type="module" crossorigin src="/assets/index-abc123.js"></script>'), true);
    assert.equal(html.includes('data-prerendered="true"'), true);
    assert.equal(html.includes('Superadmin Portal'), false);
    assert.equal(html.includes('Business Dashboard'), false);
  }

  assert.equal(escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
  assert.equal(escapeXml('a&b"c<d>e\'f'), 'a&amp;b&quot;c&lt;d&gt;e&apos;f');
});
