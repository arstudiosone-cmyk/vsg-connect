import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  getPortalRouteConfig,
  isPrivateOrProtectedPath,
  matchesAdminPath,
  matchesBusinessPath,
  matchesStaffPath,
  resolveAdminSubtabFromPath,
  resolveBusinessSubtabFromPath,
} from '../src/utils/adminRoute.ts';
import {
  resolveBusinessDashboardAccess,
  resolveBusinessPortalMode,
  resolvePortalFromLocation,
  sanitizeExternalUrl,
} from '../src/utils/vsgLogic.ts';
import {
  assertRoleTransitionAllowed,
  createAdminSessionToken,
  hasVerifiedSecondFactor,
  isAllowedOrigin,
  isMfaEnforced,
  MAX_ADMIN_SESSION_TTL_MS,
  SessionRevocationStore,
  verifyAdminSessionToken,
} from '../src/utils/authSecurity.ts';
import {
  hasStaffPermission,
  isActiveStaffMember,
} from '../src/utils/staffPermissions.ts';
import type { BusinessListing, StaffMembership } from '../src/types/vsg.ts';

const REPO_ROOT = process.cwd();

test('all nested /admin/*, /superadmin/*, /business/*, and /staff/* routes are protected', () => {
  const defaultCfg = getPortalRouteConfig({ adminBasePath: null, staffBasePath: null });
  const adminPaths = [
    '/admin',
    '/admin/dashboard',
    '/admin/settings',
    '/admin/users',
    '/admin/security',
    '/admin/content',
    '/admin/businesses',
    '/admin/deep/nested/route',
    '/superadmin',
    '/superadmin/settings',
    '/superadmin/users/123',
  ];
  for (const p of adminPaths) {
    assert.equal(matchesAdminPath(p, defaultCfg), true, `Expected admin match for ${p}`);
    assert.equal(isPrivateOrProtectedPath(p, defaultCfg), true, `Expected protected match for ${p}`);
    assert.equal(resolvePortalFromLocation(p, '', '', defaultCfg), 'superadmin');
  }

  const businessPaths = [
    '/business',
    '/business/dashboard',
    '/business/profile',
    '/business/bookings',
    '/business/settings',
    '/business/products/item-1',
  ];
  for (const p of businessPaths) {
    assert.equal(matchesBusinessPath(p), true, `Expected business match for ${p}`);
    assert.equal(isPrivateOrProtectedPath(p, defaultCfg), true, `Expected protected match for ${p}`);
    assert.equal(resolvePortalFromLocation(p, '', '', defaultCfg), 'business');
  }

  const staffPaths = ['/staff', '/staff/dashboard', '/staff/tasks', '/staff/profile'];
  for (const p of staffPaths) {
    assert.equal(matchesStaffPath(p, defaultCfg), true, `Expected staff match for ${p}`);
    assert.equal(isPrivateOrProtectedPath(p, defaultCfg), true, `Expected protected match for ${p}`);
    assert.equal(resolvePortalFromLocation(p, '', '', defaultCfg), 'staff');
  }

  assert.equal(isPrivateOrProtectedPath('/profile', defaultCfg), true);
  assert.equal(isPrivateOrProtectedPath('/profile/security', defaultCfg), true);
  assert.equal(isPrivateOrProtectedPath('/', defaultCfg), false);
  assert.equal(isPrivateOrProtectedPath('/marketplace', defaultCfg), false);
  assert.equal(isPrivateOrProtectedPath('/about', defaultCfg), false);
  assert.equal(isPrivateOrProtectedPath('/administrator', defaultCfg), false);
  assert.equal(isPrivateOrProtectedPath('/businesses', defaultCfg), false);
  assert.equal(isPrivateOrProtectedPath('/staffing', defaultCfg), false);

  // Prefix hashes also resolve to protected portals
  assert.equal(resolvePortalFromLocation('/', '#/admin/settings', '', defaultCfg), 'superadmin');
  assert.equal(resolvePortalFromLocation('/', '#/superadmin/users', '', defaultCfg), 'superadmin');
  assert.equal(resolvePortalFromLocation('/', '#/business/bookings', '', defaultCfg), 'business');
  assert.equal(resolvePortalFromLocation('/', '#/staff/tasks', '', defaultCfg), 'staff');
});

