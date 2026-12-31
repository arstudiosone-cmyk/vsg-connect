export type PolicySlug = 'privacy-policy' | 'terms-and-conditions' | 'cookie-policy';

export interface PolicySection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  requiresLegalReview?: boolean;
  reviewNote?: string;
}

export interface LegalPolicyDocument {
  slug: PolicySlug;
  title: string;
  subtitle: string;
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  publishedBy: string;
  changeSummary?: string;
  sections: PolicySection[];
}

export interface LegalPolicyVersionSnapshot {
  snapshotId: string;
  slug: PolicySlug;
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  publishedBy: string;
  archivedAt: string;
  changeSummary?: string;
  title: string;
  subtitle: string;
  sections: PolicySection[];
}

export interface LegalPoliciesStore {
  policies: Record<PolicySlug, LegalPolicyDocument>;
  history: LegalPolicyVersionSnapshot[];
}

export const POLICY_SLUGS: readonly PolicySlug[] = [
  'privacy-policy',
  'terms-and-conditions',
  'cookie-policy',
] as const;

export const POLICY_ROUTE_PATHS: Record<PolicySlug, string> = {
  'privacy-policy': '/privacy-policy',
  'terms-and-conditions': '/terms-and-conditions',
  'cookie-policy': '/cookie-policy',
};

const MAX_HISTORY_SNAPSHOTS = 24;

