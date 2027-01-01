import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PARTNER_CAROUSEL_SIZE_PRESETS,
  PARTNER_RELATIONSHIP_PRESETS,
  buildInfiniteMarqueeSequence,
  canAccessBusinessDashboard,
  classifyBackendAuthResponse,
  computeParallaxCapability,
  computeVerifiedRatingSummary,
  detectCarouselSizePreset,
  filterAndSortActivePartners,
  filterBusinesses,
  formatFirebaseAuthErrorMessage,
  formatTelephoneHref,
  formatWhatsAppUrl,
  getDirectionForLanguage,
  isPrimaryOwnerEmail,
  isSuperadminUser,
  isValidFirestoreDocId,
  mergeUniqueBusinesses,
  normalizePartnerCarouselSizing,
  pickLocalizedText,
  readJwtAudienceClaim,
  reorderPartnerList,
  resolveBusinessDashboardAccess,
  resolveBusinessPortalMode,
  resolvePortalFromLocation,
  resolvePostLoginPortal,
  sanitizeExternalUrl,
  sanitizeMailtoHref,
  sanitizePartnerLogoUrl,
  sanitizePartnerRelationshipLabel,
  searchPlatformContent,
  validateBusinessSubmission,
  validatePartnerSubmission,
} from '../src/utils/vsgLogic';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUTHENTIC_IMAGES,
  DEFAULT_GOIDHOO_PHOTO_CREDIT,
  DEFAULT_SITE_CONFIG,
  VERIFIED_GOIDHOO_PLACES,
  resolveAuthenticGoidhooImage,
} from '../src/data/goidhooAuthentic';
import {
  assertRoleTransitionAllowed,
  createAdminSessionToken,
  isVerifiedPrimaryOwnerClaims,
  verifyAdminSessionToken,
} from '../src/utils/authSecurity';
import type {
  BusinessListing,
  CommunityEvent,
  IslandPlace,
  NewsArticle,
  ReviewSubmission,
  SitePartner,
} from '../src/types/vsg';

const sampleBusiness: BusinessListing = {
  id: 'biz-1',
  ownerUid: 'owner-1',
  nameEn: 'Goidhoo Fresh Produce',
  nameDv: 'ގޮއިދޫ ތާޒާ ދަނޑުވެރިކަން',
  categorySlug: 'local-products',
  taglineEn: 'GAP certified island vegetables',
  descriptionEn: 'Fresh papaya, chili, and leafy greens grown on Shaviyani Goidhoo.',
  latitude: 6.4302,
  longitude: 72.9238,
  productsServices: ['Papaya', 'Chili'],
  status: 'approved',
  isFeatured: true,
};

const pendingBusiness: BusinessListing = {
  ...sampleBusiness,
  id: 'biz-2',
  nameEn: 'Pending Guesthouse',
  categorySlug: 'guesthouses',
  status: 'pending',
  isFeatured: false,
};

test('isSuperadminUser requires server verification or an active Superadmin profile plus grant', () => {
  assert.equal(isSuperadminUser({ serverVerifiedSuperadmin: true }), true);
  assert.equal(
    isSuperadminUser({
      hasAdminGrant: true,
      profile: {
        id: 'u1',
        uid: 'u1',
        displayName: 'Admin',
        email: 'admin@example.com',
        preferredLanguage: 'en',
        role: 'superadmin',
        status: 'active',
      },
    }),
    true,
  );
  assert.equal(
    isSuperadminUser({
      hasAdminGrant: true,
      profile: {
        id: 'u2',
        uid: 'u2',
        displayName: 'Suspended Admin',
        email: 'admin@example.com',
        preferredLanguage: 'en',
        role: 'superadmin',
        status: 'suspended',
      },
    }),
    false,
  );
  assert.equal(
    isSuperadminUser({
      hasAdminGrant: true,
      profile: {
        id: 'u3',
        uid: 'u3',
        displayName: 'Resident',
        email: 'resident@example.com',
        preferredLanguage: 'en',
        role: 'resident',
        status: 'active',
      },
    }),
    false,
  );
  assert.equal(
    isSuperadminUser({
      hasAdminGrant: false,
      profile: {
        id: 'u4',
        uid: 'u4',
        displayName: 'Admin without grant',
        email: 'admin@example.com',
        preferredLanguage: 'en',
        role: 'superadmin',
        status: 'active',
      },
    }),
    false,
  );
});

