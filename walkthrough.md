# Security Summary

**Reviewed Files**: Firebase config (`firebase-applet-config.json`, `src/lib/firebase.ts`, `src/utils/firebaseConfig.ts`), `.env.example`, `firestore.rules`, `storage.rules`, `firebase.json`, `vite.config.ts`, `server.ts`, `functions/api/turnstile/verify.ts`, `public/_headers`, `public/robots.txt`, `public/sw.js`, `src/utils/adminRoute.ts`, `src/utils/authSecurity.ts`, `src/utils/vsgLogic.ts`, `src/utils/legalPolicies.ts`, `src/components/MfaSecurityGate.tsx`, `src/components/AuthPanel.tsx`, `src/components/BusinessPortalView.tsx`, `src/components/SuperadminPortalView.tsx`, `src/App.tsx`, `tests/security-audit.test.ts`, `tests/security-hardening.test.ts`
**Issues Resolved**: 11 (plus external Firebase Console, Google Cloud Console, and Cloudflare configuration follow-ups)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Nested Private Route Protection | `src/utils/adminRoute.ts`, `src/utils/vsgLogic.ts`, `src/App.tsx`, `server.ts`, `public/_headers` | 55 | Prefix matching for `/admin/*`, `/superadmin/*`, `/staff/*`, and `/business/*` needed uniform protection across nested subroutes, headers, and tab deep-links. | High | Fixed | Added `matchesPrefixPath()`, `matchesBusinessPath()`, `isPrivateOrProtectedPath()`, `resolveAdminSubtabFromPath()`, and `resolveBusinessSubtabFromPath()`, and applied `X-Robots-Tag: noindex, nofollow, noarchive` and production `X-Frame-Options: DENY` across every nested private route. |
| Mandatory TOTP 2FA on Private Portals | `src/lib/firebase.ts`, `src/components/MfaSecurityGate.tsx`, `src/components/AuthPanel.tsx`, `src/App.tsx`, `server.ts` | 1 | Private portals required real two-factor authentication using Firebase Auth TOTP with server-side `sign_in_second_factor` verification and no third-party QR image calls. | High | Fixed | Implemented Firebase Auth TOTP MFA (`TotpMultiFactorGenerator`, `multiFactor`, `getMultiFactorResolver`) with local in-memory enrollment, `MfaSecurityGate` rendered before mounting private portals, and server-side MFA enforcement (`REQUIRE_MFA` / production default). |
| Short-Lived Revocable Sessions & Idle Timeout | `src/utils/authSecurity.ts`, `server.ts`, `src/App.tsx` | 44 | Admin session tokens lacked immediate server-side revocation on logout and 30-minute idle logout did not cover Business Portal sessions. | High | Fixed | Shortened token TTL to 1 hour (8-hour ceiling) with `jti`, `iat`, and `mfaVerified` claims; added bounded `SessionRevocationStore` and `POST /api/auth/logout`; extended 30-minute idle timeout to Business Portal; kept tokens strictly in React memory. |
| Cross-Origin Request Protection (CSRF) | `src/utils/authSecurity.ts`, `server.ts`, `functions/api/turnstile/verify.ts` | 178 | State-changing `/api/*` endpoints and the Turnstile verification function did not reject cross-site or foreign `Origin` headers. | High | Fixed | Added `isAllowedOrigin()` checking `Sec-Fetch-Site` and `Origin` against host/forwarded host/`APP_URL` and returned HTTP 403 on cross-origin state-changing requests. |
| Turnstile Error & Source Map Hygiene | `server.ts`, `functions/api/turnstile/verify.ts`, `vite.config.ts` | 1 | Turnstile 503 responses disclosed an environment variable name and `build.sourcemap` was not explicitly locked to `false`. | Low | Fixed | Replaced Turnstile 503 copy with generic messaging, set `build.sourcemap: false` in `vite.config.ts`, and confirmed zero `.map` files or private secrets exist in `dist/`. |
| Firestore Rules Self-Update & Log Binding | `firestore.rules` | 699, 807, 827, 936 | Suspended users could still update profile fields, audit/staff logs did not bind actor/staff email to the auth token email, and enquiries did not require an approved business target. | Medium | Fixed | Required `existing().status == 'active'` for user self-updates, bound `actorEmail` and `staffEmail` to `request.auth.token.email`, and enforced `businesses/{id}.status == 'approved'` on enquiry creation. |
| Open Redirect Input Hardening | `src/utils/vsgLogic.ts` | 247 | `sanitizeExternalUrl()` allowed protocol-relative edge cases and percent-encoded raw angle brackets in `new URL()`. | Low | Fixed | Rejected `/[\s<>"']/` before URL parsing plus `//` and `/\` relative prefixes to match `firestore.rules` `isValidSafeUrl`. |
| Legal Policy Write Scope | `firestore.rules` | 1158 | `site_config/settings` allowed staff with `cms:publish` to modify `payload.legalPolicies` even though the UI restricts **Policies & Legal** to Superadmins, and `create` did not enforce `sectionKey == docId`. | Medium | Fixed | Added `incoming().sectionKey == docId` on create/update and restricted `payload.legalPolicies` changes in `site_config/settings` strictly to `isAdmin()`. |
| News & Events Author Attribution | `firestore.rules` | 979, 1006 | `news` and `events` rules validated `authorUid` format but did not enforce `incoming().authorUid == request.auth.uid` on create or preserve `existing().authorUid` on update. | Low | Fixed | Required `incoming().authorUid == request.auth.uid` on create and `incoming().authorUid == existing().authorUid` on update for both `/news` and `/events`. |
| Storage Filename Check | `storage.rules` | 38 | `isSafeFileName()` allowed `..` inside filenames matching `^[a-zA-Z0-9._-]+$`. | Low | Fixed | Added explicit `!fileName.matches('.*\\.\\..*')` rejection while preserving existing JPEG/PNG/WebP and 5 MB checks. |
| Firebase App Check Readiness | `src/lib/firebase.ts`, `src/utils/firebaseConfig.ts` | 1 | Firebase App Check was not wired for monitored rollout, and `VITE_FIREBASE_*` overrides were not supported for Cloudflare Pages builds. | Medium | Fixed | Added pure `resolveFirebaseWebConfig()` and opt-in, non-enforcing `initializeAppCheck` (`ReCaptchaEnterpriseProvider`) gated behind `VITE_FIREBASE_APP_CHECK_SITE_KEY`, with debug tokens blocked in production. |
| Env Separation & Key Guidance | `.env.example`, `SECURITY.md` | 1 | `.env.example` did not separate public `VITE_FIREBASE_*` configuration from private server-only variables or document Google Cloud Console API key restrictions. | Low | Fixed | Grouped `.env.example` into public vs server-only sections and documented HTTP referrer, minimum Google API allowlist, and App Check rollout guidance in `SECURITY.md`. |
| Rules Deployment & Identity Platform MFA | Firebase Console (`vsg-connect`) | External | Updated `firestore.rules`, `storage.rules`, and Identity Platform TOTP MFA enrollment must be deployed/enabled in the external Firebase project. | High | Needs Follow-Up | Deploy `firestore.rules` and `storage.rules` and enable Identity Platform TOTP MFA in Firebase Console for `vsg-connect`. |
| Live API Key Restrictions | Google Cloud Console (`vsg-connect`) | External | Browser API key HTTP referrer and API allowlist settings cannot be read or modified from this workspace. | High | Needs Follow-Up | Configure HTTP referrers and the minimum Google API allowlist manually in Google Cloud Console (documented in `SECURITY.md` Section 6). |
| Custom Email Domain DNS | External DNS / Email Provider | External | No custom email-sending provider (Resend/SendGrid/Mailgun/SMTP) is configured; emails use Firebase Authentication's default sender (`vsg-connect.firebaseapp.com`). | Info | Needs Follow-Up | If adopting a custom domain, configure a provider and add exact provider-generated SPF/DKIM plus monitored DMARC (`p=none`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Single Browser API Key | `firebase-applet-config.json` | Exactly one Firebase project configuration (`vsg-connect`, `(default)` database) exists with no duplicate keys or secondary projects. No secret values are printed in reports or logs. |
| No Exposed Admin Secrets | `src/`, `public/`, `server.ts` | Zero Firebase Admin private keys, service account JSON files, `SESSION_SECRET`, or `TURNSTILE_SECRET_KEY` appear in client bundles or `VITE_*` variables. `server.ts` only uses `verifyIdToken()` against Google public JWT certificates. |
| Deny-by-Default Rules | `firestore.rules`, `storage.rules` | Global deny fallback active. Users cannot self-assign `superadmin`/`moderator` roles; business owners cannot self-approve or access other owners' enquiries; `audit_logs` is append-only; Storage enforces 5 MB JPEG/PNG/WebP allowlists and owner-scoped writes. |
| Prerendered Public Isolation | `src/seo/publicRoutes.ts`, `public/_headers`, `public/robots.txt` | Only public indexable routes are prerendered or added to `sitemap.xml`. Private portals (`/admin`, `/superadmin`, `/staff`, `/business`, `/profile`) emit `noindex, nofollow, noarchive` headers and meta tags and are excluded from service worker caching. |
| Key-Redacted Diagnostics | `src/utils/firebaseConfig.ts` | `redactFirebaseConfigForDiagnostics()` reports config presence flags without ever returning the raw browser API key. |
| Production Build Hygiene | `vite.config.ts`, `dist/` | `dist/` contains zero `.map` source maps, zero private keys (`GEMINI_API_KEY`, `TURNSTILE_SECRET_KEY`, `SESSION_SECRET`, `firebase-admin`), and only the single public Firebase Web API key from `firebase-applet-config.json`. |
| Automated Test Suite | `tests/security-audit.test.ts`, `tests/security-hardening.test.ts` | 97/97 unit and security invariant tests pass under `npm run test`, alongside strict TypeScript (`tsc --noEmit --strict`) and ESLint rules checks. |
| Dependency Security | `package.json`, `bun.lock` | `bun audit` checked all 500 installed packages with zero known vulnerabilities. |

## PoC Verification

### Staff Modification of Legal Policies via `site_config/settings`
#### Summary
| Field | Value |
|---|---|
| Issue Type | Overbroad Write Scope in Firestore Rules |
| Impact | Medium |
| Affected File | `firestore.rules:1141` |
| Test Scenario | A staff user with `cms:publish` attempts to `update` `site_config/settings` with a modified `payload.legalPolicies`, or `create` `site_config/settings` with `sectionKey: "home"` to spoof another section. |

#### How It Was Fixed
Added `incoming().sectionKey == docId` on create/update and required `isAdmin()` whenever `legalPolicies` is set or changed on `site_config/settings`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Staff member submits update touching `payload.legalPolicies` on `site_config/settings` | Rule evaluates `match /site_config/{docId}` `allow update` |
| 2 | `docId != 'settings'` is `false`, `isAdmin()` is `false`, and `incoming().payload.get('legalPolicies', null) == existing().payload.get('legalPolicies', null)` is `false` | Permission condition evaluates `false` |
| 3 | Firestore rejects the write while allowing normal CMS updates on non-legal settings fields | **Handled Safely** |

#### Conclusion
**Fix Verified** - Staff publishers can no longer alter `legalPolicies` or spoof `sectionKey` on `site_config/settings`.

### App Check Debug Token Leakage in Production
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Debug Configuration Guard |
| Impact | Medium |
| Affected File | `src/utils/firebaseConfig.ts:122` |
| Test Scenario | Production build receives `VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN=true` alongside a valid site key. |

#### How It Was Fixed
`resolveAppCheckConfig()` explicitly requires `!params.isProduction` before setting `allowDebugToken: true`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `resolveAppCheckConfig({ siteKey: 'prod-site-key', isProduction: true, debugTokenFlag: 'true' })` runs | Evaluates `!params.isProduction` |
| 2 | `allowDebugToken` returns `false` | Debug flag is never written to `globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN` |
| 3 | App Check uses only the real `ReCaptchaEnterpriseProvider` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Covered by `tests/firebaseConfig.test.ts` and verified passing.

### Storage Filename Dot-Dot Sequence
#### Summary
| Field | Value |
|---|---|
| Issue Type | Filename Validation Tightening |
| Impact | Low |
| Affected File | `storage.rules:42` |
| Test Scenario | Authenticated upload targeting `/gallery/{uid}/bad..name.jpg` |

#### How It Was Fixed
Added `!fileName.matches('.*\\.\\..*')` inside `isSafeFileName()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Upload arrives with filename containing `..` | `allow create, update` evaluates `isSafeFileName(fileName)` |
| 2 | `!fileName.matches('.*\\.\\..*')` returns `false` | Rule denies request |
| 3 | Legitimate filenames like `photo-1.webp` continue passing | **Handled Safely** |