test('custom rotated slugs protect nested subroutes and block legacy nested slugs', () => {
  const rotatedCfg = getPortalRouteConfig({
    adminBasePath: 'vsg-ops-7k4p',
    staffBasePath: 'vsg-team-2m9x',
  });
  assert.equal(matchesAdminPath('/vsg-ops-7k4p/dashboard', rotatedCfg), true);
  assert.equal(matchesAdminPath('/vsg-ops-7k4p/users', rotatedCfg), true);
  assert.equal(matchesAdminPath('/admin/dashboard', rotatedCfg), false);
  assert.equal(matchesAdminPath('/superadmin/settings', rotatedCfg), false);
  assert.equal(resolvePortalFromLocation('/admin/dashboard', '', '', rotatedCfg), 'public');
  assert.equal(matchesStaffPath('/vsg-team-2m9x/tasks', rotatedCfg), true);
  assert.equal(matchesStaffPath('/staff/dashboard', rotatedCfg), false);
  assert.equal(resolvePortalFromLocation('/staff/tasks', '', '', rotatedCfg), 'public');
});

test('nested route subtab mappings resolve deterministically', () => {
  const defaultCfg = getPortalRouteConfig({ adminBasePath: null, staffBasePath: null });
  assert.equal(resolveAdminSubtabFromPath('/admin/dashboard', defaultCfg), 'overview');
  assert.equal(resolveAdminSubtabFromPath('/admin/settings', defaultCfg), 'cms');
  assert.equal(resolveAdminSubtabFromPath('/admin/users', defaultCfg), 'users');
  assert.equal(resolveAdminSubtabFromPath('/admin/security', defaultCfg), 'staff');
  assert.equal(resolveAdminSubtabFromPath('/admin/content', defaultCfg), 'editorial');
  assert.equal(resolveAdminSubtabFromPath('/admin/businesses', defaultCfg), 'businesses');
  assert.equal(resolveAdminSubtabFromPath('/admin/unknown-sub', defaultCfg), 'overview');

  assert.equal(resolveBusinessSubtabFromPath('/business/dashboard'), 'overview');
  assert.equal(resolveBusinessSubtabFromPath('/business/profile'), 'profile');
  assert.equal(resolveBusinessSubtabFromPath('/business/bookings'), 'enquiries');
  assert.equal(resolveBusinessSubtabFromPath('/business/settings'), 'settings');
  assert.equal(resolveBusinessSubtabFromPath('/business/products'), 'products');
  assert.equal(resolveBusinessSubtabFromPath('/business/reviews'), 'reviews');
  assert.equal(resolveBusinessSubtabFromPath('/marketplace'), null);
});

test('sanitizeExternalUrl blocks open redirects and unsafe protocols', () => {
  assert.equal(sanitizeExternalUrl('//evil.example/phish'), null);
  assert.equal(sanitizeExternalUrl('/\\evil.example/phish'), null);
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeExternalUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeExternalUrl('https://evil.example/<script>'), null);
  assert.equal(sanitizeExternalUrl('https://evil.example/path with space'), null);

  assert.equal(sanitizeExternalUrl('/marketplace'), '/marketplace');
  assert.equal(sanitizeExternalUrl('/business/dashboard'), '/business/dashboard');
  assert.equal(sanitizeExternalUrl('https://vsg-connect.pages.dev/'), 'https://vsg-connect.pages.dev/');
});

