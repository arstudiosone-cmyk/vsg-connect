import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedPasskeyRole,
  isChallengeRecordUsable,
  PASSKEY_CHALLENGE_TTL_MS,
  resolveWebAuthnOriginConfig,
  sanitizePasskeyLabel,
  toPublicPasskeySummary,
  type PasskeyChallengeRecord,
  type PasskeyCredentialRecord,
} from '../src/utils/passkeySecurity.ts';

test('isAllowedPasskeyRole permits only superadmin and staff', () => {
  assert.equal(isAllowedPasskeyRole('superadmin'), true);
  assert.equal(isAllowedPasskeyRole('staff'), true);
  assert.equal(isAllowedPasskeyRole('business'), false);
  assert.equal(isAllowedPasskeyRole('resident'), false);
});

test('sanitizePasskeyLabel strips control characters and falls back cleanly', () => {
  assert.equal(sanitizePasskeyLabel(''), 'Google / Device Passkey');
  assert.equal(sanitizePasskeyLabel('   '), 'Google / Device Passkey');
  assert.equal(sanitizePasskeyLabel('My <Pixel>\nPasskey'), 'My PixelPasskey');
  assert.equal(sanitizePasskeyLabel('x'.repeat(100)).length, 64);
});

test('toPublicPasskeySummary never exposes publicKeyB64 or internal fields', () => {
  const full: PasskeyCredentialRecord = {
    id: 'cred_abc12345',
    uid: 'user_1',
    email: 'admin@example.com',
    label: 'Google Password Manager',
    publicKeyB64: 'SECRET_PUBLIC_KEY_BYTES',
    counter: 4,
    transports: ['internal', 'hybrid'],
    deviceType: 'multiDevice',
    backedUp: true,
    aaguid: '00000000-0000-0000-0000-000000000000',
    createdAtMs: 1_700_000_000_000,
    lastUsedAtMs: 1_700_000_010_000,
  };
  const summary = toPublicPasskeySummary(full);
  assert.deepEqual(Object.keys(summary).sort(), [
    'backedUp',
    'createdAtMs',
    'deviceType',
    'id',
    'label',
    'lastUsedAtMs',
  ]);
  assert.equal('publicKeyB64' in summary, false);
  assert.equal('counter' in summary, false);
  assert.equal('uid' in summary, false);
});

test('isChallengeRecordUsable rejects expired, consumed, or wrong-purpose challenges', () => {
  const now = 1_700_000_000_000;
  const base: PasskeyChallengeRecord = {
    challengeId: 'ch_1',
    challenge: 'random-challenge',
    purpose: 'authenticate',
    uid: null,
    email: null,
    rpID: 'vsg-connect.pages.dev',
    expectedOrigin: 'https://vsg-connect.pages.dev',
    createdAtMs: now,
    expiresAtMs: now + PASSKEY_CHALLENGE_TTL_MS,
    consumedAtMs: null,
  };

  assert.equal(isChallengeRecordUsable(base, 'authenticate', now + 1000), true);
  assert.equal(isChallengeRecordUsable(base, 'register', now + 1000), false);
  assert.equal(isChallengeRecordUsable({ ...base, consumedAtMs: now + 500 }, 'authenticate', now + 1000), false);
  assert.equal(isChallengeRecordUsable(base, 'authenticate', now + PASSKEY_CHALLENGE_TTL_MS), false);
  assert.equal(isChallengeRecordUsable(null, 'authenticate', now), false);
});

test('resolveWebAuthnOriginConfig handles HTTPS, localhost, RP ID matching, and rejects unsafe origins', () => {
  const prod = resolveWebAuthnOriginConfig({
    origin: 'https://vsg-connect.pages.dev',
    appUrl: 'https://vsg-connect.pages.dev',
    configuredRpId: 'vsg-connect.pages.dev',
  });
  assert.equal(prod.rpID, 'vsg-connect.pages.dev');
  assert.deepEqual(prod.expectedOrigins, ['https://vsg-connect.pages.dev']);
  assert.equal(prod.primaryOrigin, 'https://vsg-connect.pages.dev');

  const local = resolveWebAuthnOriginConfig({
    origin: 'http://localhost:3000',
    host: 'localhost:3000',
  });
  assert.equal(local.rpID, 'localhost');
  assert.equal(local.primaryOrigin, 'http://localhost:3000');

  const unsafe = resolveWebAuthnOriginConfig({
    origin: 'http://evil.example.com',
    appUrl: 'https://vsg-connect.pages.dev',
    configuredOrigins: 'https://*.evil.com,null,http://insecure.example.com',
  });
  assert.equal(unsafe.expectedOrigins.includes('http://evil.example.com'), false);
  assert.equal(unsafe.expectedOrigins.includes('http://insecure.example.com'), false);
  assert.equal(unsafe.expectedOrigins.includes('https://vsg-connect.pages.dev'), true);
});