#### Conclusion
**Fix Verified** - Disallows dot-dot segments in uploaded Storage filenames.

### News & Events Author Attribution Spoofing
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership Check on Content Creation / Update |
| Impact | Low |
| Affected File | `firestore.rules:970, 995` |
| Test Scenario | An authorized staff user with `news:create` or `events:edit` submits a document with `authorUid` set to another user's UID. |

#### How It Was Fixed
Added `incoming().authorUid == request.auth.uid` on `create` and `incoming().authorUid == existing().authorUid` on `update` for both `/news/{newsId}` and `/events/{eventId}`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Staff member attempts to create a `/news` item with another user's `authorUid` | Rule evaluates `match /news/{newsId}` `allow create` |
| 2 | `incoming().authorUid == request.auth.uid` evaluates `false` | Permission condition fails |
| 3 | Firestore rejects the write; legitimate creates with the caller's UID continue passing | **Handled Safely** |

#### Conclusion
**Fix Verified** - News and event authorship can no longer be spoofed or reassigned on update.

### Direct Unauthenticated Access to Nested Private Routes
#### Summary
| Field | Value |
|---|---|
| Issue Type | Private Route Protection & Pre-Render Isolation |
| Impact | High |
| Affected Files | `src/utils/adminRoute.ts`, `src/utils/vsgLogic.ts`, `src/App.tsx`, `server.ts`, `public/_headers` |
| Test Scenario | Unauthenticated browser navigates directly to `/admin/dashboard`, `/admin/settings`, `/admin/users`, `/admin/security`, `/admin/content`, `/admin/businesses`, `/business/dashboard`, `/business/profile`, `/business/bookings`, `/business/settings`, `/staff/dashboard`, `/staff/tasks`, or `/staff/profile`. |