export function resolvePolicySlugFromLocation(
  pathname: string,
  hash = '',
): PolicySlug | null {
  const cleanPath = (pathname || '').replace(/\/+$/, '').toLowerCase();
  const cleanHash = (hash || '').replace(/^#\/?/, '').toLowerCase();

  for (const slug of POLICY_SLUGS) {
    if (cleanPath === `/${slug}` || cleanHash === slug) {
      return slug;
    }
  }
  return null;
}

export const DEFAULT_LEGAL_POLICIES: Record<PolicySlug, LegalPolicyDocument> = {
  'privacy-policy': {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    subtitle:
      'How VSG Connect collects, stores, uses, and protects information across Shaviyani Goidhoo’s community and discovery portal.',
    version: '1.0',
    effectiveDate: '2026-12-28',
    lastUpdated: '2026-12-28',
    publishedBy: 'Visit Shaviyani Goidhoo Editorial Team',
    changeSummary: 'Initial verified publication reflecting active VSG Connect services.',
    sections: [
      {
        id: 'introduction',
        heading: '1. Introduction',
        paragraphs: [
          'This Privacy Policy explains how VSG Connect handles personal and community information when you browse the public portal, sign in with an account, submit media or reviews, apply to join the volunteer team, or manage a local business listing.',
          'We aim to collect only what is genuinely needed to operate the platform securely and transparently. Where a feature is planned for the future rather than active today, this policy clearly says so.',
        ],
      },
      {
        id: 'about-vsg-connect',
        heading: '2. About VSG Connect',
        paragraphs: [
          'VSG Connect is the digital community and discovery platform operated by Visit Shaviyani Goidhoo, a voluntary, community-driven initiative promoting Shaviyani Goidhoo, Maldives (distinct from Baa Atoll Goidhoo).',
          'Visit Shaviyani Goidhoo is not presented here as a legally registered corporation or statutory government body. All public team members currently contribute voluntarily.',
        ],
      },
      {
        id: 'information-we-collect',
        heading: '3. Information We Collect',
        paragraphs: [
          'Depending on how you use VSG Connect, we process information you submit directly, authentication identifiers created when you sign in, technical metadata required for security and reliability, and optional usage metrics only if you grant analytics consent.',
        ],
        bullets: [
          'Public browsing without an account does not require submitting personal details.',
          'Signed-in users share account details required to manage profiles, saved listings, submissions, and role-based access.',
          'Optional Google/Firebase Analytics is disabled by default and only activates after you choose to accept optional analytics.',
        ],
      },
      {
        id: 'information-provided-by-users',
        heading: '4. Information Provided by Users',
        paragraphs: [
          'When you interact with community forms, you may voluntarily submit information such as your name, contact number, email address, location notes, enquiry messages, gallery captions, star ratings, written reviews, or volunteer application responses.',
        ],
      },
      {
        id: 'account-and-auth-info',
        heading: '5. Account and Authentication Information',
        paragraphs: [
          'Authentication is powered by Firebase Authentication using Email/Password or Google Sign-In. When you sign in, Firebase processes your email address, unique user ID (UID), display name, optional profile photo URL, email verification status, and authentication provider metadata.',
          'Passwords are handled directly by Firebase Authentication and are never stored in plain text in our application database. Role-based permissions (resident, business owner, appointed staff, and superadmin) are enforced via Firestore security rules and server-side token verification.',
          'Role-protected portals (/admin, /staff, and /business) support and enforce authenticator-based two-factor authentication (TOTP) via Firebase Authentication once Identity Platform MFA is enabled on the project.',
        ],
      },
      {
        id: 'business-and-listing-info',
        heading: '6. Business and Listing Information',
        paragraphs: [
          'Local business owners who submit a listing through the Business Portal provide business names, categories, descriptions, phone/WhatsApp contact details, social or website links, operating hours, and uploaded logos or cover imagery.',
          'Listings remain pending until reviewed and approved. Approved business contact details are displayed publicly in the Marketplace so residents and visitors can contact businesses directly.',
        ],
      },
      {
        id: 'booking-and-transaction-info',
        heading: '7. Booking and Transaction Information',
        paragraphs: [
          'VSG Connect does not currently process online payments, credit card transactions, or automated checkout bookings. Any contact or booking enquiry made through the platform is passed directly to the relevant business or recorded as a community enquiry.',
          'If online booking or payment processing is introduced in the future, this Privacy Policy will be updated before those features go live.',
        ],
      },
      {
        id: 'uploaded-images-and-media',
        heading: '8. Uploaded Images and Media',
        paragraphs: [
          'Images submitted for business listings, sponsor/partner logos, team profiles, and the community gallery are validated and stored via Firebase Storage or bounded raster data URLs (for partner logos, rasterized to remove active SVG scripts). Please avoid uploading sensitive personal documents, private identification numbers, or photos of individuals without permission.',
        ],
      },
      {
        id: 'how-we-use-information',
        heading: '9. How We Use Information',
        paragraphs: [
          'Information is used strictly to operate and protect VSG Connect:',
        ],
        bullets: [
          'Authenticate accounts and enforce role-based permissions across public, business, staff, and superadmin portals.',
          'Publish approved local business directories, island news, community events, gallery photography, and reviews.',
          'Process moderation workflows, enquiries, and voluntary team applications.',
          'Deliver optional Web Push notifications only when explicitly enabled by the user on a supported device.',
          'Protect login and submission endpoints against automated abuse and rate-limit excessive traffic.',
          'Measure aggregate site reliability and usage only if you opt into optional analytics.',
        ],
      },
      {
        id: 'firebase-and-third-party-services',
        heading: '10. Firebase and Third-Party Services',
        paragraphs: [
          'VSG Connect relies on the following genuinely active external infrastructure services:',
        ],
        bullets: [
          'Google Firebase (Authentication, Cloud Firestore, Firebase Storage, and optional Firebase Cloud Messaging / Analytics).',
          'Cloudflare (Cloudflare Pages hosting where deployed, plus optional Cloudflare Turnstile bot protection when configured).',
          'Google Fonts and fonts.mv for English and Dhivehi (Faruma) typography.',
          'External websites or social media platforms linked from partner logos, business listings, or news items are governed by their own privacy policies.',
        ],
      },
      {
        id: 'cookies-and-local-storage',
        heading: '11. Cookies and Local Storage',
        paragraphs: [
          'VSG Connect uses browser storage (localStorage, sessionStorage, and IndexedDB used by Firebase Authentication) to keep you signed in, remember your privacy consent choice, prevent duplicate team application submissions, and stabilize lazy-loaded pages. See our dedicated Cookie Policy for the exact inventory of keys and controls.',
        ],
      },
      {
        id: 'website-analytics',
        heading: '12. Website Analytics',
        paragraphs: [
          'Firebase Analytics (Google Analytics measurement ID configured in the Firebase project) is integrated into the codebase but gated strictly behind explicit user consent. It does not initialize or collect optional tracking data unless you opt in via the Cookie Preferences controls.',
        ],
      },
      {
        id: 'data-sharing-and-disclosure',
        heading: '13. Data Sharing and Disclosure',
        paragraphs: [
          'We do not sell personal information to third-party advertisers or data brokers. Data is shared only with infrastructure providers needed to run VSG Connect (such as Google Firebase and Cloudflare), when you choose to publish public listings/reviews/gallery entries, or if required by applicable law or to protect platform security.',
        ],
      },
      {
        id: 'data-security',
        heading: '14. Data Security',
        paragraphs: [
          'Access to Firestore collections is controlled by role-based security rules, server-side ID-token verification for privileged actions, Helmet security headers, strict external URL sanitization, rate limiting on backend API endpoints, and rasterization checks on uploaded partner logos.',
          'No online service can guarantee absolute security. If you suspect unauthorized access to your account, sign out, reset your password immediately, and contact the administrators.',
        ],
      },
      {
        id: 'data-retention',
        heading: '15. Data Retention',
        paragraphs: [
          'Active account profiles, approved business listings, published news/events, gallery items, and reviews remain stored while needed to operate the portal. Drafts, push notification tokens, and audit records are retained as long as operationally necessary for moderation, security review, or until removed by an administrator or user request.',
        ],
      },
      {
        id: 'user-rights',
        heading: '16. User Rights and Data Requests',
        paragraphs: [
          'You may request access to, correction of, or removal of personal data associated with your account, enquiries, reviews, or submissions. You can also withdraw optional analytics or notification consent at any time using Cookie Settings or your Profile Notification Preferences.',
        ],
        requiresLegalReview: true,
        reviewNote:
          'Jurisdiction-specific statutory response timelines and formal regulatory request procedures should be reviewed before broad commercial expansion.',
      },
      {
        id: 'account-deletion',
        heading: '17. Account Deletion',
        paragraphs: [
          'You can request deletion of your VSG Connect account and associated personal profile data by contacting the platform administrators using the contact details listed below. Please note that deleting an account may remove access to owned business dashboards and saved preferences, while certain security audit records may be retained briefly where required to prevent abuse.',
        ],
      },
      {
        id: 'childrens-privacy',
        heading: '18. Children’s Privacy',
        paragraphs: [
          'VSG Connect is a general community and tourism discovery portal and is not intentionally directed at young children to collect personal information without parental or guardian involvement. If you believe personal data from a child has been submitted inappropriately, please contact us so we can review and remove it.',
        ],
      },
      {
        id: 'international-data-transfers',
        heading: '19. International Data Transfers',
        paragraphs: [
          'Because VSG Connect uses cloud services operated by Google Firebase and Cloudflare, information may be processed on servers located outside the Maldives, subject to the security and privacy commitments of those cloud infrastructure providers.',
        ],
      },
      {
        id: 'changes-to-privacy-policy',
        heading: '20. Changes to This Privacy Policy',
        paragraphs: [
          'We may update this Privacy Policy as platform features evolve. Every published revision updates the Last Updated date and version number below, and previously published versions remain archived in the Version History so changes stay transparent.',
        ],
      },
      {
        id: 'contact-information',
        heading: '21. Contact Information',
        paragraphs: [
          'For privacy questions, data requests, or account deletion enquiries, please reach out through the Contact details published on the About Us page of VSG Connect (or the configured official contact email displayed in the site footer).',
        ],
      },
    ],
  },
  'terms-and-conditions': {
    slug: 'terms-and-conditions',
    title: 'Terms and Conditions',
    subtitle:
      'Clear community rules and service disclosures governing public browsing, user accounts, submissions, and business listings on VSG Connect.',
    version: '1.0',
    effectiveDate: '2026-12-28',
    lastUpdated: '2026-12-28',
    publishedBy: 'Visit Shaviyani Goidhoo Editorial Team',
    changeSummary: 'Initial verified publication reflecting active VSG Connect functionality.',
    sections: [
      {
        id: 'introduction-acceptance',
        heading: '1. Introduction and Acceptance',
        paragraphs: [
          'By accessing or using VSG Connect, you agree to follow these Terms and Conditions and our Privacy Policy. If you do not agree with these terms, please discontinue use of the platform.',
        ],
      },
      {
        id: 'about-the-platform',
        heading: '2. About the Platform',
        paragraphs: [
          'VSG Connect is a community-operated island information, tourism discovery, and local business directory platform for Shaviyani Goidhoo, Maldives. It is maintained by Visit Shaviyani Goidhoo as a voluntary community initiative and does not represent an official statutory council portal.',
        ],
      },
      {
        id: 'eligibility',
        heading: '3. Eligibility',
        paragraphs: [
          'Anyone may browse publicly available content. To create an account, post reviews, submit community media, or manage a business listing, you must provide accurate information and have legal capacity (or guardian permission where applicable) to agree to these terms.',
        ],
      },
      {
        id: 'user-accounts',
        heading: '4. User Accounts',
        paragraphs: [
          'Accounts may be created via Email/Password or Google Sign-In. You are responsible for keeping your contact details accurate and ensuring that information you submit under your account is truthful.',
        ],
      },
      {
        id: 'account-security',
        heading: '5. Account Security',
        paragraphs: [
          'You are responsible for safeguarding your login credentials and device access. Notify platform administrators promptly if you suspect unauthorized account use. Administrators may temporarily restrict compromised accounts to protect the community.',
        ],
      },
      {
        id: 'business-accounts',
        heading: '6. Business Accounts',
        paragraphs: [
          'Business owners may apply to list local shops, guesthouses, cafés, agricultural suppliers, bike rentals, buggy services, or trades via the Business Portal. Applications undergo review before appearing publicly in the Marketplace.',
        ],
      },
      {
        id: 'marketplace-listings',
        heading: '7. Marketplace Listings',
        paragraphs: [
          'VSG Connect serves as a directory linking residents and visitors with local businesses. Unless explicitly stated otherwise on a specific listing, VSG Connect is not a party to any direct agreement between visitors and local businesses.',
        ],
      },
      {
        id: 'accommodation-service-bookings',
        heading: '8. Accommodation and Service Bookings',
        paragraphs: [
          'At this time, VSG Connect does not process automated reservation confirmations or live inventory bookings. Any booking request or enquiry is coordinated directly between the visitor and the respective guesthouse or service provider.',
        ],
      },
      {
        id: 'payments-and-refunds',
        heading: '9. Payments and Refunds',
        paragraphs: [
          'VSG Connect does not currently collect payments, process credit cards, hold escrow funds, or issue commercial refunds. All pricing, payment methods, deposits, and refund arrangements are handled directly between customers and the listed business.',
        ],
        requiresLegalReview: true,
        reviewNote:
          'Must be updated and legally reviewed before enabling any online payment gateway, commission fee, or paid booking feature.',
      },
      {
        id: 'cancellation-policies',
        heading: '10. Cancellation Policies',
        paragraphs: [
          'Because reservations and purchases take place directly with individual businesses, cancellation terms are set solely by the service provider you contact. Please confirm cancellation terms directly with the business before making any direct payment.',
        ],
      },
      {
        id: 'user-responsibilities',
        heading: '11. User Responsibilities',
        paragraphs: [
          'You agree to use VSG Connect respectfully, accurately represent your identity or business affiliation, respect local Maldivian community norms and privacy, and follow moderation feedback from platform editors.',
        ],
      },
      {
        id: 'prohibited-activities',
        heading: '12. Prohibited Activities',
        paragraphs: [
          'The following activities are prohibited on VSG Connect:',
        ],
        bullets: [
          'Submitting false, misleading, defamatory, hateful, obscene, or unlawful content.',
          'Uploading malware, executable scripts, crafted SVGs, or attempting to bypass authentication or security rules.',
          'Impersonating another person, business, civic institution, or platform administrator.',
          'Posting fake reviews, spam advertisements, or unauthorized scraping of user information.',
        ],
      },
      {
        id: 'user-submitted-content',
        heading: '13. User-Submitted Content',
        paragraphs: [
          'By submitting photos, descriptions, news tips, or reviews, you grant Visit Shaviyani Goidhoo a non-exclusive, royalty-free permission to display, resize, and moderate that content on VSG Connect and related community showcases while attributing credit where provided.',
        ],
      },
      {
        id: 'images-and-ip',
        heading: '14. Images and Intellectual Property',
        paragraphs: [
          'Platform branding, layouts, authentic Shaviyani Goidhoo photographs credited to Maldives Virtual Tour or named photographers, and submitted business logos remain the property of their respective owners. Do not copy or redistribute copyrighted material without permission.',
        ],
      },
      {
        id: 'business-listing-accuracy',
        heading: '15. Business Listing Accuracy',
        paragraphs: [
          'Business owners are responsible for keeping their phone numbers, WhatsApp links, opening hours, service descriptions, and location details up to date. Administrators may edit, hide, or suspend outdated or unverifiable listings.',
        ],
      },
      {
        id: 'reviews-and-feedback',
        heading: '16. Reviews and Feedback',
        paragraphs: [
          'Community reviews should reflect genuine personal experiences. Reviews are subject to moderation prior to publication. Fabricated, abusive, or commercially incentivized reviews may be declined or removed.',
        ],
      },
      {
        id: 'platform-availability',
        heading: '17. Platform Availability',
        paragraphs: [
          'VSG Connect is provided on an ongoing beta, best-effort basis. We may modify, pause, or update sections without prior notice for maintenance, security improvements, or database updates, and we do not guarantee uninterrupted uptime.',
        ],
      },
      {
        id: 'third-party-services',
        heading: '18. Third-Party Services',
        paragraphs: [
          'Links to external sponsor websites, social media pages, WhatsApp, email clients, Google Maps, or third-party cloud providers are outside our direct control. We are not responsible for the availability or terms of third-party services.',
        ],
      },
      {
        id: 'limitation-of-liability',
        heading: '19. Limitation of Liability',
        paragraphs: [
          'To the extent permitted by applicable law, Visit Shaviyani Goidhoo and its voluntary contributors are not liable for indirect losses, service interruptions, or disputes arising from independent agreements between users and third-party businesses listed on the directory.',
        ],
        requiresLegalReview: true,
        reviewNote:
          'Standard limitation-of-liability wording requires formal review by qualified legal counsel under applicable law.',
      },
      {
        id: 'suspension-and-termination',
        heading: '20. Suspension and Termination',
        paragraphs: [
          'Administrators reserve the right to suspend or remove user accounts, staff access, or business listings that violate these terms, pose a security risk, or submit inaccurate or harmful material.',
        ],
      },
      {
        id: 'changes-to-terms',
        heading: '21. Changes to These Terms',
        paragraphs: [
          'Updated Terms and Conditions will be published on this page with an updated version number and Last Updated date. Previously published versions are preserved in Version History. Continued use of the platform after publication indicates acceptance of updated terms.',
        ],
      },
      {
        id: 'governing-law',
        heading: '22. Governing Law',
        paragraphs: [
          'These terms are intended to be interpreted in accordance with the applicable laws of the Republic of Maldives.',
        ],
        requiresLegalReview: true,
        reviewNote:
          'Formal jurisdiction, dispute resolution venue, and governing entity registration details must be verified by legal counsel.',
      },
      {
        id: 'terms-contact-info',
        heading: '23. Contact Information',
        paragraphs: [
          'Questions about these Terms and Conditions may be sent via the official contact details listed on the About Us page or the footer contact link of VSG Connect.',
        ],
      },
    ],
  },
  'cookie-policy': {
    slug: 'cookie-policy',
    title: 'Cookie Policy',
    subtitle:
      'Transparent inventory of cookies, local storage, session storage, and consent controls actually used by VSG Connect.',
    version: '1.0',
    effectiveDate: '2026-12-28',
    lastUpdated: '2026-12-28',
    publishedBy: 'Visit Shaviyani Goidhoo Editorial Team',
    changeSummary: 'Initial publication documenting real active storage keys and analytics consent gating.',
    sections: [
      {
        id: 'what-cookies-are',
        heading: '1. What Cookies and Browser Storage Are',
        paragraphs: [
          'Cookies are small text files placed on your device by websites you visit. Modern web apps also use localStorage, sessionStorage, and IndexedDB inside your browser to keep sessions signed in securely, remember settings, and improve reliability.',
        ],
      },
      {
        id: 'essential-cookies-storage',
        heading: '2. Essential Storage (Always Active)',
        paragraphs: [
          'These items are strictly necessary for VSG Connect to function safely and reliably and cannot be turned off through the optional consent controls:',
        ],
        bullets: [
          'vsg_privacy_consent_v1 (localStorage): Stores your privacy consent choices, version, and timestamp so you are not asked repeatedly.',
          'vsg_chunk_reload_* (sessionStorage): Prevents infinite reload loops if a lazy-loaded application module needs to retry after a deployment update.',
        ],
      },
      {
        id: 'authentication-storage',
        heading: '3. Authentication-Related Storage',
        paragraphs: [
          'Firebase Authentication uses browser IndexedDB / localStorage tokens to maintain your signed-in session securely across refreshes. Without this storage, Email/Password sign-in, Google Sign-In, Business Portal access, and Superadmin access cannot function.',
          'When Cloudflare Turnstile is configured by an administrator, Cloudflare may use strictly necessary anti-bot verification storage during login or form submissions.',
        ],
      },
      {
        id: 'functional-storage',
        heading: '4. Functional Storage (Optional Convenience)',
        paragraphs: [
          'VSG Connect uses a minimal set of functional browser storage keys to improve usability:',
        ],
        bullets: [
          'vsg_pwa_install_dismissed_at (localStorage): Remembers when you dismissed the "Install App" prompt so it stays tucked away. Automatically cleared if you turn off Functional Preferences.',
          'vsg_team_application_cooldown_v1 (localStorage): Locally enforces a brief anti-spam submission cooldown after sending a Join Our Team application.',
        ],
      },
      {
        id: 'analytics-cookies',
        heading: '5. Analytics Cookies (Optional — Off by Default)',
        paragraphs: [
          'Firebase Analytics (using Google Analytics measurement ID) is present in the VSG Connect build, but it is strictly gated behind explicit user consent. If you do not opt in—or if you click "Reject Optional"—Firebase Analytics does not initialize and optional measurement cookies (such as _ga or _ga_*) are not activated.',
          'We do not run third-party advertising trackers, remarketing pixels, or behavioral ad profiling.',
        ],
      },
      {
        id: 'third-party-storage',
        heading: '6. Third-Party Services and Fonts',
        paragraphs: [
          'VSG Connect loads typography from Google Fonts (fonts.googleapis.com / fonts.gstatic.com) and fonts.mv (Faruma Dhivehi font). External links to sponsors, partners, or social media profiles open third-party sites that manage their own cookie policies.',
        ],
      },
      {
        id: 'cookie-management',
        heading: '7. Managing Your Preferences',
        paragraphs: [
          'You can accept optional categories, reject optional categories, or adjust your preferences at any time by clicking the "Cookie Settings" button in the site footer or the button on this page. Your updated choice takes effect immediately for this browser.',
        ],
      },
      {
        id: 'browser-controls',
        heading: '8. Browser-Level Controls',
        paragraphs: [
          'Most browsers also let you view, block, or clear cookies and site storage directly inside their Privacy or Site Settings menus. Note that blocking essential Firebase Authentication storage will sign you out of protected portals.',
        ],
      },
      {
        id: 'cookie-policy-updates',
        heading: '9. Policy Updates',
        paragraphs: [
          'If VSG Connect introduces new cookies, storage keys, or optional integrations, we will update this Cookie Policy, increment its version number, and preserve earlier versions in Version History.',
        ],
      },
    ],
  },
};

export const DEFAULT_LEGAL_POLICIES_STORE: LegalPoliciesStore = {
  policies: DEFAULT_LEGAL_POLICIES,
  history: [],
};

function sanitizePolicySection(raw: unknown, fallbackIndex: number): PolicySection | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const heading = String(obj.heading ?? '').trim().slice(0, 180);
  if (!heading) return null;
  const idRaw = String(obj.id ?? `section-${fallbackIndex + 1}`).trim().toLowerCase();
  const id = idRaw.replace(/[^a-z0-9-_]/g, '-').slice(0, 64) || `section-${fallbackIndex + 1}`;
  const paragraphs = Array.isArray(obj.paragraphs)
    ? obj.paragraphs
        .map((p) => String(p ?? '').trim())
        .filter(Boolean)
        .slice(0, 24)
    : [];
  const bullets = Array.isArray(obj.bullets)
    ? obj.bullets
        .map((b) => String(b ?? '').trim())
        .filter(Boolean)
        .slice(0, 30)
    : undefined;
  return {
    id,
    heading,
    paragraphs,
    ...(bullets && bullets.length > 0 ? { bullets } : {}),
    ...(obj.requiresLegalReview === true ? { requiresLegalReview: true } : {}),
    ...(typeof obj.reviewNote === 'string' && obj.reviewNote.trim()
      ? { reviewNote: obj.reviewNote.trim().slice(0, 400) }
      : {}),
  };
}

