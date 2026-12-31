/**
 * Cloudflare Pages Middleware — Static Asset Fallback Protection
 *
 * Prevents missing hashed assets (e.g., old /assets/*.css or /assets/*.js after a deploy)
 * from falling through to the SPA `/* /index.html 200` rule and being cached for 1 year
 * with `Content-Type: text/html`. Returns HTTP 404 with `Cache-Control: no-store` instead.
 */

const STATIC_ASSET_EXT_RE = /\.(?:css|js|mjs|map|png|jpe?g|webp|gif|svg|ico|woff2?|webmanifest|json|xml|txt)$/i;

interface MiddlewareContext {
  request: Request;
  next: () => Promise<Response>;
}

export async function onRequest(context: MiddlewareContext): Promise<Response> {
  const url = new URL(context.request.url);
  const path = url.pathname;
  const expectsStaticAsset = path.startsWith('/assets/') || STATIC_ASSET_EXT_RE.test(path);

  const response = await context.next();

  if (expectsStaticAsset) {
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (response.status === 200 && contentType.includes('text/html')) {
      return new Response('Not Found', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
  }

  return response;
}
