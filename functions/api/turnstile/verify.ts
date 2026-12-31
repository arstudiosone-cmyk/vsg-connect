interface TurnstileEnv {
  TURNSTILE_SECRET_KEY?: string;
}

interface PagesFunctionContext {
  request: Request;
  env: TurnstileEnv;
}

interface TurnstileVerifyOutcome {
  success?: boolean;
  action?: string;
}

const ACTION_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_BODY_BYTES = 16 * 1024;
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: BASE_HEADERS,
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSameOriginRequest(request: Request): boolean {
  const fetchSite = (request.headers.get('sec-fetch-site') ?? '').trim().toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const origin = (request.headers.get('origin') ?? '').trim();
  if (!origin) return true;
  if (origin === 'null') return false;

  try {
    const reqUrl = new URL(request.url);
    const originUrl = new URL(origin);
    return originUrl.host.toLowerCase() === reqUrl.host.toLowerCase();
  } catch {
    return false;
  }
}

export async function onRequestPost({ request, env }: PagesFunctionContext): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return jsonResponse({ verified: false, error: 'Cross-origin request denied.' }, 403);
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return jsonResponse({ verified: false, error: 'Unsupported content type.' }, 415);
  }

  const secret = typeof env.TURNSTILE_SECRET_KEY === 'string' ? env.TURNSTILE_SECRET_KEY.trim() : '';
  if (!secret) {
    return jsonResponse(
      {
        verified: false,
        error: 'Bot verification service is not configured.',
        code: 'TURNSTILE_NOT_CONFIGURED',
      },
      503,
    );
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ verified: false, error: 'Request payload is too large.' }, 413);
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ verified: false, error: 'Unable to read request body.' }, 400);
  }

  if (rawText.length > MAX_BODY_BYTES) {
    return jsonResponse({ verified: false, error: 'Request payload is too large.' }, 413);
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    return jsonResponse({ verified: false, error: 'Invalid JSON payload.' }, 400);
  }

  if (!isPlainObject(parsedBody)) {
    return jsonResponse({ verified: false, error: 'Invalid verification payload.' }, 400);
  }

  const rawToken = parsedBody.token;
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (token.length < 10 || token.length > 4096) {
    return jsonResponse({ verified: false, error: 'Missing verification token.' }, 400);
  }

  let action: string | undefined;
  if (parsedBody.action !== undefined) {
    if (typeof parsedBody.action !== 'string') {
      return jsonResponse({ verified: false, error: 'Invalid verification action.' }, 400);
    }
    const trimmedAction = parsedBody.action.trim();
    if (!ACTION_PATTERN.test(trimmedAction)) {
      return jsonResponse({ verified: false, error: 'Invalid verification action.' }, 400);
    }
    action = trimmedAction;
  }

  const formBody = new URLSearchParams({
    secret,
    response: token,
  });

  const remoteIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (remoteIp) {
    formBody.set('remoteip', remoteIp);
  }

  try {
    const verifyRes = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString(),
      signal: AbortSignal.timeout(10000),
    });

    if (!verifyRes.ok) {
      return jsonResponse(
        { verified: false, error: 'Verification service unavailable.' },
        502,
      );
    }

    const outcome = (await verifyRes.json()) as TurnstileVerifyOutcome;
    const actionMatches = !action || !outcome.action || outcome.action === action;

    if (outcome.success === true && actionMatches) {
      return jsonResponse({ verified: true }, 200);
    }

    return jsonResponse(
      { verified: false, error: 'Bot verification failed. Please retry.' },
      403,
    );
  } catch {
    return jsonResponse(
      { verified: false, error: 'Failed to contact verification service.' },
      502,
    );
  }
}