function sanitizePolicyDoc(
  slug: PolicySlug,
  raw: unknown,
  fallback: LegalPolicyDocument,
): LegalPolicyDocument {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const sections = Array.isArray(obj.sections)
    ? obj.sections
        .map((s, idx) => sanitizePolicySection(s, idx))
        .filter((s): s is PolicySection => s !== null)
    : fallback.sections;
  if (sections.length === 0) return fallback;
  return {
    slug,
    title: String(obj.title ?? fallback.title).trim().slice(0, 120) || fallback.title,
    subtitle: String(obj.subtitle ?? fallback.subtitle).trim().slice(0, 360) || fallback.subtitle,
    version: String(obj.version ?? fallback.version).trim().slice(0, 24) || fallback.version,
    effectiveDate:
      String(obj.effectiveDate ?? fallback.effectiveDate).trim().slice(0, 32) ||
      fallback.effectiveDate,
    lastUpdated:
      String(obj.lastUpdated ?? fallback.lastUpdated).trim().slice(0, 32) || fallback.lastUpdated,
    publishedBy:
      String(obj.publishedBy ?? fallback.publishedBy).trim().slice(0, 140) || fallback.publishedBy,
    ...(typeof obj.changeSummary === 'string' && obj.changeSummary.trim()
      ? { changeSummary: obj.changeSummary.trim().slice(0, 260) }
      : fallback.changeSummary
        ? { changeSummary: fallback.changeSummary }
        : {}),
    sections,
  };
}

