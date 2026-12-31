# VSG Connect — Security & Hardening Guide

> **Architecture Note:** VSG Connect currently runs on **Firebase** (Firebase Authentication, Cloud Firestore, Firebase Storage, Cloud Messaging, and Analytics) — **not** Supabase. Active database enforcement lives in `firestore.rules` and `storage.rules`. An optional reference SQL migration for Supabase/PostgreSQL is provided at `docs/supabase_rls_hardening_reference.sql` in case you ever migrate off Firebase.

## 1. Protecting the Super Admin Route

1. **Rotate the Admin URL**
   - Generate an unguessable slug (e.g. `/vsg-ctrl-9x8k2`).
   - Set **both** `VITE_ADMIN_BASE_PATH` (client build) and `ADMIN_BASE_PATH` (Express server, if used) to that slug.
   - Once set to a custom value, legacy `/admin` and `/superadmin` routes stop matching automatically.
   - Update your `public/_headers` file to include the rotated slug with `X-Robots-Tag: noindex, nofollow, noarchive` and `X-Frame-Options: DENY`.
2. **Search Engine Protection**
   - `public/robots.txt` disallows `/admin`, `/superadmin`, `/staff`, and `/api/`.
   - The app injects `<meta name="robots" content="noindex, nofollow, noarchive">` whenever the Super Admin or Staff workspace is active.
3. **Idle Session Timeout**
   - Authenticated Super Admin and Staff sessions display a warning after 28 minutes of inactivity and automatically sign out at 30 minutes.
4. **Never Rely on Frontend Hiding**
   - All authorization is verified server-side in `firestore.rules`, `storage.rules`, and `server.ts` (`requireVerifiedSuperadmin`).

## 2. Putting Super Admin Behind Cloudflare Access (Zero Trust Free Tier)

1. Open **Cloudflare Dashboard → Zero Trust → Access → Applications**.
2. Click **Add an application → Self-hosted**.
3. Set the **Application domain** to your production host (e.g. `vsg-connect.pages.dev`) and **Path** to your rotated admin slug (e.g. `vsg-ctrl-9x8k2`).
4. Under **Identity providers**, enable **One-time PIN (Email OTP)** (included free) or Google Workspace SSO with MFA enforced.
5. Create an **Allow policy** matching **only** the two designated Superadmin emails:
   - `arstudiosone@gmail.com`
   - `visitshaviyanigoidhoomv@gmail.com`
6. Set **Session Duration** to **8 hours** (matching `server.ts` token lifetime) or shorter.
7. Save the application and test visiting the rotated admin path in an incognito browser to confirm the Cloudflare Access OTP gate appears before the SPA loads.

## 3. Cloudflare Turnstile (Free Tier Bot Protection)

1. Open **Cloudflare Dashboard → Turnstile → Add Site**.
2. Add your production domain (`vsg-connect.pages.dev`) and select **Managed** mode.
3. Copy the **Site Key** into `VITE_TURNSTILE_SITE_KEY` (public frontend env var).
4. Copy the **Secret Key** into `TURNSTILE_SECRET_KEY` (server-side secret **only** — never prefix with `VITE_`).
5. On static Cloudflare Pages hosting, route `POST /api/turnstile/verify` via a **Cloudflare Pages Function** (`functions/api/turnstile/verify.ts`) or your Express server (`server.ts`) so token verification always runs server-side before accepting submissions.

## 4. Deploying Firebase Rules to `vsg-connect`

Always deploy both Firestore and Storage rules after editing:

```bash
firebase deploy --only firestore:rules,storage --project vsg-connect
```

Verify in Firebase Console:
- **Authentication → Sign-in method**: Google enabled; Authorized domains include `vsg-connect.pages.dev`.
- **Firestore → Rules**: Deny-by-default fallback active; `audit_logs` is append-only (`update, delete: if false`).
- **Storage → Rules**: Only `image/jpeg`, `image/png`, and `image/webp` up to **5 MB** allowed; owner-scoped writes and deletes.

## 5. Secret Rotation Checklist

- **`SESSION_SECRET`**: Rotate immediately with `openssl rand -hex 32` if exposed or every 90 days; rotating invalidates all active server admin session tokens.
- **`TURNSTILE_SECRET_KEY`**: Rotate in Cloudflare Dashboard → Turnstile → Settings and update server secrets.
- **Firebase Service Account / Admin Keys**: Revoke in Google Cloud Console → IAM & Admin → Service Accounts if ever leaked; never commit JSON key files to Git.
- **Automated Scanning**: `.github/workflows/security.yml` runs **Gitleaks** and dependency audits (`bun audit` / `npm audit --audit-level=high`) on every push and pull request.

## 6. Firebase Browser API Key Restrictions (Google Cloud Console)

