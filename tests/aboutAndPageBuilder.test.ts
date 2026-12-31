import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PAGE_CONFIGURATIONS, DEFAULT_TEAM_MEMBERS } from '../src/data/goidhooAuthentic';
import type { TeamApplication } from '../src/types/vsg';
import {
  addCustomPageSection,
  buildTeamApplicationFingerprint,
  checkApplicationCooldown,
  duplicatePageSection,
  filterTeamApplications,
  getOrderedSectionsForPage,
  getVisibleTeamMembers,
  JOIN_AREAS_OF_INTEREST,
  mergePageConfigurationWithDefaults,
  movePageSection,
  moveSectionBlock,
  recordApplicationCooldown,
  removePageSection,
  reorderPageSections,
  reorderTeamMembers,
  sanitizeMediaImageUrl,
  togglePageSectionVisibility,
  validateTeamApplicationInput,
  validateTeamMemberInput,
} from '../src/utils/aboutAndPageBuilder';

test('About default section order excludes removed Milestones timeline and Island Guide', () => {
  const about = getOrderedSectionsForPage(DEFAULT_PAGE_CONFIGURATIONS.about);
  assert.deepEqual(
    about.map((s) => s.type),
    [
      'about_intro',
      'about_story',
      'about_mission_vision',
      'about_focus_areas',
      'about_team',
      'about_voluntary',
      'about_join_team',
    ],
  );

  // Older saved about configs with timeline/island guide/map are stripped cleanly
  const legacyAbout = [
    ...DEFAULT_PAGE_CONFIGURATIONS.about,
    {
      id: 'about_timeline',
      type: 'about_timeline' as const,
      isCore: true,
      titleEn: 'Our Journey / Timeline',
      order: 4,
      visible: true,
    },
    {
      id: 'about_island_guide',
      type: 'about_island_guide' as const,
      isCore: true,
      titleEn: 'Shaviyani Goidhoo Profile & Landmarks',
      order: 8,
      visible: true,
      blockOrder: ['facts', 'history_tourism', 'map', 'landmarks'],
    },
  ];
  const merged = mergePageConfigurationWithDefaults('about', legacyAbout);
  assert.equal(merged.some((s) => s.type === 'about_timeline'), false);
  assert.equal(merged.some((s) => s.type === 'about_island_guide'), false);
});

test('Home default sections end with Island Profile right before the footer and exclude Island Attractions', () => {
  const home = getOrderedSectionsForPage(DEFAULT_PAGE_CONFIGURATIONS.home);
  assert.equal(home[home.length - 1].type, 'home_island_profile');
  assert.equal(home[home.length - 1].visible, true);
  assert.deepEqual(home[home.length - 1].blockOrder, ['facts', 'history_tourism', 'landmarks']);
  assert.equal(home.some((s) => s.type === 'home_attractions'), false);
});

test('mergePageConfigurationWithDefaults replaces legacy home_attractions with home_island_profile and strips map block', () => {
  const legacySaved = [
    ...DEFAULT_PAGE_CONFIGURATIONS.home.filter((s) => s.type !== 'home_island_profile'),
    {
      id: 'home_attractions',
      type: 'home_attractions' as const,
      isCore: true,
      titleEn: 'Island Attractions',
      order: 5,
      visible: true,
    },
  ];
  const merged = mergePageConfigurationWithDefaults('home', legacySaved);
  assert.equal(merged.some((s) => s.type === 'home_attractions'), false);
  assert.equal(merged[merged.length - 1].type, 'home_island_profile');
  assert.equal(merged[merged.length - 1].order, merged.length - 1);

  const legacyWithMap = DEFAULT_PAGE_CONFIGURATIONS.home.map((s) =>
    s.id === 'home_island_profile'
      ? { ...s, blockOrder: ['facts', 'history_tourism', 'map', 'landmarks'] }
      : s,
  );
  const cleaned = mergePageConfigurationWithDefaults('home', legacyWithMap);
  assert.deepEqual(
    cleaned.find((s) => s.id === 'home_island_profile')?.blockOrder,
    ['facts', 'history_tourism', 'landmarks'],
  );
});

test('Page Builder operations: move, reorder, hide, duplicate, add custom, delete only non-core, and move blocks', () => {
  const base = mergePageConfigurationWithDefaults('home', null);
  const moved = movePageSection(base, 'home_island_profile', 'up');
  assert.equal(moved[moved.length - 2].id, 'home_island_profile');

  const toggled = togglePageSectionVisibility(moved, 'home_partners');
  assert.equal(toggled.find((s) => s.id === 'home_partners')?.visible, false);

  const reordered = reorderPageSections(toggled, 0, 2);
  assert.equal(reordered[2].id, 'home_important_notice');

  const duplicated = duplicatePageSection(reordered, 'home_hero', 'test1');
  assert.equal(duplicated.length, reordered.length + 1);
  assert.equal(duplicated.some((s) => s.id === 'custom_test1' && !s.isCore), true);

  // Attempting to delete a core section must keep it intact
  const blockedCoreDelete = removePageSection(duplicated, 'home_hero');
  assert.equal(blockedCoreDelete.length, duplicated.length);

  // Deleting custom/duplicated section succeeds
  const afterCustomDelete = removePageSection(blockedCoreDelete, 'custom_test1');
  assert.equal(afterCustomDelete.length, reordered.length);

  const withCustom = addCustomPageSection(afterCustomDelete, {
    titleEn: 'Seasonal Monsoon Guide',
    bodyEn: 'Practical tips for visiting Shaviyani Goidhoo during northeast monsoon.',
  });
  assert.equal(withCustom[withCustom.length - 1].type, 'custom_editorial');
  assert.equal(withCustom[withCustom.length - 1].titleEn, 'Seasonal Monsoon Guide');

  const swappedBlocks = moveSectionBlock(['newsroom', 'events'], 'events', 'up');
  assert.deepEqual(swappedBlocks, ['events', 'newsroom']);
});

