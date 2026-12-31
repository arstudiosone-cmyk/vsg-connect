import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import QRCode from 'qrcode';
import { InMemoryMfaPersistenceAdapter } from '../server/mfaFirestoreAdminAdapter.ts';
import {
  buildOtpAuthUri,
  decryptSecretAesGcm,
  encryptSecretAesGcm,
  generateTotpCode,
  generateTotpSecretBase32,
  getTotpStep,
  parseEncryptionKey,
  verifyTotpCode,
} from '../src/utils/totpEngine.ts';
import {
  hashRecoveryCodePbkdf2,
  verifyRecoveryCodePbkdf2,
} from '../src/utils/mfaSecurity.ts';
import { MfaService, MfaServiceError, type MfaCallerIdentity } from '../src/utils/mfaService.ts';

const REPO_ROOT = process.cwd();

function makeService() {
  const adapter = new InMemoryMfaPersistenceAdapter();
  const sessionSecret = new Uint8Array(crypto.randomBytes(32));
  const encryptionKey = new Uint8Array(crypto.randomBytes(32));
  const service = new MfaService(adapter, {
    sessionSecret,
    encryptionKey,
    mfaRequired: true,
    issuer: 'VSG Connect',
  });
  return { adapter, service, sessionSecret, encryptionKey };
}

function makeCaller(overrides?: Partial<MfaCallerIdentity>): MfaCallerIdentity {
  return {
    uid: 'owner-uid-1',
    email: 'arstudiosone@gmail.com',
    emailVerified: true,
    authTime: Math.floor(Date.now() / 1000) - 10,
    role: 'superadmin',
    ip: '203.0.113.10',
    userAgent: 'node-test',
    ...overrides,
  };
}

function extractSecretFromUri(uri: string): string {
  const parsed = new URL(uri);
  const secret = parsed.searchParams.get('secret');
  assert.ok(secret, 'otpauth URI must contain secret parameter');
  return secret;
}

