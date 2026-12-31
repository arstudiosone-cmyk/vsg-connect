import assert from 'node:assert/strict';
import test from 'node:test';
import type { StaffMembership, UserProfile } from '../src/types/vsg';
import {
  BUILTIN_STAFF_ROLES,
  canAppointOrModifyStaff,
  filterStaffMemberships,
  getAuthorizedConsoleTabs,
  hasStaffPermission,
  isActiveStaffMember,
  mergeRolePermissions,
  searchCandidateUsersForStaff,
} from '../src/utils/staffPermissions';

const sampleNewsEditor: StaffMembership = {
  id: 'u_news',
  uid: 'u_news',
  email: 'reporter@goidhoo.mv',
  displayName: 'Amina Reporter',
  primaryRoleKey: 'news_editor',
  primaryRoleName: 'News Editor',
  roleIds: ['news_editor'],
  roleNames: ['News Editor'],
  permissions: BUILTIN_STAFF_ROLES.find((r) => r.id === 'news_editor')!.permissions,
  status: 'active',
  appointedByUid: 'owner_1',
  appointedByEmail: 'arstudiosone@gmail.com',
};

test('News Editor can create, edit, and publish news but cannot edit CMS, manage users, or manage staff', () => {
  assert.equal(hasStaffPermission({ membership: sampleNewsEditor }, 'news', 'create'), true);
  assert.equal(hasStaffPermission({ membership: sampleNewsEditor }, 'news', 'publish'), true);
  assert.equal(hasStaffPermission({ membership: sampleNewsEditor }, 'events', 'edit'), true);
  assert.equal(hasStaffPermission({ membership: sampleNewsEditor }, 'cms', 'edit'), false);
  assert.equal(hasStaffPermission({ membership: sampleNewsEditor }, 'users', 'view'), false);
  assert.equal(hasStaffPermission({ membership: sampleNewsEditor }, 'staff', 'manage'), false);

  const tabs = getAuthorizedConsoleTabs({ isSuperadmin: false, membership: sampleNewsEditor });
  assert.deepEqual(tabs, ['overview', 'editorial']);
});

test('Suspended staff member loses all dashboard access immediately', () => {
  const suspended: StaffMembership = { ...sampleNewsEditor, status: 'suspended' };
  assert.equal(isActiveStaffMember(suspended, false), false);
  assert.equal(hasStaffPermission({ membership: suspended }, 'news', 'view'), false);
  assert.deepEqual(getAuthorizedConsoleTabs({ isSuperadmin: false, membership: suspended }), []);
});

test('Combining multiple roles merges authorized permissions cleanly', () => {
  const combined = mergeRolePermissions(BUILTIN_STAFF_ROLES, [
    'gallery_moderator',
    'support_staff',
  ]);
  const multiRoleMember: StaffMembership = {
    ...sampleNewsEditor,
    roleIds: ['gallery_moderator', 'support_staff'],
    roleNames: ['Gallery Moderator', 'Support Staff'],
    permissions: combined,
  };
  assert.equal(hasStaffPermission({ membership: multiRoleMember }, 'gallery', 'approve'), true);
  assert.equal(hasStaffPermission({ membership: multiRoleMember }, 'enquiries', 'edit'), true);
  assert.equal(hasStaffPermission({ membership: multiRoleMember }, 'news', 'publish'), false);

  const tabs = getAuthorizedConsoleTabs({ isSuperadmin: false, membership: multiRoleMember });
  assert.equal(tabs.includes('moderation'), true);
  assert.equal(tabs.includes('enquiries'), true);
  assert.equal(tabs.includes('businesses'), true);
  assert.equal(tabs.includes('users'), true);
  assert.equal(tabs.includes('staff'), false);
});

test('Non-superadmins can never mutate staff appointments or escalate privileges', () => {
  const check = canAppointOrModifyStaff({
    actorIsSuperadmin: false,
    actorUid: 'u_news',
    targetUid: 'u_news',
    targetEmail: 'reporter@goidhoo.mv',
  });
  assert.equal(check.allowed, false);

  // Even a staff member given manage permission on staff in raw JSON cannot mutate staff
  const rogueMember: StaffMembership = {
    ...sampleNewsEditor,
    permissions: { staff: ['manage', 'create', 'delete'] },
  };
  assert.equal(hasStaffPermission({ membership: rogueMember }, 'staff', 'manage'), false);
  assert.equal(hasStaffPermission({ membership: rogueMember }, 'staff', 'create'), false);
});

test('Candidate search excludes primary Superadmins and existing staff without duplicate users', () => {
  const users: UserProfile[] = [
    {
      id: 'owner_1',
      uid: 'owner_1',
      displayName: 'AR Studios',
      email: 'arstudiosone@gmail.com',
      preferredLanguage: 'en',
      role: 'superadmin',
      status: 'active',
    },
    {
      id: 'u_news',
      uid: 'u_news',
      displayName: 'Amina Reporter',
      email: 'reporter@goidhoo.mv',
      preferredLanguage: 'en',
      role: 'resident',
      status: 'active',
    },
    {
      id: 'u_res',
      uid: 'u_res',
      displayName: 'Ibrahim Resident',
      email: 'ibrahim@example.com',
      preferredLanguage: 'en',
      role: 'resident',
      status: 'active',
    },
  ];

  const candidates = searchCandidateUsersForStaff(users, new Set(['u_news']), '');
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].uid, 'u_res');

  const filteredStaff = filterStaffMemberships([sampleNewsEditor], 'amina', 'all');
  assert.equal(filteredStaff.length, 1);
});
