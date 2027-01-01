import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTHENTIC_IMAGES,
  DEFAULT_SITE_CONFIG,
  VERIFIED_GOIDHOO_PLACES,
} from '../src/data/goidhooAuthentic';
import {
  formatSocialHandleLink,
  validateTeamMemberInput,
} from '../src/utils/aboutAndPageBuilder';

test('All authentic Sh. Goidhoo images are unique across hero, about, landmarks, and timeline', () => {
  const used: Array<{ slot: string; url: string }> = [
    { slot: 'home.heroImageUrl', url: DEFAULT_SITE_CONFIG.home.heroImageUrl },
    { slot: 'about.aboutHeroImageUrl', url: DEFAULT_SITE_CONFIG.about.aboutHeroImageUrl ?? '' },
    { slot: 'about.storyImageUrl', url: DEFAULT_SITE_CONFIG.about.storyImageUrl ?? '' },
    { slot: 'islandProfile.history', url: AUTHENTIC_IMAGES.palmCanopy },
    { slot: 'islandProfile.tourism', url: AUTHENTIC_IMAGES.beachJoali },
    ...VERIFIED_GOIDHOO_PLACES.map((p) => ({ slot: `place:${p.id}`, url: p.imageUrl ?? '' })),
    ...(DEFAULT_SITE_CONFIG.about.timelineMilestones ?? []).map((m) => ({
      slot: `milestone:${m.id}`,
      url: m.imageUrl ?? '',
    })),
  ];

  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const item of used) {
    assert.ok(item.url, `Expected non-empty image for ${item.slot}`);
    const existing = seen.get(item.url);
    if (existing) {
      duplicates.push(`${item.slot} duplicates ${existing}`);
    } else {
      seen.set(item.url, item.slot);
    }
  }

  assert.deepEqual(duplicates, []);
  assert.equal(seen.size, Object.keys(AUTHENTIC_IMAGES).length);
});

test('formatSocialHandleLink supports @handles, bare handles, and https URLs while blocking unsafe schemes', () => {
  assert.deepEqual(formatSocialHandleLink('instagram', '@goidhoo_life'), {
    url: 'https://instagram.com/goidhoo_life',
    handle: '@goidhoo_life',
  });
  assert.deepEqual(formatSocialHandleLink('twitter', 'sh_goidhoo'), {
    url: 'https://x.com/sh_goidhoo',
    handle: '@sh_goidhoo',
  });
  assert.deepEqual(formatSocialHandleLink('tiktok', '@visitgoidhoo'), {
    url: 'https://www.tiktok.com/@visitgoidhoo',
    handle: '@visitgoidhoo',
  });
  assert.deepEqual(
    formatSocialHandleLink('facebook', 'https://facebook.com/visitshaviyanigoidhoo'),
    {
      url: 'https://facebook.com/visitshaviyanigoidhoo',
      handle: '@visitshaviyanigoidhoo',
    },
  );
  assert.deepEqual(
    formatSocialHandleLink('website', 'https://vsg-connect.pages.dev'),
    {
      url: 'https://vsg-connect.pages.dev/',
      handle: 'vsg-connect.pages.dev',
    },
  );

  // Reject unsafe schemes and invalid handles
  assert.equal(formatSocialHandleLink('instagram', 'javascript:alert(1)'), null);
  assert.equal(formatSocialHandleLink('website', 'data:text/html,<script>alert(1)</script>'), null);
  assert.equal(formatSocialHandleLink('website', '@not-a-url'), null);
  assert.equal(formatSocialHandleLink('twitter', 'bad handle with spaces!'), null);
});

test('validateTeamMemberInput normalizes @handles and full URLs across all 6 social fields', () => {
  const result = validateTeamMemberInput({
    name: 'Test Contributor',
    position: 'Photographer',
    bio: 'Island storyteller.',
    responsibilities: ['Photography'],
    socialLinks: {
      instagram: '@shgoidhoo',
      twitter: 'shgoidhoo',
      tiktok: '@shgoidhoo_mv',
      facebook: 'https://facebook.com/shgoidhoo',
      linkedin: 'shgoidhoo-mv',
      website: 'https://example.mv',
    },
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.normalized?.socialLinks, {
    instagram: '@shgoidhoo',
    twitter: '@shgoidhoo',
    tiktok: '@shgoidhoo_mv',
    facebook: 'https://facebook.com/shgoidhoo',
    linkedin: '@shgoidhoo-mv',
    website: 'https://example.mv/',
  });

  const invalid = validateTeamMemberInput({
    name: 'Test Contributor',
    position: 'Photographer',
    bio: 'Island storyteller.',
    responsibilities: [],
    socialLinks: {
      instagram: 'javascript:alert(1)',
    },
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 1);
});

test('Team heading matches requested People Behind Visit Shaviyani Goidhoo title', () => {
  assert.equal(
    DEFAULT_SITE_CONFIG.about.teamTitleEn,
    'The People Behind Visit Shaviyani Goidhoo',
  );
});