test('business-to-business isolation and staff permission boundaries hold', () => {
  const bizA = {
    id: 'biz-a',
    ownerUid: 'owner-a',
    status: 'approved',
  } as unknown as BusinessListing;
  const pendingBizA = {
    id: 'biz-a-pending',
    ownerUid: 'owner-a',
    status: 'pending',
  } as unknown as BusinessListing;

  // Owner B cannot manage or view enquiries for Owner A's business
  const crossTenant = resolveBusinessPortalMode({
    isSuperadmin: false,
    isPreviewMode: false,
    activeBusiness: bizA,
    currentUserUid: 'owner-b',
  });
  assert.equal(crossTenant.canManageActiveBusiness, false);
  assert.equal(crossTenant.canViewEnquiries, false);
  assert.equal(crossTenant.canModerateListing, false);

  // Pending owner cannot inspect full dashboard or view enquiries
  const pendingAccess = resolveBusinessDashboardAccess({
    isSuperadmin: false,
    isPreviewMode: false,
    activeBusiness: pendingBizA,
    visibleBusinessesCount: 1,
  });
  assert.equal(pendingAccess.canInspectAllTabs, false);

  // Approved owner CAN manage their own business
  const ownAccess = resolveBusinessPortalMode({
    isSuperadmin: false,
    isPreviewMode: false,
    activeBusiness: bizA,
    currentUserUid: 'owner-a',
  });
  assert.equal(ownAccess.canManageActiveBusiness, true);
  assert.equal(ownAccess.canViewEnquiries, true);
  assert.equal(ownAccess.canModerateListing, false);

  // Suspended or limited staff cannot escalate privileges
  const editorStaff = {
    uid: 'staff-1',
    status: 'active',
    permissions: { news: ['create', 'edit'] },
  } as unknown as StaffMembership;
  assert.equal(isActiveStaffMember(editorStaff, false), true);
  assert.equal(hasStaffPermission({ membership: editorStaff }, 'news', 'view'), true);
  assert.equal(hasStaffPermission({ membership: editorStaff }, 'news', 'publish'), false);
  assert.equal(hasStaffPermission({ membership: editorStaff }, 'users', 'view'), false);
  assert.equal(hasStaffPermission({ membership: editorStaff }, 'staff', 'manage'), false);

  const suspendedStaff = { ...editorStaff, status: 'suspended' } as StaffMembership;
  assert.equal(isActiveStaffMember(suspendedStaff, false), false);
  assert.equal(hasStaffPermission({ membership: suspendedStaff }, 'news', 'view'), false);

  // Primary owner cannot be demoted or suspended; non-admin cannot change roles
  assert.equal(
    assertRoleTransitionAllowed({
      actorIsVerifiedAdmin: false,
      targetEmail: 'user@example.com',
      nextRole: 'superadmin',
      nextStatus: 'active',
    }).allowed,
    false,
  );
  assert.equal(
    assertRoleTransitionAllowed({
      actorIsVerifiedAdmin: true,
      targetEmail: 'arstudiosone@gmail.com',
      nextRole: 'resident',
      nextStatus: 'suspended',
    }).allowed,
    false,
  );
});

test('MFA claim checks and environment enforcement policy work accurately', () => {
  assert.equal(hasVerifiedSecondFactor({}), false);
  assert.equal(hasVerifiedSecondFactor({ firebase: {} }), false);
  assert.equal(hasVerifiedSecondFactor({ firebase: { sign_in_second_factor: '' } }), false);
  assert.equal(hasVerifiedSecondFactor({ firebase: { sign_in_second_factor: 'totp' } }), true);
  assert.equal(hasVerifiedSecondFactor({ firebase: { sign_in_second_factor: 'phone' } }), true);

  assert.equal(isMfaEnforced({ nodeEnv: 'production' }), true);
  assert.equal(isMfaEnforced({ nodeEnv: 'development' }), false);
  assert.equal(isMfaEnforced({ nodeEnv: 'development', requireMfa: 'true' }), true);
  assert.equal(isMfaEnforced({ nodeEnv: 'production', requireMfa: 'false' }), false);
});