test('Team members preserve empty-name placeholder roles without inventing names', () => {
  const visible = getVisibleTeamMembers(DEFAULT_TEAM_MEMBERS);
  assert.equal(visible.length, 4);
  assert.equal(visible[0].name, 'Abdulla Rilwan');
  assert.equal(visible[1].name, 'Mohamed Azzam');
  assert.equal(visible[2].name, '');
  assert.equal(visible[2].position, 'Marketing & PR');
  assert.equal(visible[3].name, '');
  assert.equal(visible[3].position, 'Manager');

  const validationOk = validateTeamMemberInput({
    name: '',
    position: 'Marketing & PR',
    bio: 'Community PR role',
    responsibilities: ['Storytelling'],
  });
  assert.equal(validationOk.valid, true);

  const reordered = reorderTeamMembers(visible, 0, 1);
  assert.equal(reordered[0].name, 'Mohamed Azzam');
  assert.equal(reordered[0].displayOrder, 0);
  assert.equal(reordered[1].name, 'Abdulla Rilwan');
  assert.equal(reordered[1].displayOrder, 1);
});

test('Join Our Team validation enforces required fields and voluntary acknowledgment', () => {
  const invalid = validateTeamApplicationInput({
    fullName: 'A',
    contactNumber: '12',
    email: 'not-an-email',
    livingInGoidhoo: null,
    areasOfInterest: [],
    reasonToJoin: 'short',
    skillsExperience: 'hi',
    acceptedVoluntaryTerms: false,
    confirmedAccuracy: false,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 7);

  const valid = validateTeamApplicationInput({
    fullName: 'Aishath Nadha',
    contactNumber: '+960 7771234',
    email: 'nadha@example.mv',
    livingInGoidhoo: true,
    areasOfInterest: [JOIN_AREAS_OF_INTEREST[1], JOIN_AREAS_OF_INTEREST[4]],
    reasonToJoin: 'I want to photograph Goidhoo culture and support island hospitality.',
    skillsExperience: '5 years of local community photography and storytelling.',
    availability: 'Weekends & evenings',
    portfolioUrl: 'https://instagram.com/example',
    acceptedVoluntaryTerms: true,
    confirmedAccuracy: true,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized?.status, 'new');
  assert.equal(valid.normalized?.livingInGoidhoo, true);
});

test('Join Our Team duplicate submission cooldown blocks rapid repeat submits', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  const fp = buildTeamApplicationFingerprint('Ali Hassan', '+960 777-8899');
  assert.equal(checkApplicationCooldown(fp, 100000, mockStorage).allowed, true);
  recordApplicationCooldown(fp, 100000, mockStorage);
  assert.equal(checkApplicationCooldown(fp, 105000, mockStorage).allowed, false);
  assert.equal(checkApplicationCooldown(fp, 100000 + 11 * 60 * 1000, mockStorage).allowed, true);
});

test('filterTeamApplications filters by name/contact, status, and area of interest', () => {
  const apps: TeamApplication[] = [
    {
      id: '1',
      fullName: 'Mariyam Shifa',
      contactNumber: '7770001',
      livingInGoidhoo: true,
      areasOfInterest: ['Photography', 'Content Writing'],
      reasonToJoin: 'Promote Goidhoo',
      skillsExperience: 'Photography',
      acceptedVoluntaryTerms: true,
      confirmedAccuracy: true,
      status: 'shortlisted',
    },
    {
      id: '2',
      fullName: 'Ibrahim Latheef',
      contactNumber: '9992222',
      livingInGoidhoo: false,
      areasOfInterest: ['Website / App Management'],
      reasonToJoin: 'Support island tech',
      skillsExperience: 'React & design',
      acceptedVoluntaryTerms: true,
      confirmedAccuracy: true,
      status: 'new',
    },
  ];
  assert.equal(filterTeamApplications(apps, { query: '7770001' }).length, 1);
  assert.equal(filterTeamApplications(apps, { status: 'new' }).length, 1);
  assert.equal(filterTeamApplications(apps, { interest: 'Photography' }).length, 1);
});

test('sanitizeMediaImageUrl rejects script/javascript/SVG URIs and allows https/raster images', () => {
  assert.equal(sanitizeMediaImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeMediaImageUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(sanitizeMediaImageUrl('https://example.com/photo.jpg'), 'https://example.com/photo.jpg');
  assert.equal(sanitizeMediaImageUrl('data:image/jpeg;base64,/9j/4AAQ'), 'data:image/jpeg;base64,/9j/4AAQ');
});
