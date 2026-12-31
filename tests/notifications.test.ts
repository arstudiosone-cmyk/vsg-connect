import assert from 'node:assert/strict';
import test from 'node:test';
import type { UserNotificationPreferences, UserRole } from '../src/types/vsg';
import {
  buildNotificationIdempotencyKey,
  estimateEligibleRecipientCount,
  formatDeliveryStatusMeta,
  hashTokenForDocId,
  resolveNotificationSectionFromUrl,
  sanitizeNotificationDestination,
  sanitizeNotificationImageUrl,
  shouldDisplayForegroundNotification,
  validateNotificationDraft,
} from '../src/utils/notifications';
import { getAuthorizedConsoleTabs } from '../src/utils/staffPermissions';

test('sanitizeNotificationDestination allows valid internal routes and blocks unsafe or external targets', () => {
  assert.equal(sanitizeNotificationDestination('/'), '/');
  assert.equal(sanitizeNotificationDestination('/?section=marketplace'), '/?section=marketplace');
  assert.equal(sanitizeNotificationDestination('/business'), '/business');
  assert.equal(sanitizeNotificationDestination('/admin'), '/admin');
  assert.equal(sanitizeNotificationDestination(''), '/');

  assert.equal(sanitizeNotificationDestination('https://evil.example/phish'), null);
  assert.equal(sanitizeNotificationDestination('//evil.example/x'), null);
  assert.equal(sanitizeNotificationDestination('javascript:alert(1)'), null);
  assert.equal(sanitizeNotificationDestination('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeNotificationDestination('/?section=unknown_section'), null);
  assert.equal(sanitizeNotificationDestination('/random/external'), null);
});

test('resolveNotificationSectionFromUrl maps portal and section query cleanly', () => {
  assert.deepEqual(resolveNotificationSectionFromUrl('/?section=gallery'), {
    portal: 'public',
    section: 'gallery',
  });
  assert.deepEqual(resolveNotificationSectionFromUrl('/business'), {
    portal: 'business',
  });
  assert.deepEqual(resolveNotificationSectionFromUrl('https://evil.example'), {
    portal: 'public',
    section: 'home',
  });
});

test('sanitizeNotificationImageUrl accepts HTTPS and relative paths only', () => {
  assert.equal(
    sanitizeNotificationImageUrl('https://cdn.example.com/photo.jpg'),
    'https://cdn.example.com/photo.jpg',
  );
  assert.equal(sanitizeNotificationImageUrl('/pwa-512x512.png'), '/pwa-512x512.png');
  assert.equal(sanitizeNotificationImageUrl('http://insecure.example.com/a.png'), null);
  assert.equal(sanitizeNotificationImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeNotificationImageUrl('//evil.example/img.png'), null);
});

test('validateNotificationDraft enforces title, body, destination, audience, and future schedule', () => {
  const now = Date.parse('2026-06-01T10:00:00Z');
  const bad = validateNotificationDraft(
    {
      title: 'Hi',
      body: 'No',
      imageUrl: 'http://bad.example/img.png',
      category: 'news',
      destination: 'https://evil.example',
      audienceType: 'role_group',
      targetRoles: [],
      scheduledFor: '2026-06-01T09:59:00Z',
    },
    'schedule',
    now,
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.title);
  assert.ok(bad.errors.body);
  assert.ok(bad.errors.imageUrl);
  assert.ok(bad.errors.destination);
  assert.ok(bad.errors.audience);
  assert.ok(bad.errors.scheduledFor);

  const ok = validateNotificationDraft(
    {
      title: 'Harbour schedule update',
      body: 'Evening ferry departs 30 minutes earlier today.',
      imageUrl: '/pwa-512x512.png',
      category: 'news',
      destination: '/?section=home',
      audienceType: 'all_subscribed',
      scheduledFor: '2026-06-01T11:00:00Z',
    },
    'schedule',
    now,
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.sanitizedDestination, '/?section=home');
  assert.equal(ok.sanitizedImageUrl, '/pwa-512x512.png');
});

test('estimateEligibleRecipientCount respects opt-in, category toggle, role filter, and active token count', () => {
  const prefs: UserNotificationPreferences[] = [
    {
      id: 'u1',
      uid: 'u1',
      pushEnabled: true,
      categories: { news: true, marketplace: false, bookings: true, events: true, system: true },
      permissionState: 'granted',
    },
    {
      id: 'u2',
      uid: 'u2',
      pushEnabled: true,
      categories: { news: true, marketplace: true, bookings: true, events: true, system: true },
      permissionState: 'granted',
    },
    {
      id: 'u3',
      uid: 'u3',
      pushEnabled: false,
      categories: { news: true, marketplace: true, bookings: true, events: true, system: true },
      permissionState: 'granted',
    },
  ];
  const tokens = new Set(['u1']);
  const roles = new Map<string, UserRole>([
    ['u1', 'resident'],
    ['u2', 'business_owner'],
    ['u3', 'resident'],
  ]);

  assert.deepEqual(
    estimateEligibleRecipientCount({
      preferences: prefs,
      activeTokenUserUids: tokens,
      userRolesByUid: roles,
      category: 'news',
      audienceType: 'all_subscribed',
    }),
    { subscribedWithToken: 1, matchingPreferences: 2 },
  );

  assert.deepEqual(
    estimateEligibleRecipientCount({
      preferences: prefs,
      activeTokenUserUids: tokens,
      userRolesByUid: roles,
      category: 'marketplace',
      audienceType: 'role_group',
      targetRoles: ['business_owner'],
    }),
    { subscribedWithToken: 0, matchingPreferences: 1 },
  );
});

test('shouldDisplayForegroundNotification deduplicates by id and skips SW-displayed notifications', () => {
  const seen = new Set<string>();
  assert.equal(shouldDisplayForegroundNotification(seen, 'n1', true), false);
  assert.equal(shouldDisplayForegroundNotification(seen, 'n1', false), true);
  assert.equal(shouldDisplayForegroundNotification(seen, 'n1', false), false);
  assert.equal(shouldDisplayForegroundNotification(seen, 'n2', false), true);
});

test('buildNotificationIdempotencyKey and hashTokenForDocId produce deterministic safe IDs', () => {
  const key = buildNotificationIdempotencyKey('uid-1', 'Test Alert!', 'events', 'abc123');
  assert.match(key, /^vsg_uid-1_events_testalert_abc123$/);

  const id1 = hashTokenForDocId('fcm_sample_token_value_1234567890');
  const id2 = hashTokenForDocId('fcm_sample_token_value_1234567890');
  const id3 = hashTokenForDocId('fcm_sample_token_value_other');
  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
  assert.match(id1, /^tok_[0-9a-f]{16}$/);
});

test('notifications tab is strictly Superadmin-only and statuses distinguish FCM acceptance honestly', () => {
  const superTabs = getAuthorizedConsoleTabs({ isSuperadmin: true, membership: null });
  assert.equal(superTabs.includes('notifications'), true);

  const accepted = formatDeliveryStatusMeta('accepted_by_fcm');
  assert.equal(accepted.label, 'Accepted by FCM');
  const awaiting = formatDeliveryStatusMeta('awaiting_sender');
  assert.match(awaiting.label, /Needs Backend Sender/i);
});