test('classifyBackendAuthResponse distinguishes absent static-host APIs from explicit JSON denials', () => {
  assert.equal(
    classifyBackendAuthResponse({ status: 200, contentType: 'application/json; charset=utf-8' }),
    'json_ok',
  );
  assert.equal(
    classifyBackendAuthResponse({ status: 200, contentType: 'text/html; charset=utf-8' }),
    'api_absent',
  );
  assert.equal(
    classifyBackendAuthResponse({ status: 405, contentType: 'text/plain' }),
    'api_absent',
  );
  assert.equal(
    classifyBackendAuthResponse({ status: 404, contentType: 'text/html' }),
    'api_absent',
  );
  assert.equal(
    classifyBackendAuthResponse({ status: 404, contentType: 'application/json' }),
    'json_denied',
  );
  assert.equal(
    classifyBackendAuthResponse({ status: 401, contentType: 'application/json' }),
    'json_denied',
  );
  assert.equal(
    classifyBackendAuthResponse({ status: 403, contentType: 'application/json' }),
    'json_denied',
  );
});

test('server authSecurity verifies both primary owner emails, signed session tokens, and immutable owner protection', () => {
  assert.equal(
    isVerifiedPrimaryOwnerClaims({ email: 'ARStudiosOne@gmail.com', email_verified: true }),
    true,
  );
  assert.equal(
    isVerifiedPrimaryOwnerClaims({ email: 'VisitShaviyaniGoidhooMV@gmail.com', email_verified: true }),
    true,
  );
  assert.equal(isPrimaryOwnerEmail('visitshaviyanigoidhoomv@gmail.com'), true);
  assert.equal(isPrimaryOwnerEmail('  VISITSHAVIYANIGOIDHOOMV@GMAIL.COM  '), true);
  assert.equal(isPrimaryOwnerEmail('visitshavyanigoidhoomv@gmail.com'), false);
  assert.equal(isPrimaryOwnerEmail('arstudiosone@gmail.com'), true);
  assert.equal(isPrimaryOwnerEmail('  ARSTUDIOSONE@GMAIL.COM  '), true);
  assert.equal(isPrimaryOwnerEmail('randomuser@gmail.com'), false);

  assert.equal(
    isVerifiedPrimaryOwnerClaims({ email: 'arstudiosone@gmail.com', email_verified: false }),
    false,
  );
  assert.equal(
    isVerifiedPrimaryOwnerClaims({ email: 'visitshaviyanigoidhoomv@gmail.com', email_verified: false }),
    false,
  );
  assert.equal(
    isVerifiedPrimaryOwnerClaims({ email: 'visitshavyanigoidhoomv@gmail.com', email_verified: true }),
    false,
  );
  assert.equal(
    isVerifiedPrimaryOwnerClaims({ email: 'other@gmail.com', email_verified: true }),
    false,
  );

  const secret = Buffer.from('test-secret-key-at-least-32-bytes-long');
  const token = createAdminSessionToken(
    { uid: 'owner-uid', email: 'visitshaviyanigoidhoomv@gmail.com', role: 'superadmin', exp: Date.now() + 60000 },
    secret,
  );
  const verified = verifyAdminSessionToken(token, secret);
  assert.equal(verified?.uid, 'owner-uid');
  assert.equal(verified?.role, 'superadmin');
  assert.equal(verifyAdminSessionToken(token + 'tamper', secret), null);
  assert.equal(verifyAdminSessionToken(token, secret, Date.now() + 120000), null);

  assert.equal(
    assertRoleTransitionAllowed({
      actorIsVerifiedAdmin: true,
      targetEmail: 'arstudiosone@gmail.com',
      nextRole: 'resident',
      nextStatus: 'active',
    }).allowed,
    false,
  );
  assert.equal(
    assertRoleTransitionAllowed({
      actorIsVerifiedAdmin: true,
      targetEmail: 'visitshaviyanigoidhoomv@gmail.com',
      nextRole: 'moderator',
      nextStatus: 'suspended',
    }).allowed,
    false,
  );
  assert.equal(
    assertRoleTransitionAllowed({
      actorIsVerifiedAdmin: false,
      targetEmail: 'member@example.com',
      nextRole: 'superadmin',
      nextStatus: 'active',
    }).allowed,
    false,
  );
  assert.equal(
    assertRoleTransitionAllowed({
      actorIsVerifiedAdmin: true,
      targetEmail: 'member@example.com',
      nextRole: 'moderator',
      nextStatus: 'active',
    }).allowed,
    true,
  );
});

