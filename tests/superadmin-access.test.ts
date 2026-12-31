import assert from 'node:assert/strict';
import test from 'node:test';
import type { AccountStatus, UserProfile, UserRole } from '../src/types/vsg';
import { isPrimaryOwnerEmail, isSuperadminUser } from '../src/utils/vsgLogic';

function profile(role: UserRole, status: AccountStatus): UserProfile {
  return { role, status } as UserProfile;
}

test('both exact primary owner emails are recognized', () => {
  assert.equal(isPrimaryOwnerEmail('arstudiosone@gmail.com'), true);
  assert.equal(isPrimaryOwnerEmail('visitshaviyanigoidhoomv@gmail.com'), true);
});

test('primary owner matching is case-insensitive and trims whitespace', () => {
  assert.equal(isPrimaryOwnerEmail('  VISITSHAVIYANIGOIDHOOMV@GMAIL.COM  '), true);
});

test('similar but incorrect owner email is not privileged', () => {
  assert.equal(isPrimaryOwnerEmail('visitshavyanigoidhoomv@gmail.com'), false);
});

test('server-verified primary owner is a superadmin', () => {
  assert.equal(
    isSuperadminUser({ serverVerifiedSuperadmin: true, profile: null, hasAdminGrant: false }),
    true,
  );
});

test('active superadmin profile with an admin grant is authorized', () => {
  assert.equal(
    isSuperadminUser({
      serverVerifiedSuperadmin: false,
      profile: profile('superadmin', 'active'),
      hasAdminGrant: true,
    }),
    true,
  );
});

test('admin grant alone does not authorize an account without a profile', () => {
  assert.equal(
    isSuperadminUser({ serverVerifiedSuperadmin: false, profile: null, hasAdminGrant: true }),
    false,
  );
});

test('suspended superadmin profile is not authorized even when a grant remains', () => {
  assert.equal(
    isSuperadminUser({
      serverVerifiedSuperadmin: false,
      profile: profile('superadmin', 'suspended'),
      hasAdminGrant: true,
    }),
    false,
  );
});

test('demoted user is not authorized even when a stale grant remains', () => {
  assert.equal(
    isSuperadminUser({
      serverVerifiedSuperadmin: false,
      profile: profile('resident', 'active'),
      hasAdminGrant: true,
    }),
    false,
  );
});

test('superadmin profile without an admin grant is not authorized', () => {
  assert.equal(
    isSuperadminUser({
      serverVerifiedSuperadmin: false,
      profile: profile('superadmin', 'active'),
      hasAdminGrant: false,
    }),
    false,
  );
});
