import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyBackendResponse,
  getUserFriendlyErrorMessage,
  handleApiError,
  isDynamicImportError,
  normalizeError,
} from '../src/utils/errorClassification';

test('classifyBackendResponse covers all HTTP statuses without misclassifying success', () => {
  assert.equal(classifyBackendResponse({ status: 200, contentType: 'application/json' }).category, 'SUCCESS');
  assert.equal(classifyBackendResponse({ ok: true, status: 204 }).category, 'SUCCESS');
  assert.equal(classifyBackendResponse({ status: 400 }).category, 'VALIDATION_ERROR');
  assert.equal(classifyBackendResponse({ status: 422 }).category, 'VALIDATION_ERROR');
  assert.equal(classifyBackendResponse({ status: 401 }).category, 'AUTHENTICATION_ERROR');
  assert.equal(classifyBackendResponse({ status: 403 }).category, 'AUTHORIZATION_ERROR');
  assert.equal(classifyBackendResponse({ status: 404 }).category, 'NOT_FOUND');
  assert.equal(classifyBackendResponse({ status: 409 }).category, 'CONFLICT');
  assert.equal(classifyBackendResponse({ status: 429 }).category, 'RATE_LIMITED');
  assert.equal(classifyBackendResponse({ status: 408 }).category, 'TIMEOUT');
  assert.equal(classifyBackendResponse({ status: 504 }).category, 'TIMEOUT');
  assert.equal(classifyBackendResponse({ status: 500 }).category, 'SERVER_ERROR');
  assert.equal(classifyBackendResponse({ status: 503 }).retryable, true);
  assert.equal(classifyBackendResponse({ status: 403 }).retryable, false);
});

test('normalizeError maps Firebase codes, timeouts, offline errors, and conflicts accurately', () => {
  assert.equal(normalizeError({ code: 'permission-denied', message: 'denied' }).category, 'AUTHORIZATION_ERROR');
  assert.equal(normalizeError({ code: 'auth/invalid-credential', message: 'bad' }).category, 'AUTHENTICATION_ERROR');
  assert.equal(normalizeError({ code: 'auth/network-request-failed', message: 'net' }).retryable, true);
  assert.equal(normalizeError({ code: 'not-found', message: 'missing' }).category, 'NOT_FOUND');
  assert.equal(normalizeError({ code: 'already-exists', message: 'dup' }).category, 'CONFLICT');
  assert.equal(normalizeError({ code: 'resource-exhausted', message: 'Quota exceeded' }).category, 'RATE_LIMITED');
  assert.equal(normalizeError({ code: 'deadline-exceeded', message: 'timeout' }).category, 'TIMEOUT');
  assert.equal(normalizeError({ code: 'unavailable', message: 'offline' }).category, 'NETWORK_ERROR');
  assert.equal(normalizeError({ code: 'invalid-argument', message: 'bad field' }).category, 'VALIDATION_ERROR');
  assert.equal(normalizeError({ code: 'internal', message: 'boom' }).category, 'SERVER_ERROR');
  assert.equal(normalizeError(new Error('weird unexpected failure')).category, 'UNKNOWN_ERROR');
});

test('normalizeError unwraps handleFirestoreError JSON safely without exposing internal authInfo', () => {
  const wrapped = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'write',
      path: 'users/secret-uid',
      authInfo: { email: 'secret@example.com' },
    }),
  );
  const normalized = normalizeError(wrapped, 'profile.save');
  assert.equal(normalized.category, 'AUTHORIZATION_ERROR');
  assert.equal(normalized.message.includes('secret-uid'), false);
  assert.equal(normalized.message.includes('secret@example.com'), false);
  assert.equal(normalized.message.includes('{'), false);
});

test('isDynamicImportError detects stale deployment chunk failures', () => {
  assert.equal(isDynamicImportError(new TypeError('Failed to fetch dynamically imported module: /assets/abc.js')), true);
  assert.equal(isDynamicImportError({ name: 'ChunkLoadError', message: 'Loading chunk 12 failed.' }), true);
  assert.equal(isDynamicImportError(new Error('Regular error')), false);
});

test('getUserFriendlyErrorMessage and handleApiError preserve safe fallbacks', () => {
  assert.equal(getUserFriendlyErrorMessage(new Error('totally custom boom'), 'Safe fallback.'), 'Safe fallback.');
  const result = handleApiError(
    { code: 'permission-denied', message: 'Missing or insufficient permissions.' },
    { context: 'test.authz', isProd: true },
  );
  assert.equal(result.normalized.category, 'AUTHORIZATION_ERROR');
  assert.equal(result.userMessage, "You don't have permission to perform this action.");
});