test('resolvePostLoginPortal redirects Superadmin straight to /admin and active staff to /staff unless opted out', () => {
  assert.deepEqual(
    resolvePostLoginPortal({ currentPortal: 'public', isSuperadmin: true, isPreviewAsUser: false }),
    { nextPortal: 'superadmin', shouldRedirectToAdmin: true, shouldRedirectToStaff: false },
  );
  assert.deepEqual(
    resolvePostLoginPortal({ currentPortal: 'business', isSuperadmin: true, isPreviewAsUser: false }),
    { nextPortal: 'superadmin', shouldRedirectToAdmin: true, shouldRedirectToStaff: false },
  );
  assert.deepEqual(
    resolvePostLoginPortal({ currentPortal: 'superadmin', isSuperadmin: true, isPreviewAsUser: false }),
    { nextPortal: 'superadmin', shouldRedirectToAdmin: false, shouldRedirectToStaff: false },
  );
  assert.deepEqual(
    resolvePostLoginPortal({ currentPortal: 'public', isSuperadmin: true, isPreviewAsUser: true }),
    { nextPortal: 'public', shouldRedirectToAdmin: false, shouldRedirectToStaff: false },
  );
  assert.deepEqual(
    resolvePostLoginPortal({
      currentPortal: 'public',
      isSuperadmin: false,
      isPreviewAsUser: false,
      isActiveStaff: true,
      staffUsingPublicView: false,
    }),
    { nextPortal: 'staff', shouldRedirectToAdmin: false, shouldRedirectToStaff: true },
  );
  assert.deepEqual(
    resolvePostLoginPortal({
      currentPortal: 'public',
      isSuperadmin: false,
      isPreviewAsUser: false,
      isActiveStaff: true,
      staffUsingPublicView: true,
    }),
    { nextPortal: 'public', shouldRedirectToAdmin: false, shouldRedirectToStaff: false },
  );
  assert.deepEqual(
    resolvePostLoginPortal({ currentPortal: 'public', isSuperadmin: false, isPreviewAsUser: false }),
    { nextPortal: 'public', shouldRedirectToAdmin: false, shouldRedirectToStaff: false },
  );
});

test('canAccessBusinessDashboard requires approved status', () => {
  assert.equal(canAccessBusinessDashboard(sampleBusiness), true);
  assert.equal(canAccessBusinessDashboard(pendingBusiness), false);
  assert.equal(canAccessBusinessDashboard(null), false);
});

test('getDirectionForLanguage and pickLocalizedText handle English and Dhivehi RTL', () => {
  assert.equal(getDirectionForLanguage('en'), 'ltr');
  assert.equal(getDirectionForLanguage('dv'), 'rtl');
  assert.equal(pickLocalizedText('dv', 'Harbour', 'ބަނދަރު'), 'ބަނދަރު');
  assert.equal(pickLocalizedText('dv', 'Harbour', ''), 'Harbour');
});

test('sanitizeExternalUrl and sanitizeMailtoHref block injection payloads', () => {
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeExternalUrl('https://goidhoo.example.mv'), 'https://goidhoo.example.mv/');
  assert.equal(sanitizeExternalUrl('/src/assets/images/photo.jpg'), '/src/assets/images/photo.jpg');

  assert.equal(sanitizeMailtoHref('team@goidhoo.mv'), 'mailto:team@goidhoo.mv');
  assert.equal(sanitizeMailtoHref('bad\r\nBcc:evil@x.com'), null);
  assert.equal(sanitizeMailtoHref('javascript:alert(1)'), null);
  assert.equal(sanitizeMailtoHref('not-an-email'), null);
});

test('formatWhatsAppUrl and formatTelephoneHref normalize Maldivian numbers safely', () => {
  assert.equal(
    formatWhatsAppUrl('+960 777-1234', 'Hello'),
    'https://wa.me/9607771234?text=Hello',
  );
  assert.equal(formatWhatsAppUrl('123'), null);
  assert.equal(formatTelephoneHref('+960 654 0012'), 'tel:+9606540012');
});