export function mergeLegalPoliciesStore(raw: unknown): LegalPoliciesStore {
  if (!raw || typeof raw !== 'object') {
    return {
      policies: {
        'privacy-policy': { ...DEFAULT_LEGAL_POLICIES['privacy-policy'] },
        'terms-and-conditions': { ...DEFAULT_LEGAL_POLICIES['terms-and-conditions'] },
        'cookie-policy': { ...DEFAULT_LEGAL_POLICIES['cookie-policy'] },
      },
      history: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawPolicies = (obj.policies && typeof obj.policies === 'object'
    ? obj.policies
    : {}) as Record<string, unknown>;
  const historyRaw = Array.isArray(obj.history) ? obj.history : [];
  const history: LegalPolicyVersionSnapshot[] = historyRaw
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const e = entry as Record<string, unknown>;
      const slug = e.slug as PolicySlug;
      if (!POLICY_SLUGS.includes(slug)) return null;
      const cleanDoc = sanitizePolicyDoc(slug, e, DEFAULT_LEGAL_POLICIES[slug]);
      return {
        snapshotId: String(e.snapshotId ?? `${slug}-${cleanDoc.version}-${idx}`).slice(0, 80),
        slug,
        version: cleanDoc.version,
        effectiveDate: cleanDoc.effectiveDate,
        lastUpdated: cleanDoc.lastUpdated,
        publishedBy: cleanDoc.publishedBy,
        archivedAt: String(e.archivedAt ?? cleanDoc.lastUpdated).slice(0, 40),
        ...(cleanDoc.changeSummary ? { changeSummary: cleanDoc.changeSummary } : {}),
        title: cleanDoc.title,
        subtitle: cleanDoc.subtitle,
        sections: cleanDoc.sections,
      } satisfies LegalPolicyVersionSnapshot;
    })
    .filter((item): item is LegalPolicyVersionSnapshot => item !== null)
    .slice(0, MAX_HISTORY_SNAPSHOTS);

  return {
    policies: {
      'privacy-policy': sanitizePolicyDoc(
        'privacy-policy',
        rawPolicies['privacy-policy'],
        DEFAULT_LEGAL_POLICIES['privacy-policy'],
      ),
      'terms-and-conditions': sanitizePolicyDoc(
        'terms-and-conditions',
        rawPolicies['terms-and-conditions'],
        DEFAULT_LEGAL_POLICIES['terms-and-conditions'],
      ),
      'cookie-policy': sanitizePolicyDoc(
        'cookie-policy',
        rawPolicies['cookie-policy'],
        DEFAULT_LEGAL_POLICIES['cookie-policy'],
      ),
    },
    history,
  };
}

