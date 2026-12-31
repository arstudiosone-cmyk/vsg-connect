export interface PortalRouteConfig {
  adminPath: string;
  staffPath: string;
  isCustomAdminPath: boolean;
  isCustomStaffPath: boolean;
}

const SLUG_SEGMENT_RE = /^\/[a-z0-9][a-z0-9-_]{1,63}$/;

export function normalizePortalPath(raw: string | undefined | null, fallback: string): string {
  const trimmed = (raw ?? '').trim().toLowerCase();
  if (!trimmed) return fallback;
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const cleaned = withLeadingSlash.replace(/\/+$/, '');
  if (cleaned === '/' || cleaned === '/business' || !SLUG_SEGMENT_RE.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

function readViteEnvVar(key: string): string | undefined {
  const metaEnv =
    typeof import.meta !== 'undefined' && 'env' in import.meta
      ? (import.meta as { env?: Record<string, string | undefined> }).env
      : undefined;
  return metaEnv?.[key];
}

export function getPortalRouteConfig(overrides?: {
  adminBasePath?: string | null;
  staffBasePath?: string | null;
}): PortalRouteConfig {
  const rawAdmin =
    overrides && 'adminBasePath' in overrides
      ? overrides.adminBasePath
      : readViteEnvVar('VITE_ADMIN_BASE_PATH');
  const rawStaff =
    overrides && 'staffBasePath' in overrides
      ? overrides.staffBasePath
      : readViteEnvVar('VITE_STAFF_BASE_PATH');

  const adminPath = normalizePortalPath(rawAdmin, '/admin');
  const staffPath = normalizePortalPath(rawStaff, '/staff');
  const isCustomAdminPath = Boolean(rawAdmin && rawAdmin.trim() && adminPath !== '/admin');
  const isCustomStaffPath = Boolean(rawStaff && rawStaff.trim() && staffPath !== '/staff');

  return {
    adminPath,
    staffPath,
    isCustomAdminPath,
    isCustomStaffPath,
  };
}

function matchesPrefixPath(cleanPath: string, basePath: string): boolean {
  return cleanPath === basePath || cleanPath.startsWith(`${basePath}/`);
}

export function matchesAdminPath(
  cleanPath: string,
  config: PortalRouteConfig = getPortalRouteConfig(),
): boolean {
  if (matchesPrefixPath(cleanPath, config.adminPath)) return true;
  // When a rotated custom slug is configured via env var, do NOT accept predictable legacy paths
  if (config.isCustomAdminPath) return false;
  return matchesPrefixPath(cleanPath, '/admin') || matchesPrefixPath(cleanPath, '/superadmin');
}

export function matchesStaffPath(
  cleanPath: string,
  config: PortalRouteConfig = getPortalRouteConfig(),
): boolean {
  if (matchesPrefixPath(cleanPath, config.staffPath)) return true;
  if (config.isCustomStaffPath) return false;
  return matchesPrefixPath(cleanPath, '/staff');
}

export function matchesBusinessPath(cleanPath: string): boolean {
  return matchesPrefixPath(cleanPath, '/business');
}

function extractSubSegment(cleanPath: string, prefixes: string[]): string {
  for (const prefix of prefixes) {
    if (cleanPath === prefix) return '';
    if (cleanPath.startsWith(`${prefix}/`)) {
      return cleanPath.slice(prefix.length + 1).split('/')[0] ?? '';
    }
  }
  return '';
}

export type MappedAdminSubtab =
  | 'overview'
  | 'businesses'
  | 'enquiries'
  | 'users'
  | 'staff'
  | 'editorial'
  | 'moderation'
  | 'partners'
  | 'notifications'
  | 'structure'
  | 'policies'
  | 'cms';

export function resolveAdminSubtabFromPath(
  pathname: string,
  config: PortalRouteConfig = getPortalRouteConfig(),
): MappedAdminSubtab | null {
  const cleanPath = (pathname || '').replace(/\/+$/, '').toLowerCase();
  const prefixes = config.isCustomAdminPath
    ? [config.adminPath]
    : [config.adminPath, '/admin', '/superadmin'];
  const sub = extractSubSegment(cleanPath, prefixes);
  if (!sub || sub === 'dashboard' || sub === 'overview') return 'overview';
  if (sub === 'settings' || sub === 'cms') return 'cms';
  if (sub === 'users') return 'users';
  if (sub === 'security' || sub === 'staff') return 'staff';
  if (sub === 'content' || sub === 'editorial' || sub === 'news' || sub === 'events') return 'editorial';
  if (sub === 'businesses') return 'businesses';
  if (sub === 'enquiries' || sub === 'bookings') return 'enquiries';
  if (sub === 'moderation' || sub === 'gallery' || sub === 'reviews') return 'moderation';
  if (sub === 'partners') return 'partners';
  if (sub === 'notifications') return 'notifications';
  if (sub === 'structure') return 'structure';
  if (sub === 'policies') return 'policies';
  return 'overview';
}

export type MappedBusinessSubtab =
  | 'overview'
  | 'profile'
  | 'products'
  | 'enquiries'
  | 'reviews'
  | 'settings';

export function resolveBusinessSubtabFromPath(pathname: string): MappedBusinessSubtab | null {
  const cleanPath = (pathname || '').replace(/\/+$/, '').toLowerCase();
  if (!matchesBusinessPath(cleanPath)) return null;
  const sub = extractSubSegment(cleanPath, ['/business']);
  if (!sub || sub === 'dashboard' || sub === 'overview') return 'overview';
  if (sub === 'profile') return 'profile';
  if (sub === 'products' || sub === 'services') return 'products';
  if (sub === 'bookings' || sub === 'enquiries') return 'enquiries';
  if (sub === 'reviews') return 'reviews';
  if (sub === 'settings') return 'settings';
  return 'overview';
}

export function isPrivateOrProtectedPath(
  pathname: string,
  config: PortalRouteConfig = getPortalRouteConfig(),
): boolean {
  const cleanPath = (pathname || '').replace(/\/+$/, '').toLowerCase();
  return (
    matchesAdminPath(cleanPath, config) ||
    matchesStaffPath(cleanPath, config) ||
    matchesBusinessPath(cleanPath) ||
    matchesPrefixPath(cleanPath, '/profile')
  );
}
