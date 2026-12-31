import type {
  PermissionLevel,
  PermissionMatrix,
  PermissionModule,
  StaffMembership,
  StaffRoleDefinition,
  UserProfile,
} from '../types/vsg';
import { isPrimaryOwnerEmail } from './vsgLogic';

export const ALL_PERMISSION_LEVELS: readonly PermissionLevel[] = [
  'view',
  'create',
  'edit',
  'publish',
  'approve',
  'delete',
  'manage',
] as const;

export const PERMISSION_MODULES: readonly {
  key: PermissionModule;
  label: string;
  description: string;
}[] = [
  { key: 'news', label: 'News & Announcements', description: 'Create, edit, publish, and remove news' },
  { key: 'events', label: 'Community Events', description: 'Schedule, update, publish, and remove events' },
  { key: 'gallery', label: 'Gallery Submissions', description: 'Review, edit, approve, and remove media' },
  { key: 'reviews', label: 'Reviews & Moderation', description: 'Moderate, edit, approve, and remove reviews' },
  { key: 'businesses', label: 'Businesses & Listings', description: 'Edit, approve, feature, suspend, and remove listings' },
  { key: 'enquiries', label: 'Enquiries & Support', description: 'View, respond to, and archive user enquiries' },
  { key: 'places', label: 'Island Landmarks & Map', description: 'Add, edit, and remove places & map pins' },
  { key: 'categories', label: 'Marketplace Categories', description: 'Add, edit, and remove business categories' },
  { key: 'ads', label: 'Public Advertisements', description: 'Create, edit, and manage sponsor ad banners' },
  { key: 'partners', label: 'Sponsors & Partners', description: 'Edit and publish homepage partner marquee logos' },
  { key: 'cms', label: 'Website CMS & Design', description: 'Edit pages, hero, branding, colors, and site settings' },
  { key: 'users', label: 'User Accounts', description: 'View resident accounts and update account status' },
  { key: 'staff', label: 'Staff Management', description: 'Superadmin-only control over staff appointments' },
  { key: 'audit', label: 'Audit Logs', description: 'Inspect platform activity and staff audit records' },
] as const;

export const BUILTIN_STAFF_ROLES: StaffRoleDefinition[] = [
  {
    id: 'administrator',
    key: 'administrator',
    name: 'Administrator',
    description: 'Manage permitted platform operations across businesses, editorial, moderation, partners, and structure.',
    isSystem: true,
    permissions: {
      news: ['view', 'create', 'edit', 'publish', 'delete', 'manage'],
      events: ['view', 'create', 'edit', 'publish', 'delete', 'manage'],
      gallery: ['view', 'create', 'edit', 'approve', 'delete', 'manage'],
      reviews: ['view', 'create', 'edit', 'approve', 'delete', 'manage'],
      businesses: ['view', 'create', 'edit', 'approve', 'delete', 'manage'],
      enquiries: ['view', 'edit', 'delete', 'manage'],
      places: ['view', 'create', 'edit', 'delete', 'manage'],
      categories: ['view', 'create', 'edit', 'delete', 'manage'],
      ads: ['view', 'create', 'edit', 'publish', 'delete', 'manage'],
      partners: ['view', 'create', 'edit', 'publish', 'delete', 'manage'],
      cms: ['view', 'edit', 'publish'],
      users: ['view'],
      audit: ['view'],
    },
  },
  {
    id: 'editor',
    key: 'editor',
    name: 'Editor',
    description: 'Edit approved website content, editorial copy, landmarks, and partners.',
    isSystem: true,
    permissions: {
      cms: ['view', 'edit'],
      news: ['view', 'create', 'edit', 'publish'],
      events: ['view', 'create', 'edit', 'publish'],
      places: ['view', 'create', 'edit'],
      partners: ['view', 'edit'],
    },
  },
  {
    id: 'news_editor',
    key: 'news_editor',
    name: 'News Editor',
    description: 'Create, edit, and publish news articles, announcements, and community events.',
    isSystem: true,
    permissions: {
      news: ['view', 'create', 'edit', 'publish', 'delete'],
      events: ['view', 'create', 'edit', 'publish', 'delete'],
    },
  },
  {
    id: 'gallery_moderator',
    key: 'gallery_moderator',
    name: 'Gallery Moderator',
    description: 'Review, edit captions, approve, or reject community gallery submissions.',
    isSystem: true,
    permissions: {
      gallery: ['view', 'edit', 'approve', 'delete'],
    },
  },
  {
    id: 'content_moderator',
    key: 'content_moderator',
    name: 'Content Moderator',
    description: 'Moderate community reviews, gallery submissions, and user reports.',
    isSystem: true,
    permissions: {
      reviews: ['view', 'edit', 'approve', 'delete'],
      gallery: ['view', 'edit', 'approve'],
    },
  },
  {
    id: 'business_manager',
    key: 'business_manager',
    name: 'Business Manager',
    description: 'Review business applications, approve/edit listings, and coordinate marketplace categories & ads.',
    isSystem: true,
    permissions: {
      businesses: ['view', 'create', 'edit', 'approve', 'manage'],
      categories: ['view', 'create', 'edit'],
      ads: ['view', 'create', 'edit', 'publish'],
      enquiries: ['view', 'edit'],
    },
  },
  {
    id: 'support_staff',
    key: 'support_staff',
    name: 'Support Staff',
    description: 'Handle customer support requests, booking enquiries, and resident queries.',
    isSystem: true,
    permissions: {
      enquiries: ['view', 'edit', 'manage'],
      businesses: ['view'],
      users: ['view'],
    },
  },
];

