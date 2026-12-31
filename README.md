# VSG Connect

Official community and discovery portal for Shaviyani Goidhoo, Maldives.

**Production URL:** `https://vsg-connect.pages.dev/`

## Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion, Lucide Icons
- **Backend / Auth / Database:** Firebase Authentication (Email/Password & Google Sign-In), Cloud Firestore, Firebase Storage (`storage.rules`), Cloud Messaging & consent-gated Analytics (`firebase-applet-config.json`, project `vsg-connect`, `(default)` database)
- **Optional Express Server:** `server.ts` (security headers, rate limiting, and `/api/*` token verification for server-hosted deployments)
- **Hosting:** Cloudflare Pages (static SPA output in `dist/`) + Pages Functions (`functions/api/[[path]].ts` for protected API routes and `functions/api/turnstile/verify.ts` for Turnstile)

## Local Development

```bash
bun install        # or npm install
npm run dev        # starts dev server on http://localhost:3000
```

## Scripts

```bash
npm run build      # production Vite build -> dist/
npm run lint       # TypeScript type-check (tsc --noEmit)
npx eslint .       # project & Firestore security rules linting
npm run test       # unit tests (tsx --test tests/*.test.ts)
```

## Environment Variables

See `.env.example` for variable names only. Never commit real secrets or `.env` files.

- `SESSION_SECRET` *(server deployments only)*: 32+ character random string for signing admin session tokens when running `server.ts`. Not required on Cloudflare Pages static hosting.
- `FIREBASE_PROJECT_ID_OVERRIDE` *(optional server override)*: Explicitly overrides `projectId` from `firebase-applet-config.json` (`FIREBASE_PROJECT_ID` is used only as a fallback if that file cannot be read).
- `APP_URL` *(server deployments only)*: Public origin URL.
- `VITE_FIREBASE_VAPID_KEY` *(public client env var — optional until push notifications are enabled)*: Public Web Push certificate key pair generated in Firebase Console → **Project Settings → Cloud Messaging → Web Push certificates**. Safe to expose in client builds. Never put private VAPID keys or service account JSON files in `VITE_*` variables.
- `VITE_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` *(optional)*: Cloudflare Turnstile keys for bot verification on public forms.

## PWA & Push Notifications Setup (Firebase Cloud Messaging)

VSG Connect includes:
1. **Animated Splash Screen** using the official unaltered Visit Shaviyani Goidhoo emblem, gated on real Firebase Auth & public config initialization (no artificial timers, honors `prefers-reduced-motion`).
2. **Installable PWA** with `public/manifest.webmanifest`, generated PNG icons (`pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`), offline fallback (`public/offline.html`), Android `beforeinstallprompt` install flow, and iOS Safari step-by-step **Add to Home Screen** guide.
3. **Single Unified Service Worker** (`public/sw.js`) combining static app-shell caching, offline fallback, FCM background notification display with foreground deduplication, and safe internal `notificationclick` routing. **Do not add a separate `firebase-messaging-sw.js`.**
4. **Push Notification Management** (`Notifications` tab in the Superadmin Dashboard + `Push Notification Preferences` inside Profile).

### Required Firebase Console & Production Setup for Live Push Delivery

The client registration UI, Firestore rules (`notification_preferences`, `push_tokens`, `push_notifications`), and Superadmin composer are fully implemented, but **live push delivery requires the following external configuration**:

1. **Generate a Web Push Certificate (VAPID Key):**
   - Open **Firebase Console → Project Settings → Cloud Messaging → Web configuration → Web Push certificates**.
   - Click **Generate key pair** and copy the public key string.
2. **Configure Environment Variable:**
   - Set `VITE_FIREBASE_VAPID_KEY="<your-public-key>"` in Cloudflare Pages environment variables (and local `.env` for dev builds), then rebuild (`bun run build`).
3. **Deploy a Server-Side FCM Sender (Firebase Cloud Functions recommended):**
   - Static Cloudflare Pages hosting cannot hold Firebase Admin credentials or send FCM messages securely.
   - Deploy a Firebase Cloud Function (triggered on `push_notifications/{notifId}` creation/update when `status == "awaiting_sender"`, plus a scheduled function for `status == "scheduled"`) that:
     - Verifies the record was written by an authorized Superadmin.
     - Loads matching `notification_preferences` (where `pushEnabled == true` and category is enabled) and active `push_tokens`.
     - Sends multicast Web Push payloads via `admin.messaging().sendEachForMulticast()` using the `data` fields (`notificationId`, `title`, `body`, `category`, `url`, `image`) so `public/sw.js` can deduplicate and route cleanly.
     - Marks invalid/unregistered tokens (`messaging/registration-token-not-registered`) `isActive: false`.
     - Updates `push_notifications/{notifId}` with `accepted_by_fcm`, `partial_failure`, or `failed` and real counts (`acceptedByFcm`, `failedCount`, `targetTokens`, `errorSummary`).