test('filterBusinesses excludes unapproved listings by default and matches search query', () => {
  const list = [sampleBusiness, pendingBusiness];
  assert.equal(filterBusinesses(list, { onlyApproved: true }).length, 1);
  assert.equal(filterBusinesses(list, { query: 'papaya', onlyApproved: true }).length, 1);
  assert.equal(filterBusinesses(list, { categorySlug: 'guesthouses', onlyApproved: true }).length, 0);
});

test('searchPlatformContent searches across approved businesses, places, news, and events', () => {
  const places: IslandPlace[] = [
    {
      id: 'harbour',
      nameEn: 'Sh. Goidhoo Harbour',
      category: 'harbour',
      summaryEn: 'Primary ferry jetty',
      latitude: 6.4274,
      longitude: 72.9205,
      isFeatured: true,
      sortOrder: 1,
    },
  ];
  const news: NewsArticle[] = [
    {
      id: 'n1',
      titleEn: 'Ferry Schedule Update',
      bodyEn: 'Updated northern atoll ferry departure times.',
      kind: 'announcement',
      priority: 'important',
      isPublished: true,
      authorUid: 'admin-1',
    },
  ];
  const events: CommunityEvent[] = [
    {
      id: 'e1',
      titleEn: 'Harbour Clean-up',
      locationEn: 'Sh. Goidhoo Harbour',
      eventDate: '2026-12-20',
      isPublished: true,
      authorUid: 'admin-1',
    },
  ];
  const res = searchPlatformContent('harbour', {
    businesses: [sampleBusiness],
    places,
    news,
    events,
  });
  assert.equal(res.places.length, 1);
  assert.equal(res.events.length, 1);
  assert.equal(res.news.length, 0);
});

test('computeVerifiedRatingSummary calculates average only from approved reviews', () => {
  const reviews: ReviewSubmission[] = [
    {
      id: 'r1',
      targetType: 'place',
      targetId: 'harbour',
      targetName: 'Harbour',
      authorUid: 'u1',
      authorName: 'Amina',
      rating: 5,
      comment: 'Very clean jetty.',
      status: 'approved',
    },
    {
      id: 'r2',
      targetType: 'place',
      targetId: 'harbour',
      targetName: 'Harbour',
      authorUid: 'u2',
      authorName: 'Hassan',
      rating: 4,
      comment: 'Easy ferry boarding.',
      status: 'approved',
    },
    {
      id: 'r3',
      targetType: 'place',
      targetId: 'harbour',
      targetName: 'Harbour',
      authorUid: 'u3',
      authorName: 'Fake',
      rating: 1,
      comment: 'Pending review should not count.',
      status: 'pending',
    },
  ];
  const summary = computeVerifiedRatingSummary(reviews, 'harbour');
  assert.equal(summary.count, 2);
  assert.equal(summary.average, 4.5);
  assert.deepEqual(computeVerifiedRatingSummary(reviews, 'unknown'), { count: 0, average: null });
});