> Firebase Web API keys are public client identifiers (not admin secrets). Real protection comes from HTTP referrer restrictions, minimal Google API allowlists, Firebase App Check, and strict `firestore.rules` / `storage.rules`.

**Google Cloud Console → APIs & Services → Credentials → Browser key (used by `vsg-connect`):**

1. **Application restrictions → HTTP referrers (websites)**
   - Production: `https://vsg-connect.pages.dev/*`
   - Preview subdomains *(only if Cloudflare Pages preview branches are actively used)*: `https://*.vsg-connect.pages.dev/*`
   - Local development *(add only on a separate dev key or temporarily during local testing)*: `http://localhost:3000/*`
   - Add any custom domain only after verifying DNS ownership and adding it to Firebase Authentication **Authorized domains**.
   - Do **not** leave restrictions set to `None` or unrestricted wildcard domains (`*`).

2. **API restrictions → Restrict key (minimum required allowlist based on current SDK imports)**
   - **Identity Toolkit API** (`identitytoolkit.googleapis.com`) — Email/Password & Google Sign-In (`firebase/auth`)
   - **Token Service API** (`securetoken.googleapis.com`) — Firebase ID token refresh (`firebase/auth`)
   - **Cloud Firestore API** (`firestore.googleapis.com`) — public and authenticated Firestore access (`firebase/firestore`)
   - **Cloud Storage for Firebase API** (`firebasestorage.googleapis.com`) — initialized in `src/lib/firebase.ts` (`storage.rules`) for future/configured media uploads
   - **Firebase Installations API** (`firebaseinstallations.googleapis.com`) — required by Firebase Cloud Messaging and consent-gated Firebase Analytics
   - **Firebase Cloud Messaging API** (`fcm.googleapis.com`) & **FCM Registration API** (`fcmregistrations.googleapis.com`) — push token registration (`src/services/pushNotificationsService.ts`)
   - **Firebase App Check API** (`firebaseappcheck.googleapis.com`) — add **before** enabling App Check
   - *(Do not enable unused APIs such as Maps, Gemini, Realtime Database, or Remote Config on this browser key.)*

3. **Verification reminder**: Test sign-in (Google + Email/Password), public reads, Business Portal, and Superadmin Portal immediately after saving restrictions in Google Cloud Console.

## 7. Firebase App Check (Monitored Rollout)

- `src/lib/firebase.ts` includes an **opt-in** Firebase App Check initializer (`ReCaptchaEnterpriseProvider`) gated behind `VITE_FIREBASE_APP_CHECK_SITE_KEY` (or `firebase-applet-config.json` `recaptchaSiteKey`).
- **Cloudflare Turnstile vs App Check:** Cloudflare Turnstile protects form submissions (`POST /api/turnstile/verify`), but is not a built-in browser App Check provider without a custom backend minting tokens via Firebase Admin IAM. For static Cloudflare Pages hosting, **reCAPTCHA Enterprise** is the compatible built-in provider.
- **Safe rollout steps:**
  1. Register `vsg-connect.pages.dev` under **Firebase Console → App Check → Apps → Web (reCAPTCHA Enterprise)**.
  2. `https://www.google.com` and `https://www.recaptcha.net` are already allowed in `script-src` and `frame-src` in `public/_headers` and `server.ts`.
  3. Set `VITE_FIREBASE_APP_CHECK_SITE_KEY` in Cloudflare Pages. In local development (`localhost` / `127.0.0.1` / `[::1]` with `import.meta.env.DEV`), Firebase's official debug provider activates automatically (set `VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN="false"` to opt out locally). Production builds strip the debug-provider assignment completely.
  4. Redeploy and monitor **App Check → Metrics** until legitimate client requests show near-100% verified tokens.
  5. Only **after** verifying metrics across desktop/mobile browsers, enable enforcement for Firestore, Storage, and Authentication one service at a time.

## 8. Cloudflare Pages Environment Variables

| Variable | Visibility | Purpose |
|---|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`, `VITE_FIREBASE_DATABASE_ID` | Public (`VITE_*`) | Optional overrides for `firebase-applet-config.json` |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Public (`VITE_*`) | Opt-in reCAPTCHA Enterprise site key for App Check |
| `VITE_FIREBASE_VAPID_KEY` | Public (`VITE_*`) | Web Push certificate public key |
| `VITE_TURNSTILE_SITE_KEY` | Public (`VITE_*`) | Cloudflare Turnstile public site key |
| `VITE_ADMIN_BASE_PATH`, `VITE_STAFF_BASE_PATH` | Public (`VITE_*`) | Optional custom portal routing slugs |
| `SESSION_SECRET`, `TURNSTILE_SECRET_KEY`, `GEMINI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_*` | **Private server-only** | **Never** prefix with `VITE_` and **never** commit to Git |