test('admin session tokens enforce TTL ceiling, tamper rejection, expiry, and revocation', () => {
  const secret = crypto.randomBytes(32);
  const now = Date.now();
  const token = createAdminSessionToken(
    {
      uid: 'admin-1',
      email: 'arstudiosone@gmail.com',
      role: 'superadmin',
      mfaVerified: true,
      iat: now,
      exp: now + MAX_ADMIN_SESSION_TTL_MS * 5, // exceeds ceiling
    },
    secret,
  );

  const verified = verifyAdminSessionToken(token, secret, now + 1000);
  assert.ok(verified);
  assert.equal(verified.mfaVerified, true);
  assert.ok(verified.jti);
  assert.ok(verified.exp <= now + MAX_ADMIN_SESSION_TTL_MS + 1000);

  // Tampered payload rejected
  const [payload, sig] = token.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({ ...verified, uid: 'attacker' }),
    'utf8',
  ).toString('base64url');
  assert.equal(verifyAdminSessionToken(`${forgedPayload}.${sig}`, secret, now + 1000), null);

  // Expired token rejected
  assert.equal(verifyAdminSessionToken(token, secret, verified.exp + 1), null);

  // Wrong secret rejected
  assert.equal(verifyAdminSessionToken(`${payload}.${sig}`, crypto.randomBytes(32), now + 1000), null);

  // Revocation by token and by UID cutoff
  const store = new SessionRevocationStore();
  assert.equal(store.isRevoked(token, verified, now + 1000), false);
  store.revokeToken(token, verified.exp, now + 1000);
  assert.equal(store.isRevoked(token, verified, now + 1000), true);

  const token2 = createAdminSessionToken(
    {
      uid: 'admin-2',
      email: 'visitshaviyanigoidhoomv@gmail.com',
      role: 'superadmin',
      mfaVerified: true,
      iat: now,
      exp: now + 60_000,
    },
    secret,
  );
  const claims2 = verifyAdminSessionToken(token2, secret, now + 1000);
  assert.ok(claims2);
  store.revokeUserBefore('admin-2', now + 5000);
  assert.equal(store.isRevoked(token2, claims2, now + 6000), true);
});

test('CSRF same-origin validation blocks cross-site and foreign origins', () => {
  assert.equal(
    isAllowedOrigin({
      origin: 'https://vsg-connect.pages.dev',
      host: 'vsg-connect.pages.dev',
      secFetchSite: 'same-origin',
    }),
    true,
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'https://evil.example',
      host: 'vsg-connect.pages.dev',
      secFetchSite: 'cross-site',
    }),
    false,
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'https://evil.example',
      host: 'vsg-connect.pages.dev',
    }),
    false,
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'null',
      host: 'vsg-connect.pages.dev',
    }),
    false,
  );
  assert.equal(
    isAllowedOrigin({
      origin: 'https://custom.vsg.mv',
      host: 'internal:3000',
      appUrl: 'https://custom.vsg.mv',
    }),
    true,
  );
});

test('firestore.rules and storage.rules maintain critical least-privilege invariants', () => {
  const firestoreRules = fs.readFileSync(path.join(REPO_ROOT, 'firestore.rules'), 'utf8');
  const storageRules = fs.readFileSync(path.join(REPO_ROOT, 'storage.rules'), 'utf8');

  // Default deny in both rulesets
  assert.match(firestoreRules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(storageRules, /match \/\{allPaths=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

  // Never allow global open read/write
  assert.equal(/allow\s+read,\s*write:\s*if\s+true\b/.test(firestoreRules), false);
  assert.equal(/allow\s+read,\s*write:\s*if\s+true\b/.test(storageRules), false);

  // Users self-update requires active status
  assert.match(firestoreRules, /existing\(\)\.status == 'active'/);

  // Immutable audit logs bind actorEmail/staffEmail to token email
  assert.match(firestoreRules, /incoming\(\)\.actorEmail\.lower\(\) == request\.auth\.token\.email\.lower\(\)/);
  assert.match(firestoreRules, /incoming\(\)\.staffEmail\.lower\(\) == request\.auth\.token\.email\.lower\(\)/);

  // Enquiries require approved business target
  assert.match(
    firestoreRules,
    /get\(\/databases\/\$\(database\)\/documents\/businesses\/\$\(incoming\(\)\.businessId\)\)\.data\.status == 'approved'/,
  );

  // Storage upload size and image MIME restrictions
  assert.match(storageRules, /5 \* 1024 \* 1024/);
  assert.match(storageRules, /\['image\/jpeg', 'image\/png', 'image\/webp'\]/);
});
