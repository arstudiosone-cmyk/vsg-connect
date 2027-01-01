import { DEFAULT_PAGE_CONFIGURATIONS } from '../data/goidhooAuthentic';
import type {
  PageId,
  PageSectionConfig,
  TeamApplication,
  TeamApplicationStatus,
  TeamMember,
  TeamMemberSocialLinks,
} from '../types/vsg';
import { sanitizeExternalUrl } from './vsgLogic';

export const JOIN_AREAS_OF_INTEREST = [
  'Content Writing',
  'Photography',
  'Videography',
  'Social Media Management',
  'Community Engagement',
  'Website / App Management',
  'Business Listings & Support',
  'Event Coverage',
  'Design & Branding',
  'Research & Documentation',
  'Other',
] as const;

export const TEAM_APPLICATION_STATUS_OPTIONS: Array<{
  value: TeamApplicationStatus;
  label: string;
}> = [
  { value: 'new', label: 'New' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Rejected' },
];

export const JOIN_VOLUNTARY_TERMS_LABEL =
  'I understand that Visit Shaviyani Goidhoo is currently a voluntary initiative and team members do not receive a salary at this stage.';

export const JOIN_ACCURACY_LABEL =
  'I confirm that the information I have provided is accurate.';

export const JOIN_SUCCESS_MESSAGE =
  'Thank you for your interest in joining Visit Shaviyani Goidhoo. Our team will review your submission and reach out if there is a suitable opportunity.';

const SAFE_MEDIA_DATA_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_MEDIA_DATA_LEN = 260000;

export function sanitizeMediaImageUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_MEDIA_DATA_LEN) return null;
  if (SAFE_MEDIA_DATA_RE.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

export interface TeamApplicationFormInput {
  fullName: string;
  contactNumber: string;
  email?: string;
  livingInGoidhoo: boolean | null;
  areasOfInterest: string[];
  reasonToJoin: string;
  skillsExperience: string;
  availability?: string;
  portfolioUrl?: string;
  acceptedVoluntaryTerms: boolean;
  confirmedAccuracy: boolean;
}

export interface NormalizedTeamApplicationPayload {
  fullName: string;
  contactNumber: string;
  email: string;
  livingInGoidhoo: boolean;
  areasOfInterest: string[];
  reasonToJoin: string;
  skillsExperience: string;
  availability: string;
  portfolioUrl: string;
  acceptedVoluntaryTerms: true;
  confirmedAccuracy: true;
  status: 'new';
}

export function validateTeamApplicationInput(input: TeamApplicationFormInput): {
  valid: boolean;
  errors: string[];
  normalized?: NormalizedTeamApplicationPayload;
} {
  const errors: string[] = [];
  const fullName = input.fullName.trim();
  const contactNumber = input.contactNumber.trim();
  const email = (input.email ?? '').trim();
  const reasonToJoin = input.reasonToJoin.trim();
  const skillsExperience = input.skillsExperience.trim();
  const availability = (input.availability ?? '').trim();
  const rawPortfolio = (input.portfolioUrl ?? '').trim();

  if (fullName.length < 2 || fullName.length > 120) {
    errors.push('Full Name must be between 2 and 120 characters.');
  }

  const contactDigits = contactNumber.replace(/[^\d]/g, '');
  if (contactNumber.length < 6 || contactNumber.length > 40 || contactDigits.length < 6) {
    errors.push('Please enter a valid Contact Number / WhatsApp (at least 6 digits).');
  }

  if (email.length > 0) {
    if (email.length > 180 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push('Please enter a valid email address or leave Email optional.');
    }
  }

  if (input.livingInGoidhoo !== true && input.livingInGoidhoo !== false) {
    errors.push('Please indicate whether you are currently living in Shaviyani Goidhoo.');
  }

  const uniqueAreas = Array.from(
    new Set(
      (input.areasOfInterest ?? [])
        .map((a) => a.trim())
        .filter((a) => a.length > 0 && a.length <= 80),
    ),
  ).slice(0, 11);

  if (uniqueAreas.length === 0) {
    errors.push('Please select at least one Area of Interest.');
  }

  if (reasonToJoin.length < 10 || reasonToJoin.length > 1500) {
    errors.push('Please tell us why you want to join (10 to 1,500 characters).');
  }

  if (skillsExperience.length < 5 || skillsExperience.length > 1500) {
    errors.push('Please share your skills or experience (5 to 1,500 characters).');
  }

  if (availability.length > 200) {
    errors.push('Availability note must be 200 characters or fewer.');
  }

  let portfolioUrl = '';
  if (rawPortfolio.length > 0) {
    const safeUrl = sanitizeExternalUrl(rawPortfolio);
    if (!safeUrl || safeUrl.startsWith('/') || safeUrl.length > 500) {
      errors.push('Portfolio or social profile link must start with https:// or http://.');
    } else {
      portfolioUrl = safeUrl;
    }
  }

  if (!input.acceptedVoluntaryTerms) {
    errors.push('You must acknowledge that Visit Shaviyani Goidhoo is currently a voluntary initiative.');
  }

  if (!input.confirmedAccuracy) {
    errors.push('Please confirm that the information you have provided is accurate.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      fullName,
      contactNumber,
      email,
      livingInGoidhoo: Boolean(input.livingInGoidhoo),
      areasOfInterest: uniqueAreas,
      reasonToJoin,
      skillsExperience,
      availability,
      portfolioUrl,
      acceptedVoluntaryTerms: true,
      confirmedAccuracy: true,
      status: 'new',
    },
  };
}

const COOLDOWN_STORAGE_KEY = 'vsg_team_application_cooldown_v1';
const IDENTICAL_COOLDOWN_MS = 10 * 60 * 1000;
const ANY_SUBMIT_COOLDOWN_MS = 45 * 1000;

export function buildTeamApplicationFingerprint(fullName: string, contactNumber: string): string {
  const cleanName = fullName.trim().toLowerCase().replace(/\s+/g, ' ');
  const digits = contactNumber.replace(/[^\d+]/g, '').toLowerCase();
  return `${cleanName}|${digits}`;
}

export function checkApplicationCooldown(
  fingerprint: string,
  nowMs = Date.now(),
  storage?: Pick<Storage, 'getItem'> | null,
): { allowed: boolean; remainingSeconds: number; reason?: string } {
  if (!storage) return { allowed: true, remainingSeconds: 0 };
  try {
    const raw = storage.getItem(COOLDOWN_STORAGE_KEY);
    if (!raw) return { allowed: true, remainingSeconds: 0 };
    const parsed = JSON.parse(raw) as { lastAt?: number; fingerprint?: string };
    const lastAt = Number(parsed?.lastAt ?? 0);
    if (!Number.isFinite(lastAt) || lastAt <= 0 || nowMs < lastAt) {
      return { allowed: true, remainingSeconds: 0 };
    }
    const elapsed = nowMs - lastAt;
    if (parsed.fingerprint === fingerprint && elapsed < IDENTICAL_COOLDOWN_MS) {
      return {
        allowed: false,
        remainingSeconds: Math.ceil((IDENTICAL_COOLDOWN_MS - elapsed) / 1000),
        reason:
          'An application with these details was recently submitted from this browser. Please wait a few minutes before submitting again.',
      };
    }
    if (elapsed < ANY_SUBMIT_COOLDOWN_MS) {
      return {
        allowed: false,
        remainingSeconds: Math.ceil((ANY_SUBMIT_COOLDOWN_MS - elapsed) / 1000),
        reason: 'Please wait a few seconds before sending another application.',
      };
    }
    return { allowed: true, remainingSeconds: 0 };
  } catch {
    return { allowed: true, remainingSeconds: 0 };
  }
}

export function recordApplicationCooldown(
  fingerprint: string,
  nowMs = Date.now(),
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(
      COOLDOWN_STORAGE_KEY,
      JSON.stringify({ fingerprint, lastAt: nowMs }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function filterTeamApplications(
  applications: TeamApplication[],
  options: {
    query?: string;
    status?: TeamApplicationStatus | 'all';
    interest?: string;
  },
): TeamApplication[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const status = options.status ?? 'all';
  const interest = (options.interest ?? 'all').trim();

  return applications.filter((app) => {
    if (status !== 'all' && app.status !== status) return false;
    if (interest !== 'all' && !app.areasOfInterest.includes(interest)) return false;
    if (!q) return true;
    const haystack = [
      app.fullName,
      app.contactNumber,
      app.email ?? '',
      app.reasonToJoin,
      app.skillsExperience,
      ...app.areasOfInterest,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

// ── Team Profiles Logic ───────────────────────────────────────────────────

export function getVisibleTeamMembers(
  members: TeamMember[],
  includeUnpublished = false,
): TeamMember[] {
  return [...members]
    .filter((m) => includeUnpublished || m.isPublished)
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function reorderTeamMembers(
  list: TeamMember[],
  fromIndex: number,
  toIndex: number,
): TeamMember[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((member, idx) => ({ ...member, displayOrder: idx }));
}

const SOCIAL_BASE_URLS: Partial<Record<keyof TeamMemberSocialLinks, string>> = {
  facebook: 'https://facebook.com/',
  instagram: 'https://instagram.com/',
  twitter: 'https://x.com/',
  tiktok: 'https://www.tiktok.com/@',
  linkedin: 'https://www.linkedin.com/in/',
};

const HANDLE_PATTERN = /^[a-zA-Z0-9._-]{2,64}$/;

export function formatSocialHandleLink(
  platform: keyof TeamMemberSocialLinks,
  raw?: string | null,
): { url: string; handle: string } | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.length > 300) return null;

  // Reject unsafe schemes immediately
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return null;
  }

  // Case 1: Full URL
  if (/^https?:\/\//i.test(trimmed)) {
    const safe = sanitizeExternalUrl(trimmed);
    if (!safe || safe.startsWith('/')) return null;
    try {
      const parsed = new URL(safe);
      const segs = parsed.pathname.split('/').filter(Boolean);
      const rawSeg = segs[segs.length - 1] ?? '';
      if (platform === 'website') {
        return { url: safe, handle: parsed.hostname.replace(/^www\./i, '') };
      }
      const cleanSeg = rawSeg.replace(/^@+/, '');
      const handle = cleanSeg ? `@${cleanSeg}` : parsed.hostname.replace(/^www\./i, '');
      return { url: safe, handle };
    } catch {
      return null;
    }
  }

  // Case 2: @handle or bare username (not for website)
  if (platform === 'website') return null;
  const cleanHandle = trimmed.replace(/^@+/, '');
  if (!HANDLE_PATTERN.test(cleanHandle)) return null;
  const base = SOCIAL_BASE_URLS[platform];
  if (!base) return null;
  return {
    url: `${base}${encodeURIComponent(cleanHandle)}`,
    handle: `@${cleanHandle}`,
  };
}

export function validateTeamMemberInput(input: {
  name: string;
  position: string;
  bio: string;
  responsibilities: string[];
  photoUrl?: string;
  socialLinks?: TeamMemberSocialLinks;
}): {
  valid: boolean;
  errors: string[];
  normalized?: {
    name: string;
    position: string;
    bio: string;
    responsibilities: string[];
    photoUrl: string;
    socialLinks: TeamMemberSocialLinks;
  };
} {
  const errors: string[] = [];
  const name = input.name.trim();
  const position = input.position.trim();
  const bio = input.bio.trim();

  if (name.length > 100) {
    errors.push('Member name must be 100 characters or fewer.');
  }
  if (position.length < 2 || position.length > 100) {
    errors.push('Role / position title must be between 2 and 100 characters.');
  }
  if (bio.length > 600) {
    errors.push('Bio must be 600 characters or fewer.');
  }

  let photoUrl = '';
  if (input.photoUrl && input.photoUrl.trim()) {
    const safe = sanitizeMediaImageUrl(input.photoUrl);
    if (!safe) {
      errors.push('Profile image must be a valid https:// URL or uploaded image file.');
    } else {
      photoUrl = safe;
    }
  }

  const socialLinks: TeamMemberSocialLinks = {};
  const socialKeys: (keyof TeamMemberSocialLinks)[] = [
    'facebook',
    'instagram',
    'twitter',
    'tiktok',
    'linkedin',
    'website',
  ];
  for (const key of socialKeys) {
    const raw = input.socialLinks?.[key]?.trim();
    if (raw) {
      const formatted = formatSocialHandleLink(key, raw);
      if (!formatted) {
        errors.push(
          key === 'website'
            ? 'Website link must start with https:// or http://.'
            : `Social handle (${key}) must be a valid @handle or https:// URL.`,
        );
      } else {
        socialLinks[key] = /^https?:\/\//i.test(raw) ? formatted.url : formatted.handle;
      }
    }
  }

  const responsibilities = (input.responsibilities ?? [])
    .map((r) => r.trim())
    .filter((r) => r.length > 0)
    .slice(0, 12)
    .map((r) => r.slice(0, 140));

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      name,
      position,
      bio,
      responsibilities,
      photoUrl,
      socialLinks,
    },
  };
}

// ── Page Order & Section Builder Logic ────────────────────────────────────

export function mergePageConfigurationWithDefaults(
  pageId: PageId,
  storedSections?: PageSectionConfig[] | null,
): PageSectionConfig[] {
  const defaults = DEFAULT_PAGE_CONFIGURATIONS[pageId].map((s, idx) => ({
    ...s,
    order: idx,
    blockOrder: s.blockOrder ? [...s.blockOrder] : undefined,
  }));

  if (!storedSections || storedSections.length === 0) {
    return defaults;
  }

  const defaultById = new Map(defaults.map((d) => [d.id, d]));
  const seenIds = new Set<string>();
  const merged: PageSectionConfig[] = [];

  const sortedStored = [...storedSections].sort((a, b) => a.order - b.order);

  for (const s of sortedStored) {
    if (!s || typeof s.id !== 'string' || !s.id.trim() || seenIds.has(s.id)) {
      continue;
    }
    const base = defaultById.get(s.id);
    if (base) {
      const filteredBlocks =
        Array.isArray(s.blockOrder) && s.blockOrder.length > 0
          ? s.blockOrder.filter((key) => !(base.id === 'home_island_profile' && key === 'map'))
          : [];
      merged.push({
        ...base,
        ...s,
        isCore: base.isCore,
        type: base.type,
        titleEn: s.titleEn?.trim() || base.titleEn,
        blockOrder: filteredBlocks.length > 0 ? filteredBlocks : base.blockOrder,
      });
      seenIds.add(s.id);
    } else if (s.type === 'custom_editorial') {
      merged.push({
        ...s,
        isCore: false,
        visible: Boolean(s.visible),
      });
      seenIds.add(s.id);
    }
  }

  for (const def of defaults) {
    if (!seenIds.has(def.id)) {
      merged.push(def);
    }
  }

  return merged.map((s, idx) => ({ ...s, order: idx }));
}

export function getOrderedSectionsForPage(
  sections: PageSectionConfig[],
  includeHidden = false,
): PageSectionConfig[] {
  return [...sections]
    .filter((s) => includeHidden || s.visible)
    .sort((a, b) => a.order - b.order);
}

export function reorderPageSections(
  sections: PageSectionConfig[],
  fromIndex: number,
  toIndex: number,
): PageSectionConfig[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= sections.length ||
    toIndex >= sections.length ||
    fromIndex === toIndex
  ) {
    return sections;
  }
  const next = [...sections];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((section, idx) => ({ ...section, order: idx }));
}

export function movePageSection(
  sections: PageSectionConfig[],
  sectionId: string,
  direction: 'up' | 'down',
): PageSectionConfig[] {
  const index = sections.findIndex((s) => s.id === sectionId);
  if (index === -1) return sections;
  const target = direction === 'up' ? index - 1 : index + 1;
  return reorderPageSections(sections, index, target);
}

export function togglePageSectionVisibility(
  sections: PageSectionConfig[],
  sectionId: string,
): PageSectionConfig[] {
  return sections.map((s) => (s.id === sectionId ? { ...s, visible: !s.visible } : s));
}

export function duplicatePageSection(
  sections: PageSectionConfig[],
  sectionId: string,
  uniqueSuffix?: string,
): PageSectionConfig[] {
  const index = sections.findIndex((s) => s.id === sectionId);
  if (index === -1) return sections;
  const source = sections[index];
  const suffix = (uniqueSuffix || `${Date.now().toString(36)}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const copy: PageSectionConfig = {
    id: `custom_${suffix}`.slice(0, 64),
    type: 'custom_editorial',
    isCore: false,
    titleEn: `${source.titleEn} (Copy)`.slice(0, 140),
    titleDv: source.titleDv ? `${source.titleDv} (ކޮޕީ)`.slice(0, 180) : '',
    subtitleEn: source.subtitleEn ?? '',
    subtitleDv: source.subtitleDv ?? '',
    bodyEn:
      source.bodyEn ||
      source.subtitleEn ||
      'Editable editorial block created from a section duplicate.',
    bodyDv: source.bodyDv ?? '',
    imageUrl: source.imageUrl ?? '',
    imageCredit: source.imageCredit ?? '',
    ctaLabelEn: source.ctaLabelEn ?? '',
    ctaLabelDv: source.ctaLabelDv ?? '',
    ctaTarget: source.ctaTarget ?? '',
    order: index + 1,
    visible: true,
  };
  const next = [...sections];
  next.splice(index + 1, 0, copy);
  return next.map((s, idx) => ({ ...s, order: idx }));
}

export function removePageSection(
  sections: PageSectionConfig[],
  sectionId: string,
): PageSectionConfig[] {
  const target = sections.find((s) => s.id === sectionId);
  if (!target || target.isCore) {
    return sections;
  }
  return sections
    .filter((s) => s.id !== sectionId)
    .map((s, idx) => ({ ...s, order: idx }));
}

export function addCustomPageSection(
  sections: PageSectionConfig[],
  input: {
    id?: string;
    titleEn: string;
    titleDv?: string;
    subtitleEn?: string;
    subtitleDv?: string;
    bodyEn: string;
    bodyDv?: string;
    imageUrl?: string;
    imageCredit?: string;
    ctaLabelEn?: string;
    ctaLabelDv?: string;
    ctaTarget?: string;
  },
): PageSectionConfig[] {
  const rawId =
    input.id || `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const newSection: PageSectionConfig = {
    id: safeId,
    type: 'custom_editorial',
    isCore: false,
    titleEn: input.titleEn.trim().slice(0, 140) || 'Custom Section',
    titleDv: (input.titleDv ?? '').trim().slice(0, 180),
    subtitleEn: (input.subtitleEn ?? '').trim().slice(0, 320),
    subtitleDv: (input.subtitleDv ?? '').trim().slice(0, 360),
    bodyEn: input.bodyEn.trim().slice(0, 3000),
    bodyDv: (input.bodyDv ?? '').trim().slice(0, 3600),
    imageUrl: sanitizeMediaImageUrl(input.imageUrl) ?? '',
    imageCredit: (input.imageCredit ?? '').trim().slice(0, 180),
    ctaLabelEn: (input.ctaLabelEn ?? '').trim().slice(0, 60),
    ctaLabelDv: (input.ctaLabelDv ?? '').trim().slice(0, 80),
    ctaTarget: (input.ctaTarget ?? '').trim().slice(0, 200),
    order: sections.length,
    visible: true,
  };
  return [...sections, newSection].map((s, idx) => ({ ...s, order: idx }));
}

export function moveSectionBlock(
  blockOrder: string[] | undefined,
  blockKey: string,
  direction: 'up' | 'down',
): string[] {
  if (!blockOrder || blockOrder.length < 2) return blockOrder ?? [];
  const index = blockOrder.indexOf(blockKey);
  if (index === -1) return blockOrder;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= blockOrder.length) return blockOrder;
  const next = [...blockOrder];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}
