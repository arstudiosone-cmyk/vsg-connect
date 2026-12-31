import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLocalDevelopmentHost,
  redactFirebaseConfigForDiagnostics,
  resolveAppCheckConfig,
  resolveFirebaseWebConfig,
  sanitizeFirestoreDatabaseId,
} from '../src/utils/firebaseConfig.ts';

const baseConfig = {
  projectId: 'vsg-connect',
  appId: '1:123456:web:abcdef',
  apiKey: 'fake-test-browser-key-placeholder',
  authDomain: 'vsg-connect.firebaseapp.com',
  firestoreDatabaseId: '',
  storageBucket: 'vsg-connect.firebasestorage.app',
  messagingSenderId: '123456',
  measurementId: 'G-TEST1234',
  recaptchaSiteKey: '',
};

test('resolveFirebaseWebConfig falls back to bundled applet config when env vars are empty', () => {
  const resolved = resolveFirebaseWebConfig(baseConfig, {
    VITE_FIREBASE_API_KEY: '   ',
    VITE_FIREBASE_PROJECT_ID: '',
  });
  assert.equal(resolved.projectId, 'vsg-connect');
  assert.equal(resolved.apiKey, 'fake-test-browser-key-placeholder');
  assert.equal(resolved.source, 'applet-config');
});

test('resolveFirebaseWebConfig applies explicit VITE_FIREBASE_* overrides safely', () => {
  const mixed = resolveFirebaseWebConfig(baseConfig, {
    VITE_FIREBASE_API_KEY: 'override-browser-key',
    VITE_FIREBASE_APP_CHECK_SITE_KEY: 'site-key-123',
  });
  assert.equal(mixed.apiKey, 'override-browser-key');
  assert.equal(mixed.projectId, 'vsg-connect');
  assert.equal(mixed.recaptchaSiteKey, 'site-key-123');
  assert.equal(mixed.source, 'mixed');

  const fullOverride = resolveFirebaseWebConfig(baseConfig, {
    VITE_FIREBASE_API_KEY: 'override-browser-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'custom.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'custom-project',
    VITE_FIREBASE_APP_ID: '1:999:web:xyz',
  });
  assert.equal(fullOverride.source, 'env-override');
  assert.equal(fullOverride.projectId, 'custom-project');
});

test('isLocalDevelopmentHost accepts only local loopback hostnames', () => {
  assert.equal(isLocalDevelopmentHost('localhost'), true);
  assert.equal(isLocalDevelopmentHost('127.0.0.1'), true);
  assert.equal(isLocalDevelopmentHost('[::1]'), true);
  assert.equal(isLocalDevelopmentHost('::1'), true);
  assert.equal(isLocalDevelopmentHost('app.localhost'), true);
  assert.equal(isLocalDevelopmentHost('vsg-connect.pages.dev'), false);
  assert.equal(isLocalDevelopmentHost('evil-localhost.example'), false);
  assert.equal(isLocalDevelopmentHost(''), false);
});

test('resolveAppCheckConfig enables debug mode only on local dev hosts and forbids it in production', () => {
  assert.deepEqual(
    resolveAppCheckConfig({
      siteKey: '',
      isProduction: false,
      hostname: 'localhost',
      debugTokenFlag: 'true',
    }),
    {
      enabled: false,
      siteKey: '',
      provider: 'none',
      allowDebugToken: false,
    },
  );

  // Production build never enables debug mode, even on localhost with flag set
  assert.deepEqual(
    resolveAppCheckConfig({
      siteKey: 'prod-site-key',
      isProduction: true,
      hostname: 'localhost',
      debugTokenFlag: 'true',
    }),
    {
      enabled: true,
      siteKey: 'prod-site-key',
      provider: 'recaptcha_enterprise',
      allowDebugToken: false,
    },
  );

  // Non-local hostname never enables debug mode, even in dev with flag set
  assert.deepEqual(
    resolveAppCheckConfig({
      siteKey: 'dev-site-key',
      isProduction: false,
      hostname: 'vsg-connect.pages.dev',
      debugTokenFlag: 'true',
    }),
    {
      enabled: true,
      siteKey: 'dev-site-key',
      provider: 'recaptcha_enterprise',
      allowDebugToken: false,
    },
  );

  // Local dev host enables debug mode automatically unless explicitly opted out
  assert.deepEqual(
    resolveAppCheckConfig({
      siteKey: 'dev-site-key',
      isProduction: false,
      hostname: 'localhost',
    }),
    {
      enabled: true,
      siteKey: 'dev-site-key',
      provider: 'recaptcha_enterprise',
      allowDebugToken: true,
    },
  );

  assert.deepEqual(
    resolveAppCheckConfig({
      siteKey: 'dev-site-key',
      isProduction: false,
      hostname: '127.0.0.1',
      debugTokenFlag: 'false',
    }),
    {
      enabled: true,
      siteKey: 'dev-site-key',
      provider: 'recaptcha_enterprise',
      allowDebugToken: false,
    },
  );
});

test('redactFirebaseConfigForDiagnostics never exposes the raw API key value', () => {
  const resolved = resolveFirebaseWebConfig(baseConfig, {});
  const summary = redactFirebaseConfigForDiagnostics(resolved);
  assert.equal('apiKey' in summary, false);
  assert.equal(summary.hasApiKey, true);
  assert.equal(summary.databaseId, '(default)');
  assert.equal(summary.hasRecaptchaSiteKey, false);
});

test('sanitizeFirestoreDatabaseId ignores invalid uppercase UIDs and preserves valid named DBs', () => {
  assert.equal(sanitizeFirestoreDatabaseId(''), '');
  assert.equal(sanitizeFirestoreDatabaseId('(default)'), '');
  assert.equal(sanitizeFirestoreDatabaseId('SAOCBF1LgzNHVrpMhhlHppJqTzD3'), '');
  assert.equal(sanitizeFirestoreDatabaseId('vsg-staging-db'), 'vsg-staging-db');

  const resolvedWithInvalidEnv = resolveFirebaseWebConfig(baseConfig, {
    VITE_FIREBASE_DATABASE_ID: 'SAOCBF1LgzNHVrpMhhlHppJqTzD3',
  });
  assert.equal(resolvedWithInvalidEnv.firestoreDatabaseId, '');
  assert.equal(resolvedWithInvalidEnv.source, 'applet-config');

  const resolvedWithValidEnv = resolveFirebaseWebConfig(baseConfig, {
    VITE_FIREBASE_DATABASE_ID: 'vsg-staging-db',
  });
  assert.equal(resolvedWithValidEnv.firestoreDatabaseId, 'vsg-staging-db');
  assert.equal(resolvedWithValidEnv.source, 'mixed');
});