4. **iOS / iPadOS Note:**
   - Apple supports Web Push on **iOS/iPadOS 16.4+** only after the user installs VSG Connect from **Safari → Share → Add to Home Screen** and opens the app from the Home Screen icon.

## Required Cloudflare Pages Backend Secrets

The Superadmin server-session check and protected `/api/*` routes run in **Cloudflare Pages Functions**. They require three runtime secrets. These are not created by GitHub, Vite build variables, or Firebase browser configuration.

In **Cloudflare Dashboard → Workers & Pages → vsg-connect → Settings → Variables and Secrets**, add the following under the **Production** environment. Choose **Secret** for each one (not a `VITE_` variable):

| Name | Value requirements | How to obtain it |
| --- | --- | --- |
| `SESSION_SECRET` | A permanent random string of at least 32 bytes | Generate with `openssl rand -hex 32` |
| `MFA_ENCRYPTION_KEY` | A permanent 32-byte key, encoded as 64 hexadecimal characters | Generate with `openssl rand -hex 32` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | The complete JSON contents of a Firebase service-account key for project `vsg-connect` | Firebase Console → Project settings → Service accounts → Generate new private key |

**Important security notes:**
- Paste the complete service-account JSON into the Cloudflare Secret value field. Do not upload the JSON file to GitHub, place it in `.env` committed to Git, or use a `VITE_` prefix.
- Keep the generated `SESSION_SECRET` and `MFA_ENCRYPTION_KEY` stable across deployments. Do not regenerate `MFA_ENCRYPTION_KEY` after users have enrolled in MFA; existing encrypted authenticator secrets may become unreadable.
- If a local Cloudflare Pages Functions environment is used, put local-only values in `.dev.vars` (already ignored by Git). Never commit `.dev.vars`.
- These three secrets are required even while the temporary MFA enforcement switch is off. They secure session signing, encryption-at-rest support, and server-side Firebase role lookup.
- Optional `REQUIRE_MFA` is a **Text** variable. Set it to `false` only while MFA enforcement is intentionally paused; set it to `true` when ready to enforce server-side MFA. Do not confuse this with the three required secrets.

After adding or changing Production secrets, trigger a new Cloudflare Pages deployment so the Functions runtime receives the updated bindings. Then visit `/api/health`. The endpoint reports only the names of missing settings; it never returns secret values. A healthy configuration returns `"configured": true` and an empty `"missing"` array. If it lists a name, add or correct that exact Cloudflare secret.
## Cloudflare Pages Deployment

- **Build command:** `bun run build` (or `npm run build`)
- **Build output directory:** `dist`
- **SPA routing:** `public/_redirects` (`/* /index.html 200`)
- **Security & cache headers:** `public/_headers` (CSP with `worker-src 'self'` & FCM endpoints, no-cache for `/sw.js`, `application/manifest+json` for `/manifest.webmanifest`, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `COOP`, `Permissions-Policy`)
- **Firebase Authorized Domains:** Ensure `vsg-connect.pages.dev` (and any preview domain) is listed under **Firebase Console → Authentication → Settings → Authorized domains**.

## Architecture Notes

- **Code-splitting:** `BusinessPortalView`, `StaffPortalView`, and `SuperadminPortalView` are lazy-loaded via `src/utils/lazyWithRetry.ts` and wrapped in route-scoped `ErrorBoundary` + `Suspense` fallbacks.
- **Public Policies & Privacy Consent:** `/privacy-policy`, `/terms-and-conditions`, and `/cookie-policy` are publicly accessible and editable from the Superadmin **Policies & Legal** tab (`LegalPoliciesAdminPanel`). Firebase Analytics remains disabled until the visitor opts in via Cookie Settings (`PrivacyConsentManager`).
- **Live Partners & Sponsors Carousel:** `PartnersCarousel` runs an infinite modulo-wrapped `requestAnimationFrame` loop with drag/swipe pointer capture, play/pause toggle, previous/next controls, pagination dots, hover pause, keyboard support, and reduced-motion fallback. Managed via `PartnersAdminPanel` in the Superadmin Portal.
- **Error classification:** `src/utils/errorClassification.ts` centralizes `classifyBackendResponse()`, `normalizeError()`, `getUserFriendlyErrorMessage()`, and `handleApiError()` across all 11 standard error categories without leaking internal error payloads.
- **Static-host auth handling:** `classifyBackendAuthResponse()` distinguishes missing static-host `/api/*` routes from explicit server `401`/`403` JSON denials. Firestore security rules remain authoritative on every database read and write.
- **Media & Storage:** `storage.rules` restricts uploads under `gallery/`, `marketplace/`, and `reviews/` to authenticated JPEG/PNG/WebP images up to 5 MB. Partner logos are also rasterized and validated client-side.