export function incrementPolicyVersion(currentVersion: string): string {
  const parts = currentVersion.trim().split('.');
  const major = Number.parseInt(parts[0] ?? '1', 10);
  const minor = Number.parseInt(parts[1] ?? '0', 10);
  if (!Number.isFinite(major)) return '1.1';
  if (!Number.isFinite(minor)) return `${major}.1`;
  return `${major}.${minor + 1}`;
}

export function publishUpdatedPolicy(
  store: LegalPoliciesStore,
  slug: PolicySlug,
  draft: {
    title: string;
    subtitle: string;
    effectiveDate: string;
    changeSummary?: string;
    sections: PolicySection[];
  },
  publishedBy: string,
  nowDateIso: string = new Date().toISOString().slice(0, 10),
): LegalPoliciesStore {
  const current = store.policies[slug];
  const snapshot: LegalPolicyVersionSnapshot = {
    snapshotId: `${slug}-v${current.version}-${Date.now()}`,
    slug,
    version: current.version,
    effectiveDate: current.effectiveDate,
    lastUpdated: current.lastUpdated,
    publishedBy: current.publishedBy,
    archivedAt: new Date().toISOString(),
    ...(current.changeSummary ? { changeSummary: current.changeSummary } : {}),
    title: current.title,
    subtitle: current.subtitle,
    sections: current.sections,
  };

  const nextVersion = incrementPolicyVersion(current.version);
  const nextDoc = sanitizePolicyDoc(
    slug,
    {
      ...draft,
      slug,
      version: nextVersion,
      lastUpdated: nowDateIso,
      publishedBy: publishedBy.trim() || 'Superadmin',
    },
    current,
  );

  return {
    policies: {
      ...store.policies,
      [slug]: nextDoc,
    },
    history: [snapshot, ...store.history].slice(0, MAX_HISTORY_SNAPSHOTS),
  };
}