test('validateBusinessSubmission and isValidFirestoreDocId enforce schema bounds', () => {
  const bad = validateBusinessSubmission({
    nameEn: 'A',
    categorySlug: '',
    descriptionEn: 'Short',
    latitude: 120,
    longitude: 72.9,
    coverImageUrl: 'javascript:bad()',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 4);

  const good = validateBusinessSubmission({
    nameEn: 'Stay Sh. Goidhoo',
    categorySlug: 'guesthouses',
    descriptionEn: 'Registered local guesthouse welcoming travelers to Shaviyani Goidhoo.',
    email: 'stay@goidhoo.mv',
    latitude: 6.42917,
    longitude: 72.92306,
    coverImageUrl: '/src/assets/images/sh_goidhoo_harbour.jpg',
    galleryUrls: ['https://example.mv/room1.jpg'],
    productsServices: ['Deluxe Room'],
  });
  assert.equal(good.valid, true);

  const badExtras = validateBusinessSubmission({
    nameEn: '   Stay Sh. Goidhoo   ',
    categorySlug: 'guesthouses',
    descriptionEn: 'Registered local guesthouse welcoming travelers to Shaviyani Goidhoo.',
    email: 'not-an-email',
    latitude: Number.NaN,
    longitude: 72.92306,
    coverImageUrl: `https://example.mv/${'a'.repeat(500)}`,
    galleryUrls: ['javascript:alert(1)'],
    productsServices: Array.from({ length: 21 }, (_, i) => `Item ${i + 1}`),
  });
  assert.equal(badExtras.valid, false);
  assert.ok(badExtras.errors.some((e) => e.toLowerCase().includes('email')));
  assert.ok(badExtras.errors.some((e) => e.toLowerCase().includes('latitude')));
  assert.ok(badExtras.errors.some((e) => e.toLowerCase().includes('cover image url')));
  assert.ok(badExtras.errors.some((e) => e.toLowerCase().includes('gallery image url')));
  assert.ok(badExtras.errors.some((e) => e.toLowerCase().includes('20 products')));

  assert.equal(isValidFirestoreDocId('biz_01-goidhoo'), true);
  assert.equal(isValidFirestoreDocId('bad/id'), false);
});

test('resolveBusinessDashboardAccess grants full inspection access to Superadmins without registration', () => {
  assert.deepEqual(
    resolveBusinessDashboardAccess({
      isSuperadmin: true,
      isPreviewMode: false,
      activeBusiness: null,
      visibleBusinessesCount: 0,
    }),
    {
      isInspectionMode: true,
      canInspectAllTabs: true,
      shouldShowEmptyInspection: true,
      shouldDefaultToRegistration: false,
    },
  );
  assert.deepEqual(
    resolveBusinessDashboardAccess({
      isSuperadmin: false,
      isPreviewMode: true,
      activeBusiness: pendingBusiness,
      visibleBusinessesCount: 1,
    }),
    {
      isInspectionMode: true,
      canInspectAllTabs: true,
      shouldShowEmptyInspection: false,
      shouldDefaultToRegistration: false,
    },
  );
  assert.deepEqual(
    resolveBusinessDashboardAccess({
      isSuperadmin: false,
      isPreviewMode: false,
      activeBusiness: null,
      visibleBusinessesCount: 0,
    }),
    {
      isInspectionMode: false,
      canInspectAllTabs: false,
      shouldShowEmptyInspection: false,
      shouldDefaultToRegistration: true,
    },
  );
  assert.deepEqual(
    resolveBusinessDashboardAccess({
      isSuperadmin: false,
      isPreviewMode: false,
      activeBusiness: pendingBusiness,
      visibleBusinessesCount: 1,
    }),
    {
      isInspectionMode: false,
      canInspectAllTabs: false,
      shouldShowEmptyInspection: false,
      shouldDefaultToRegistration: false,
    },
  );
  assert.deepEqual(
    resolveBusinessDashboardAccess({
      isSuperadmin: false,
      isPreviewMode: false,
      activeBusiness: sampleBusiness,
      visibleBusinessesCount: 1,
    }),
    {
      isInspectionMode: false,
      canInspectAllTabs: true,
      shouldShowEmptyInspection: false,
      shouldDefaultToRegistration: false,
    },
  );
});

test('resolveBusinessPortalMode enables full Superadmin management while keeping staff preview read-only and owners isolated', () => {
  assert.deepEqual(
    resolveBusinessPortalMode({
      isSuperadmin: true,
      isPreviewMode: false,
      activeBusiness: null,
      currentUserUid: 'admin-1',
    }),
    {
      isAdminManagementMode: true,
      isReadOnlyPreview: false,
      isInspectionMode: true,
      canManageActiveBusiness: false,
      canViewEnquiries: true,
      canModerateListing: false,
      canRegisterBusiness: false,
    },
  );
  assert.deepEqual(
    resolveBusinessPortalMode({
      isSuperadmin: true,
      isPreviewMode: true,
      activeBusiness: pendingBusiness,
      currentUserUid: 'admin-1',
    }),
    {
      isAdminManagementMode: true,
      isReadOnlyPreview: false,
      isInspectionMode: true,
      canManageActiveBusiness: true,
      canViewEnquiries: true,
      canModerateListing: true,
      canRegisterBusiness: false,
    },
  );
  assert.deepEqual(
    resolveBusinessPortalMode({
      isSuperadmin: false,
      isPreviewMode: true,
      activeBusiness: sampleBusiness,
      currentUserUid: 'staff-1',
    }),
    {
      isAdminManagementMode: false,
      isReadOnlyPreview: true,
      isInspectionMode: true,
      canManageActiveBusiness: false,
      canViewEnquiries: false,
      canModerateListing: false,
      canRegisterBusiness: false,
    },
  );
  assert.deepEqual(
    resolveBusinessPortalMode({
      isSuperadmin: false,
      isPreviewMode: false,
      activeBusiness: sampleBusiness,
      currentUserUid: sampleBusiness.ownerUid,
    }),
    {
      isAdminManagementMode: false,
      isReadOnlyPreview: false,
      isInspectionMode: false,
      canManageActiveBusiness: true,
      canViewEnquiries: true,
      canModerateListing: false,
      canRegisterBusiness: true,
    },
  );
  assert.deepEqual(
    resolveBusinessPortalMode({
      isSuperadmin: false,
      isPreviewMode: false,
      activeBusiness: sampleBusiness,
      currentUserUid: 'different-user',
    }),
    {
      isAdminManagementMode: false,
      isReadOnlyPreview: false,
      isInspectionMode: false,
      canManageActiveBusiness: false,
      canViewEnquiries: false,
      canModerateListing: false,
      canRegisterBusiness: true,
    },
  );
});

test('mergeUniqueBusinesses combines all admin listings with owner listings without duplicates', () => {
  const merged = mergeUniqueBusinesses([pendingBusiness, sampleBusiness], [sampleBusiness]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, pendingBusiness.id);
  assert.equal(merged[1].id, sampleBusiness.id);
});

test('resolvePortalFromLocation routes /superadmin, /business, and public paths cleanly', () => {
  assert.equal(resolvePortalFromLocation('/superadmin', '', ''), 'superadmin');
  assert.equal(resolvePortalFromLocation('/admin/', '', ''), 'superadmin');
  assert.equal(resolvePortalFromLocation('/', '#superadmin', ''), 'superadmin');
  assert.equal(resolvePortalFromLocation('/', '', '?portal=superadmin'), 'superadmin');
  assert.equal(resolvePortalFromLocation('/business', '', ''), 'business');
  assert.equal(resolvePortalFromLocation('/', '', ''), 'public');
});

test('sanitizePartnerLogoUrl permits safe raster base64 and https logos while blocking all SVG data URIs and XSS', () => {
  assert.equal(sanitizePartnerLogoUrl('https://goidhoo.example.mv/logo.png'), 'https://goidhoo.example.mv/logo.png');
  assert.equal(sanitizePartnerLogoUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizePartnerLogoUrl('data:text/html;base64,PHNjcmlwdD4='), null);
  assert.equal(sanitizePartnerLogoUrl('javascript:alert(1)'), null);
  const plainSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8').toString('base64');
  assert.equal(sanitizePartnerLogoUrl(`data:image/svg+xml;base64,${plainSvg}`), null);
  const evilSvg = Buffer.from('<svg><script>alert(1)</script></svg>', 'utf8').toString('base64');
  assert.equal(sanitizePartnerLogoUrl(`data:image/svg+xml;base64,${evilSvg}`), null);
});

test('filterAndSortActivePartners, buildInfiniteMarqueeSequence, and reorderPartnerList maintain order and seamless looping', () => {
  const partners: SitePartner[] = [
    {
      id: 'p2',
      name: 'B Partner',
      logo_url: 'https://example.com/b.png',
      category: 'partners',
      display_order: 2,
      is_active: true,
    },
    {
      id: 'p1',
      name: 'A Sponsor',
      logo_url: 'https://example.com/a.png',
      category: 'sponsors',
      display_order: 0,
      is_active: true,
    },
    {
      id: 'p3',
      name: 'Hidden Sponsor',
      logo_url: 'https://example.com/c.png',
      category: 'sponsors',
      display_order: 1,
      is_active: false,
    },
  ];

  const allActive = filterAndSortActivePartners(partners, 'all');
  assert.deepEqual(allActive.map((p) => p.id), ['p1', 'p2']);

  const sponsorsOnly = filterAndSortActivePartners(partners, 'sponsors');
  assert.deepEqual(sponsorsOnly.map((p) => p.id), ['p1']);

  const track = buildInfiniteMarqueeSequence(allActive, 8);
  assert.ok(track.length >= 8);
  assert.equal(track[0].id, 'p1');
  assert.equal(track[1].id, 'p2');

  const reordered = reorderPartnerList(partners, 0, 2);
  assert.deepEqual(reordered.map((p) => p.id), ['p1', 'p3', 'p2']);
  assert.deepEqual(reordered.map((p) => p.display_order), [0, 1, 2]);
});

test('validatePartnerSubmission enforces organization name, safe logo, and optional http/https URL', () => {
  const invalid = validatePartnerSubmission({
    name: '',
    logo_url: 'javascript:alert(1)',
    website_url: 'ftp://bad.example',
    category: 'sponsors',
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 3);

  const valid = validatePartnerSubmission({
    name: 'Shaviyani Cooperative',
    logo_url: 'https://example.com/coop.svg',
    website_url: 'https://example.com',
    category: 'partners',
  });
  assert.equal(valid.valid, true);
});

test('resolveAuthenticGoidhooImage maps legacy assets to real Sh. Goidhoo images with credits', () => {
  const legacyHero = resolveAuthenticGoidhooImage('/src/assets/images/hero_goidhoo_aerial_1796996378766.jpg');
  assert.equal(legacyHero.url, AUTHENTIC_IMAGES.heroAerial);
  assert.equal(legacyHero.credit, DEFAULT_GOIDHOO_PHOTO_CREDIT);

  const customPhoto = resolveAuthenticGoidhooImage('https://example.com/custom.jpg', 'Local Resident');
  assert.equal(customPhoto.url, 'https://example.com/custom.jpg');
  assert.equal(customPhoto.credit, 'Local Resident');
});

test('all authentic Sh. Goidhoo images exist on disk and are distinct across places and About sections', () => {
  const imageValues = Object.values(AUTHENTIC_IMAGES);
  assert.equal(new Set(imageValues).size, imageValues.length, 'AUTHENTIC_IMAGES must not contain duplicate paths');
  assert.ok(imageValues.length >= 17, 'Expected at least 17 distinct authentic Sh. Goidhoo images');

  for (const relUrl of imageValues) {
    const absPath = path.join(process.cwd(), relUrl.replace(/^\//, ''));
    assert.equal(fs.existsSync(absPath), true, `Missing image file: ${relUrl}`);
    const resolved = resolveAuthenticGoidhooImage(relUrl);
    assert.equal(resolved.credit, DEFAULT_GOIDHOO_PHOTO_CREDIT);
  }

  const placeUrls = VERIFIED_GOIDHOO_PLACES.map((p) => p.imageUrl);
  assert.equal(new Set(placeUrls).size, placeUrls.length, 'All verified places must use distinct photos');

  const aboutUrls = [
    DEFAULT_SITE_CONFIG.about.aboutHeroImageUrl,
    DEFAULT_SITE_CONFIG.about.storyImageUrl,
    ...(DEFAULT_SITE_CONFIG.about.timelineMilestones ?? []).map((m) => m.imageUrl),
  ];
  assert.equal(new Set(aboutUrls).size, aboutUrls.length, 'About hero, story, and timeline milestones must use distinct photos');
});

test('formatFirebaseAuthErrorMessage maps Firebase auth error codes to actionable user guidance', () => {
  assert.match(
    formatFirebaseAuthErrorMessage({ code: 'auth/unauthorized-domain' }, 'ais-dev-example.run.app'),
    /ais-dev-example\.run\.app/,
  );
  assert.match(
    formatFirebaseAuthErrorMessage({ code: 'auth/operation-not-allowed' }),
    /Continue with Google/i,
  );
  assert.match(
    formatFirebaseAuthErrorMessage({ code: 'auth/popup-blocked' }),
    /allow popups/i,
  );
  assert.match(
    formatFirebaseAuthErrorMessage({ code: 'auth/popup-closed-by-user' }),
    /closed before completing/i,
  );
  assert.match(
    formatFirebaseAuthErrorMessage({ code: 'auth/network-request-failed' }),
    /Network error/i,
  );
});

test('normalizePartnerCarouselSizing clamps bounds and detects presets accurately', () => {
  const defaults = normalizePartnerCarouselSizing();
  assert.deepEqual(defaults, {
    logoHeightPx: 36,
    logoMaxWidthPx: 164,
    itemGapPx: 48,
    stripPaddingPx: 20,
  });
  assert.equal(detectCarouselSizePreset(defaults), 'standard');

  const clamped = normalizePartnerCarouselSizing({
    logoHeightPx: 999,
    logoMaxWidthPx: 12,
    itemGapPx: 4,
    stripPaddingPx: 200,
  });
  assert.deepEqual(clamped, {
    logoHeightPx: 96,
    logoMaxWidthPx: 80,
    itemGapPx: 16,
    stripPaddingPx: 48,
  });
  assert.equal(detectCarouselSizePreset(clamped), 'custom');
  assert.equal(detectCarouselSizePreset(PARTNER_CAROUSEL_SIZE_PRESETS.showcase), 'showcase');
});

test('computeParallaxCapability disables motion when reduced-motion is preferred and dampens mobile depth', () => {
  assert.deepEqual(computeParallaxCapability(true, 1440), { enabled: false, scaleFactor: 0 });
  assert.deepEqual(computeParallaxCapability(true, 390), { enabled: false, scaleFactor: 0 });
  assert.deepEqual(computeParallaxCapability(false, 390), { enabled: true, scaleFactor: 0.45 });
  assert.deepEqual(computeParallaxCapability(false, 1280), { enabled: true, scaleFactor: 1 });
});

test('partner relationship label presets, sanitizer, and validation handle optional, custom, and oversized labels', () => {
  assert.ok(PARTNER_RELATIONSHIP_PRESETS.includes('Official Partner'));
  assert.ok(PARTNER_RELATIONSHIP_PRESETS.includes('Technology Partner'));
  assert.ok(PARTNER_RELATIONSHIP_PRESETS.includes('Supporting Sponsor'));

  assert.equal(sanitizePartnerRelationshipLabel(''), undefined);
  assert.equal(sanitizePartnerRelationshipLabel('   '), undefined);
  assert.equal(sanitizePartnerRelationshipLabel(null), undefined);
  assert.equal(sanitizePartnerRelationshipLabel('  Official   Partner  '), 'Official Partner');
  assert.equal(sanitizePartnerRelationshipLabel('A'.repeat(60))?.length, 48);

  const emptyLabel = validatePartnerSubmission({
    name: 'Shaviyani Co',
    logo_url: 'https://example.com/logo.png',
    category: 'partners',
    relationship_label: '',
  });
  assert.equal(emptyLabel.valid, true);

  const customLabel = validatePartnerSubmission({
    name: 'Shaviyani Co',
    logo_url: 'https://example.com/logo.png',
    category: 'sponsors',
    relationship_label: 'Founding Island Partner',
  });
  assert.equal(customLabel.valid, true);

  const tooLongLabel = validatePartnerSubmission({
    name: 'Shaviyani Co',
    logo_url: 'https://example.com/logo.png',
    category: 'sponsors',
    relationship_label: 'X'.repeat(49),
  });
  assert.equal(tooLongLabel.valid, false);
});

test('readJwtAudienceClaim extracts aud safely from valid JWTs and returns null on malformed tokens', () => {
  const encodePart = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');

  const validToken = `${encodePart({ alg: 'RS256' })}.${encodePart({ aud: 'vsg-connect', sub: 'u1' })}.sig`;
  assert.equal(readJwtAudienceClaim(validToken), 'vsg-connect');

  // Unpadded base64url payload containing unicode characters
  const unicodePayload = `${encodePart({ alg: 'RS256' })}.${encodePart({ aud: 'old-project', note: 'ގޮއިދޫ' })}.sig`;
  assert.equal(readJwtAudienceClaim(unicodePayload), 'old-project');

  const missingAud = `${encodePart({ alg: 'RS256' })}.${encodePart({ sub: 'u1' })}.sig`;
  assert.equal(readJwtAudienceClaim(missingAud), null);

  const nonStringAud = `${encodePart({ alg: 'RS256' })}.${encodePart({ aud: ['a', 'b'] })}.sig`;
  assert.equal(readJwtAudienceClaim(nonStringAud), null);

  const blankAud = `${encodePart({ alg: 'RS256' })}.${encodePart({ aud: '   ' })}.sig`;
  assert.equal(readJwtAudienceClaim(blankAud), null);

  assert.equal(readJwtAudienceClaim('not-a-jwt'), null);
  assert.equal(readJwtAudienceClaim('a.b'), null);
  assert.equal(readJwtAudienceClaim('a.!!!invalid-base64!!!.c'), null);
  assert.equal(readJwtAudienceClaim(''), null);
});