export type ConsoleTabId =
  | 'overview'
  | 'businesses'
  | 'enquiries'
  | 'users'
  | 'staff'
  | 'applications'
  | 'team_about'
  | 'page_builder'
  | 'editorial'
  | 'moderation'
  | 'partners'
  | 'notifications'
  | 'structure'
  | 'policies'
  | 'cms';

const LEVEL_SET = new Set<string>(ALL_PERMISSION_LEVELS);
const MODULE_SET = new Set<string>(PERMISSION_MODULES.map((m) => m.key));

export function normalizePermissionMatrix(input?: PermissionMatrix | null): PermissionMatrix {
  const result: PermissionMatrix = {};
  if (!input) return result;
  for (const [mod, levels] of Object.entries(input)) {
    if (!MODULE_SET.has(mod) || !Array.isArray(levels)) continue;
    const deduped = Array.from(
      new Set(levels.filter((lvl): lvl is PermissionLevel => LEVEL_SET.has(lvl))),
    );
    if (deduped.length > 0) {
      result[mod as PermissionModule] = deduped;
    }
  }
  return result;
}

export function mergeRolePermissions(
  roles: StaffRoleDefinition[],
  selectedRoleIds: string[],
): PermissionMatrix {
  const merged: PermissionMatrix = {};
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  for (const roleId of selectedRoleIds) {
    const role = roleMap.get(roleId);
    if (!role) continue;
    for (const [mod, levels] of Object.entries(role.permissions)) {
      if (!MODULE_SET.has(mod) || !Array.isArray(levels)) continue;
      const mKey = mod as PermissionModule;
      const existing = new Set<PermissionLevel>(merged[mKey] ?? []);
      for (const lvl of levels) {
        if (LEVEL_SET.has(lvl)) existing.add(lvl);
      }
      if (existing.size > 0) {
        merged[mKey] = Array.from(existing);
      }
    }
  }
  return merged;
}

export function hasStaffPermission(
  params: {
    isSuperadmin?: boolean;
    membership?: StaffMembership | null;
  },
  module: PermissionModule,
  level: PermissionLevel = 'view',
): boolean {
  if (params.isSuperadmin) return true;
  const m = params.membership;
  if (!m || m.status !== 'active') return false;
  // Never grant non-superadmins access to staff governance
  if (module === 'staff' && level !== 'view') return false;

  const granted = m.permissions?.[module];
  if (!Array.isArray(granted) || granted.length === 0) return false;
  if (granted.includes('manage')) {
    return module !== 'staff' || level === 'view';
  }
  if (granted.includes(level)) return true;
  if (
    level === 'view' &&
    granted.some((l) => l === 'create' || l === 'edit' || l === 'publish' || l === 'approve' || l === 'delete')
  ) {
    return true;
  }
  return false;
}

