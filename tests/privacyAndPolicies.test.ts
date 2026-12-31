import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_LEGAL_POLICIES,
  incrementPolicyVersion,
  mergeLegalPoliciesStore,
  publishUpdatedPolicy,
  resolvePolicySlugFromLocation,
} from '../src/utils/legalPolicies';
import {
  buildConsentState,
  CURRENT_CONSENT_VERSION,
  hasOptionalAnalyticsConsent,
  parsePrivacyConsent,
  PRIVACY_CONSENT_STORAGE_KEY,
  readPrivacyConsent,
  savePrivacyConsent,
} from '../src/utils/privacyConsent';
import { BUILTIN_STAFF_ROLES, getAuthorizedConsoleTabs } from '../src/utils/staffPermissions';
import type { StaffMembership } from '../src/types/vsg';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    dump: () => map,
  };
}

test('resolvePolicySlugFromLocation matches clean paths, trailing slashes, and hashes', () => {
  assert.equal(resolvePolicySlugFromLocation('/privacy-policy'), 'privacy-policy');
  assert.equal(resolvePolicySlugFromLocation('/privacy-policy/'), 'privacy-policy');
  assert.equal(resolvePolicySlugFromLocation('/terms-and-conditions'), 'terms-and-conditions');
  assert.equal(resolvePolicySlugFromLocation('/cookie-policy'), 'cookie-policy');
  assert.equal(resolvePolicySlugFromLocation('/', '#/privacy-policy'), 'privacy-policy');
  assert.equal(resolvePolicySlugFromLocation('/', '#cookie-policy'), 'cookie-policy');
  assert.equal(resolvePolicySlugFromLocation('/marketplace'), null);
  assert.equal(resolvePolicySlugFromLocation('/admin'), null);
});

test('default legal policies cover all required sections and truthful disclosures', () => {
  assert.equal(DEFAULT_LEGAL_POLICIES['privacy-policy'].sections.length, 21);
  assert.equal(DEFAULT_LEGAL_POLICIES['terms-and-conditions'].sections.length, 23);
  assert.ok(DEFAULT_LEGAL_POLICIES['cookie-policy'].sections.length >= 6);

  // Verify truthful storage key disclosures appear in the Cookie Policy
  const cookieText = JSON.stringify(DEFAULT_LEGAL_POLICIES['cookie-policy']);
  assert.ok(cookieText.includes(PRIVACY_CONSENT_STORAGE_KEY));
  assert.ok(cookieText.includes('vsg_pwa_install_dismissed_at'));

  // Verify legal-review flags exist on commercial/liability/jurisdiction clauses
  const flaggedTerms = DEFAULT_LEGAL_POLICIES['terms-and-conditions'].sections.filter(
    (s) => s.requiresLegalReview,
  );
  assert.ok(flaggedTerms.length > 0);
});

test('privacy consent parsing rejects malformed JSON and outdated versions', () => {
  assert.equal(parsePrivacyConsent(null), null);
  assert.equal(parsePrivacyConsent('{bad json'), null);
  assert.equal(
    parsePrivacyConsent(
      JSON.stringify({
        version: '2020-01-01',
        essential: true,
        functional: true,
        analytics: true,
        updatedAt: '2020-01-01T00:00:00.000Z',
        source: 'banner',
      }),
    ),
    null,
  );

  const built = buildConsentState(
    { functional: true, analytics: false },
    'preferences',
    '2026-12-28T00:00:00.000Z',
  );
  assert.equal(built.version, CURRENT_CONSENT_VERSION);
  assert.equal(built.essential, true);
  const roundTripped = parsePrivacyConsent(JSON.stringify(built));
  assert.deepEqual(roundTripped, built);
});

test('savePrivacyConsent persists preference, gates analytics, and clears optional functional keys on reject', () => {
  const storage = createMemoryStorage();
  storage.setItem('vsg_pwa_install_dismissed_at', '1735000000000');

  assert.equal(hasOptionalAnalyticsConsent(storage), false);

  const reject = buildConsentState({ functional: false, analytics: false }, 'banner');
  assert.equal(savePrivacyConsent(reject, storage), true);
  assert.equal(storage.getItem('vsg_pwa_install_dismissed_at'), null);
  assert.equal(hasOptionalAnalyticsConsent(storage), false);
  assert.deepEqual(readPrivacyConsent(storage), reject);

  const accept = buildConsentState({ functional: true, analytics: true }, 'preferences');
  assert.equal(savePrivacyConsent(accept, storage), true);
  assert.equal(hasOptionalAnalyticsConsent(storage), true);
});

test('publishUpdatedPolicy increments version and archives the previous document without overwriting history', () => {
  const baseStore = mergeLegalPoliciesStore(undefined);
  assert.equal(baseStore.history.length, 0);
  assert.equal(incrementPolicyVersion('1.0'), '1.1');
  assert.equal(incrementPolicyVersion('2.9'), '2.10');

  const updated = publishUpdatedPolicy(
    baseStore,
    'privacy-policy',
    {
      title: 'Privacy Policy',
      subtitle: 'Updated disclosure copy.',
      effectiveDate: '2026-12-29',
      changeSummary: 'Clarified analytics opt-in.',
      sections: [
        ...baseStore.policies['privacy-policy'].sections,
      ],
    },
    'owner@vsgconnect.test',
    '2026-12-29',
  );

  assert.equal(updated.policies['privacy-policy'].version, '1.1');
  assert.equal(updated.policies['privacy-policy'].lastUpdated, '2026-12-29');
  assert.equal(updated.policies['privacy-policy'].publishedBy, 'owner@vsgconnect.test');
  assert.equal(updated.history.length, 1);
  assert.equal(updated.history[0].version, '1.0');
  assert.equal(updated.history[0].slug, 'privacy-policy');
});

test('policies console tab is restricted strictly to Superadmins', () => {
  const adminTabs = getAuthorizedConsoleTabs({ isSuperadmin: true, membership: null });
  assert.equal(adminTabs.includes('policies'), true);

  const staffMember: StaffMembership = {
    id: 'staff_1',
    uid: 'staff_1',
    email: 'staff@goidhoo.mv',
    displayName: 'Staff User',
    primaryRoleKey: 'content_manager',
    primaryRoleName: 'Content Manager',
    roleIds: ['content_manager'],
    roleNames: ['Content Manager'],
    permissions: BUILTIN_STAFF_ROLES[0].permissions,
    status: 'active',
    appointedByUid: 'owner',
    appointedByEmail: 'arstudiosone@gmail.com',
  };
  const staffTabs = getAuthorizedConsoleTabs({ isSuperadmin: false, membership: staffMember });
  assert.equal(staffTabs.includes('policies'), false);
});