#### How It Was Fixed
Replaced exact path checks with segment-safe prefix matching (`matchesPrefixPath()`), wired `MfaSecurityGate` before mounting private portal views, and emitted `X-Robots-Tag: noindex, nofollow, noarchive` and production `X-Frame-Options: DENY` headers on all nested private routes.

#### Step-by-Step Trace
| Step | What Happens | Outcome |
|---|---|---|
| 1 | Direct GET hits `/admin/dashboard`, `/business/settings`, or `/staff/tasks` | Server returns `X-Robots-Tag: noindex, nofollow, noarchive` and `X-Content-Type-Options: nosniff` |
| 2 | Client checks auth state before mounting portal view | Renders sign-in form (`input[type="password"]`) only; zero private dashboard text appears |
| 3 | Unauthenticated API calls hit `/api/admin/session`, `/api/admin/notifications/status`, `/api/admin/notifications/send`, `/api/auth/portal-access`, `/api/auth/verify-session` | Server responds with HTTP `401` |

#### Conclusion
**Fix Verified** - Confirmed live via `curl` and headless browser navigation across all 13 nested routes with zero dashboard leaks and zero horizontal overflow.

### Cross-Origin State-Changing API Requests (CSRF)
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Origin Validation on API Mutations |
| Impact | High |
| Affected Files | `src/utils/authSecurity.ts`, `server.ts`, `functions/api/turnstile/verify.ts` |
| Test Scenario | Foreign site sends `POST /api/auth/verify-session` or `POST /api/turnstile/verify` with `Origin: https://evil.example`. |

#### How It Was Fixed
Added `isAllowedOrigin()` checking `Sec-Fetch-Site` and `Origin` against host, forwarded host, and configured `APP_URL`, rejecting cross-origin requests with HTTP `403`.

#### Step-by-Step Trace
| Step | What Happens | Outcome |
|---|---|---|
| 1 | `POST /api/auth/verify-session` with `Origin: https://evil.example` | Returns HTTP `403` `{"error":"Cross-origin request denied."}` |
| 2 | `POST /api/turnstile/verify` with `Origin: https://evil.example` | Returns HTTP `403` `{"error":"Cross-origin request denied."}` |
| 3 | Same-origin `POST /api/turnstile/verify` without server secret | Returns HTTP `503` generic message with zero env variable names disclosed |

#### Conclusion
**Fix Verified** - Confirmed live via `curl` and covered in `tests/security-audit.test.ts`.