export function isActiveStaffMember(
  membership: StaffMembership | null | undefined,
  isSuperadmin = false,
): boolean {
  if (isSuperadmin) return false;
  if (!membership || membership.status !== 'active') return false;
  return Object.values(membership.permissions ?? {}).some(
    (levels) => Array.isArray(levels) && levels.length > 0,
  );
}

export function getAuthorizedConsoleTabs(params: {
  isSuperadmin: boolean;
  membership?: StaffMembership | null;
}): ConsoleTabId[] {
  if (params.isSuperadmin) {
    return [
      'overview',
      'applications',
      'team_about',
      'page_builder',
      'businesses',
      'enquiries',
      'users',
      'staff',
      'editorial',
      'moderation',
      'partners',
      'notifications',
      'structure',
      'policies',
      'cms',
    ];
  }

  const m = params.membership;
  if (!m || m.status !== 'active') return [];

  const tabs: ConsoleTabId[] = ['overview'];
  if (hasStaffPermission({ membership: m }, 'businesses', 'view')) tabs.push('businesses');
  if (hasStaffPermission({ membership: m }, 'enquiries', 'view')) tabs.push('enquiries');
  if (hasStaffPermission({ membership: m }, 'users', 'view')) tabs.push('users');
  if (
    hasStaffPermission({ membership: m }, 'news', 'view') ||
    hasStaffPermission({ membership: m }, 'events', 'view')
  ) {
    tabs.push('editorial');
  }
  if (
    hasStaffPermission({ membership: m }, 'gallery', 'view') ||
    hasStaffPermission({ membership: m }, 'reviews', 'view')
  ) {
    tabs.push('moderation');
  }
  if (hasStaffPermission({ membership: m }, 'partners', 'view')) tabs.push('partners');
  if (
    hasStaffPermission({ membership: m }, 'categories', 'view') ||
    hasStaffPermission({ membership: m }, 'places', 'view') ||
    hasStaffPermission({ membership: m }, 'ads', 'view')
  ) {
    tabs.push('structure');
  }
  if (hasStaffPermission({ membership: m }, 'cms', 'view')) tabs.push('cms');
  return tabs;
}

export function searchCandidateUsersForStaff(
  users: UserProfile[],
  existingStaffUids: Set<string>,
  queryText: string,
): UserProfile[] {
  const q = queryText.trim().toLowerCase();
  return users
    .filter((u) => {
      if (isPrimaryOwnerEmail(u.email) || u.role === 'superadmin') return false;
      if (existingStaffUids.has(u.uid)) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    })
    .slice(0, 40);
}

export function filterStaffMemberships(
  staffList: StaffMembership[],
  queryText: string,
  statusFilter: 'all' | 'active' | 'suspended' = 'all',
): StaffMembership[] {
  const q = queryText.trim().toLowerCase();
  return staffList.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (!q) return true;
    const roleMatch =
      s.primaryRoleName.toLowerCase().includes(q) ||
      s.roleNames.some((r) => r.toLowerCase().includes(q));
    return (
      s.displayName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      roleMatch
    );
  });
}

export function formatPermissionSummary(permissions: PermissionMatrix): string[] {
  const items: string[] = [];
  for (const mod of PERMISSION_MODULES) {
    const levels = permissions[mod.key];
    if (Array.isArray(levels) && levels.length > 0) {
      items.push(`${mod.label}: ${levels.join(', ')}`);
    }
  }
  return items;
}

export function canAppointOrModifyStaff(params: {
  actorIsSuperadmin: boolean;
  actorUid: string;
  targetUid: string;
  targetEmail: string;
}): { allowed: boolean; reason?: string } {
  if (!params.actorIsSuperadmin) {
    return { allowed: false, reason: 'Only Superadmins can appoint or modify staff privileges.' };
  }
  if (isPrimaryOwnerEmail(params.targetEmail)) {
    return { allowed: false, reason: 'Primary Superadmin accounts cannot be reassigned as staff.' };
  }
  if (!params.targetUid.trim()) {
    return { allowed: false, reason: 'A valid registered user must be selected.' };
  }
  return { allowed: true };
}