test('Google Authenticator enrollment generates valid otpauth URI and scannable QR code', async () => {
  const { service, adapter } = makeService();
  const caller = makeCaller();
  const setup = await service.startEnrollment(caller, 1_700_000_000_000);

  assert.match(setup.otpAuthUri, /^otpauth:\/\/totp\//);
  const parsed = new URL(setup.otpAuthUri);
  assert.equal(parsed.searchParams.get('issuer'), 'VSG Connect');
  assert.equal(parsed.searchParams.get('algorithm'), 'SHA1');
  assert.equal(parsed.searchParams.get('digits'), '6');
  assert.equal(parsed.searchParams.get('period'), '30');
  assert.ok(setup.manualKey.replace(/\s+/g, '').length >= 26);

  // Secret stored in persistence layer must be encrypted, never plaintext
  const stored = await adapter.getMfaRecord(caller.uid);
  assert.ok(stored?.pendingSecretCiphertext);
  const plainSecret = extractSecretFromUri(setup.otpAuthUri);
  assert.equal(stored!.pendingSecretCiphertext!.includes(plainSecret), false);
  assert.match(stored!.pendingSecretCiphertext!, /^v1:/);

  // Local QR code generation succeeds with PNG data URL (zero external image services)
  const qrDataUrl = await QRCode.toDataURL(setup.otpAuthUri);
  assert.match(qrDataUrl, /^data:image\/png;base64,/);
});

test('AES-256-GCM encryption protects TOTP secrets with strict AAD binding and key checks', async () => {
  const key = parseEncryptionKey(crypto.randomBytes(32).toString('hex'));
  assert.ok(key);
  const wrongKey = new Uint8Array(crypto.randomBytes(32));
  const secret = generateTotpSecretBase32();

  const encrypted = await encryptSecretAesGcm(secret, key, 'uid-a:totp_secret');
  assert.equal(encrypted.includes(secret), false);
  assert.equal(await decryptSecretAesGcm(encrypted, key, 'uid-a:totp_secret'), secret);

  // Cross-user AAD swap must fail
  await assert.rejects(() => decryptSecretAesGcm(encrypted, key, 'uid-b:totp_secret'));
  // Wrong key must fail
  await assert.rejects(() => decryptSecretAesGcm(encrypted, wrongKey, 'uid-a:totp_secret'));
  // Malformed key rejected
  assert.equal(parseEncryptionKey('too-short'), null);
});

test('RFC 6238 TOTP verification accepts valid codes, rejects invalid codes, and blocks replay', () => {
  const secret = generateTotpSecretBase32();
  const baseMs = 1_700_000_000_000;
  const code = generateTotpCode(secret, baseMs);
  const uri = buildOtpAuthUri({ secretBase32: secret, accountLabel: 'admin@vsg.mv' });
  assert.ok(uri.startsWith('otpauth://totp/'));

  const ok = verifyTotpCode({ secretBase32: secret, code, timestampMs: baseMs });
  assert.equal(ok.valid, true);
  assert.equal(ok.matchedStep, getTotpStep(baseMs));

  // Replay of same code in same 30s step MUST fail
  const replay = verifyTotpCode({
    secretBase32: secret,
    code,
    timestampMs: baseMs + 5_000,
    lastVerifiedStep: ok.matchedStep,
  });
  assert.equal(replay.valid, false);
  assert.equal(replay.reason, 'replay');

  // Wrong code and bad format rejected
  const wrongCode = code === '000000' ? '111111' : '000000';
  assert.equal(verifyTotpCode({ secretBase32: secret, code: wrongCode, timestampMs: baseMs }).reason, 'invalid_code');
  assert.equal(verifyTotpCode({ secretBase32: secret, code: '12ab56', timestampMs: baseMs }).reason, 'invalid_format');
  assert.equal(verifyTotpCode({ secretBase32: secret, code: '12345', timestampMs: baseMs }).reason, 'invalid_format');
});

test('enrollment confirmation, replay blocking, and MFA-pending session rejection work end-to-end', async () => {
  const { service, adapter } = makeService();
  const caller = makeCaller();
  const t0 = 1_700_000_000_000;

  const setup = await service.startEnrollment(caller, t0);
  const secret = extractSecretFromUri(setup.otpAuthUri);
  const enrollCode = generateTotpCode(secret, t0);

  const confirmed = await service.confirmEnrollment(caller, enrollCode, t0);
  assert.ok(confirmed.sessionToken);
  assert.equal(confirmed.recoveryCodes.length, 8);
  assert.equal(adapter.stampedClaims.get(caller.uid)?.authTime, caller.authTime);

  // Immediately replaying enrollment code in verifyTotp must be rejected
  await assert.rejects(
    () => service.verifyTotp(caller, enrollCode, t0 + 1000),
    (err: unknown) => err instanceof MfaServiceError && err.code === 'MFA_CODE_REPLAYED',
  );

  // Next 30s window code succeeds and mints a fresh session token (new jti)
  const t1 = t0 + 30_000;
  const nextCode = generateTotpCode(secret, t1);
  const verified = await service.verifyTotp(caller, nextCode, t1);
  assert.notEqual(verified.sessionToken, confirmed.sessionToken);

  // Valid session matches caller & auth_time
  assert.ok(await service.validateSessionToken(verified.sessionToken, caller, 'portal_session', t1 + 1000));
  // Missing / wrong auth_time (new primary login) MUST be rejected
  assert.equal(
    await service.validateSessionToken(
      verified.sessionToken,
      { ...caller, authTime: caller.authTime + 60 },
      'portal_session',
      t1 + 1000,
    ),
    null,
  );
  // Missing session token fails closed
  assert.equal(await service.validateSessionToken(null, caller, 'portal_session', t1 + 1000), null);
});

test('recovery codes are PBKDF2-SHA256 salted, single-use, and replace authenticator while revoking prior sessions', async () => {
  const { service, adapter } = makeService();
  const caller = makeCaller();
  const t0 = 1_700_000_000_000;

  const sampleHash = await hashRecoveryCodePbkdf2('ABCD-EFGH-JKLM');
  assert.match(sampleHash, /^pbkdf2_sha256\$/);
  assert.equal(await verifyRecoveryCodePbkdf2('ABCD-EFGH-JKLM', sampleHash), true);
  assert.equal(await verifyRecoveryCodePbkdf2('abcd efgh jklm', sampleHash), true);
  assert.equal(await verifyRecoveryCodePbkdf2('XXXX-YYYY-ZZZZ', sampleHash), false);

  const setup = await service.startEnrollment(caller, t0);
  const oldSecret = extractSecretFromUri(setup.otpAuthUri);
  const confirmed = await service.confirmEnrollment(caller, generateTotpCode(oldSecret, t0), t0);

  // Stored hashes never contain plaintext codes
  const rec = await adapter.getRecoveryRecord(caller.uid);
  assert.ok(rec);
  for (const plain of confirmed.recoveryCodes) {
    assert.equal(rec!.codes.some((c) => c.hash.includes(plain)), false);
  }

  // First use of recovery code yields recovery-only token (NOT a portal_session!)
  const usedCode = confirmed.recoveryCodes[0]!;
  const recRes = await service.verifyRecoveryCode(caller, usedCode, t0 + 5_000);
  assert.equal(recRes.remainingRecoveryCodes, 7);
  assert.equal(
    await service.validateSessionToken(recRes.recoveryToken, caller, 'portal_session', t0 + 6_000),
    null,
    'Recovery token must never grant privileged portal session access',
  );

  // Reusing the same recovery code fails
  await assert.rejects(
    () => service.verifyRecoveryCode(caller, usedCode, t0 + 7_000),
    (err: unknown) => err instanceof MfaServiceError && err.code === 'INVALID_RECOVERY_CODE',
  );

  // Replace authenticator using recovery token -> revokes old session AND rotates secret + recovery codes
  const replaceSetup = await service.startAuthenticatorReplacement(
    caller,
    { recoveryToken: recRes.recoveryToken },
    t0 + 10_000,
  );
  const newSecret = extractSecretFromUri(replaceSetup.otpAuthUri);
  assert.notEqual(newSecret, oldSecret);

  const replaced = await service.confirmAuthenticatorReplacement(
    caller,
    generateTotpCode(newSecret, t0 + 10_000),
    { recoveryToken: recRes.recoveryToken },
    t0 + 10_000,
  );
  assert.equal(replaced.remainingRecoveryCodes, 8);

  // Old session token is invalidated (both revocation cutoff and mfaVersion bump)
  assert.equal(
    await service.validateSessionToken(confirmed.sessionToken, caller, 'portal_session', t0 + 12_000),
    null,
  );
  // New session token works
  assert.ok(
    await service.validateSessionToken(replaced.sessionToken, caller, 'portal_session', t0 + 12_000),
  );
  // Used recovery token cannot start another replacement
  await assert.rejects(
    () =>
      service.startAuthenticatorReplacement(
        caller,
        { recoveryToken: recRes.recoveryToken },
        t0 + 15_000,
      ),
    (err: unknown) => err instanceof MfaServiceError && err.code === 'MFA_REAUTH_REQUIRED',
  );

  const auditEvents = (await service.listAuditLogs(20)).map((e) => e.event);
  assert.ok(auditEvents.includes('mfa_enroll_confirmed'));
  assert.ok(auditEvents.includes('mfa_recovery_used'));
  assert.ok(auditEvents.includes('mfa_replace_confirmed'));
});

test('persistent per-user rate limiting locks out brute-force attempts across service instances', async () => {
  const { adapter, sessionSecret, encryptionKey } = makeService();
  const serviceA = new MfaService(adapter, { sessionSecret, encryptionKey, mfaRequired: true });
  const serviceB = new MfaService(adapter, { sessionSecret, encryptionKey, mfaRequired: true });
  const caller = makeCaller({ uid: 'brute-user' });
  const t0 = 1_700_000_000_000;

  const setup = await serviceA.startEnrollment(caller, t0);
  const secret = extractSecretFromUri(setup.otpAuthUri);
  await serviceA.confirmEnrollment(caller, generateTotpCode(secret, t0), t0);

  // 5 invalid attempts split across serviceA and serviceB trigger lockout on the shared adapter
  const wrongCode = generateTotpCode(secret, t0 + 30_000) === '000000' ? '999999' : '000000';
  for (let i = 0; i < 5; i++) {
    const svc = i % 2 === 0 ? serviceA : serviceB;
    await assert.rejects(
      () => svc.verifyTotp(caller, wrongCode, t0 + 30_000 + i * 100),
      (err: unknown) => err instanceof MfaServiceError && err.code === 'MFA_INVALID_CODE',
    );
  }

  // 6th attempt even with VALID code is blocked by persistent lockout
  await assert.rejects(
    () => serviceB.verifyTotp(caller, generateTotpCode(secret, t0 + 30_000), t0 + 31_000),
    (err: unknown) =>
      err instanceof MfaServiceError &&
      err.code === 'MFA_RATE_LIMITED' &&
      err.status === 429 &&
      Boolean(err.retryAfterSeconds),
  );
});

test('secure logout persistently revokes session token and clears MFA claims', async () => {
  const { service, adapter } = makeService();
  const caller = makeCaller({ uid: 'logout-user' });
  const t0 = 1_700_000_000_000;

  const setup = await service.startEnrollment(caller, t0);
  const secret = extractSecretFromUri(setup.otpAuthUri);
  const confirmed = await service.confirmEnrollment(caller, generateTotpCode(secret, t0), t0);
  assert.ok(adapter.stampedClaims.has(caller.uid));

  await service.revokeSession(caller, confirmed.sessionToken, t0 + 2_000);
  assert.equal(adapter.stampedClaims.has(caller.uid), false);
  assert.equal(
    await service.validateSessionToken(confirmed.sessionToken, caller, 'portal_session', t0 + 3_000),
    null,
  );
});

test('Firestore rules enforce server MFA session claims and lock all independent MFA collections', () => {
  const rules = fs.readFileSync(path.join(REPO_ROOT, 'firestore.rules'), 'utf8');
  assert.match(rules, /function hasServerMfaSession\(\)/);
  assert.match(rules, /request\.auth\.token\.mfa_verified_until/);
  assert.match(rules, /request\.auth\.token\.mfa_auth_time == request\.auth\.token\.auth_time/);
  assert.match(rules, /function isAdmin\(\)\s*\{\s*return hasServerMfaSession\(\)/);
  assert.match(rules, /function hasActiveStaffMembership\(\)[\s\S]*hasServerMfaSession\(\)/);
  assert.match(rules, /match \/admins\/\{adminId\}[\s\S]*allow create, update, delete: if false;/);

  for (const col of [
    'user_mfa',
    'admin_recovery_codes',
    'revoked_sessions',
    'mfa_rate_limits',
    'mfa_audit_logs',
  ]) {
    const re = new RegExp(`match /${col}/\\{[^}]+\\}\\s*\\{\\s*allow read, write: if false;\\s*\\}`);
    assert.match(rules, re, `Collection ${col} must deny all direct browser access`);
  }
});

test('Cloudflare Pages Functions expose all required backend API routes and src/ has zero Firebase MFA dependencies', () => {
  const cfHandler = fs.readFileSync(
    path.join(REPO_ROOT, 'functions', 'api', '[[path]].ts'),
    'utf8',
  );
  const requiredRoutes = [
    '/api/health',
    '/api/auth/verify-session',
    '/api/auth/portal-access',
    '/api/auth/logout',
    '/api/mfa/status',
    '/api/mfa/enroll/start',
    '/api/mfa/enroll/confirm',
    '/api/mfa/verify',
    '/api/mfa/recovery/verify',
    '/api/mfa/recovery/regenerate',
    '/api/mfa/replace/start',
    '/api/mfa/replace/confirm',
    '/api/admin/session',
    '/api/admin/security/audit-logs',
    '/api/admin/notifications/status',
    '/api/admin/notifications/send',
  ];
  for (const route of requiredRoutes) {
    assert.ok(cfHandler.includes(`'${route}'`), `Missing Cloudflare Pages route: ${route}`);
  }
  assert.ok(
    fs.existsSync(path.join(REPO_ROOT, 'functions', 'api', 'turnstile', 'verify.ts')),
    'Turnstile Cloudflare Pages Function must exist',
  );

  // Confirm Firebase Identity Platform MFA SDK APIs are completely removed from src/
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  for (const file of walk(path.join(REPO_ROOT, 'src'))) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(content.includes('TotpMultiFactorGenerator'), false, `${file} must not reference TotpMultiFactorGenerator`);
    assert.equal(content.includes('getMultiFactorResolver'), false, `${file} must not reference getMultiFactorResolver`);
    assert.equal(/\bmultiFactor\s*\(/.test(content), false, `${file} must not call Firebase multiFactor()`);
  }
});
