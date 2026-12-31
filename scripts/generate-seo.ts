import fs from 'node:fs';
import path from 'node:path';
import {
  buildRobotsTxt,
  buildSitemapXml,
  PRODUCTION_ORIGIN,
  PUBLIC_INDEXABLE_ROUTES,
  renderPrerenderedPageHtml,
} from '../src/seo/publicRoutes.ts';

const ROOT_DIR = process.cwd();
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');
const TEMPLATE_PATH = path.join(DIST_DIR, 'index.html');

if (!fs.existsSync(TEMPLATE_PATH)) {
  throw new Error(
    `Missing built template at ${TEMPLATE_PATH}. Run "vite build" before generating SEO files.`,
  );
}

const templateHtml = fs.readFileSync(TEMPLATE_PATH, 'utf8');
const origin = process.env.SITE_URL?.trim() || PRODUCTION_ORIGIN;
const buildDate = new Date().toISOString().slice(0, 10);

for (const route of PUBLIC_INDEXABLE_ROUTES) {
  const renderedHtml = renderPrerenderedPageHtml(route, templateHtml, origin);
  const targetPath =
    route.path === '/'
      ? path.join(DIST_DIR, 'index.html')
      : path.join(DIST_DIR, route.path.replace(/^\/+/, ''), 'index.html');

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, renderedHtml, 'utf8');
}

const sitemapXml = buildSitemapXml(origin, PUBLIC_INDEXABLE_ROUTES, buildDate);
fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), sitemapXml, 'utf8');
fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

const robotsTxt = buildRobotsTxt(origin);
fs.writeFileSync(path.join(DIST_DIR, 'robots.txt'), robotsTxt, 'utf8');
fs.writeFileSync(path.join(PUBLIC_DIR, 'robots.txt'), robotsTxt, 'utf8');

console.log(
  `[seo] Prerendered ${PUBLIC_INDEXABLE_ROUTES.length} public routes, sitemap.xml, and robots.txt for ${origin}`,
);
