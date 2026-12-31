import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getUserFriendlyErrorMessage,
  normalizeError,
} from '../src/utils/errorClassification';
import { formatFirebaseAuthErrorMessage } from '../src/utils/vsgLogic';

test('normalizeError and formatFirebaseAuthErrorMessage never expose raw technical codes or DB paths', () => {
  const samples = [
    { code: 'auth/invalid-credential', message: 'Firebase: Error (auth/invalid-credential).' },
    { code: 'auth/user-disabled', message: 'Account disabled (auth/user-disabled).' },
    { code: 'auth/email-already-in-use', message: 'Email in use' },
    { code: 'auth/weak-password', message: 'Weak password' },
    { code: 'auth/too-many-requests', message: 'Too many requests' },
    { code: 'auth/network-request-failed', message: 'Network failed' },
    { code: 'permission-denied', message: 'Missing or insufficient permissions.' },
    { code: 'unavailable', message: 'The client is offline.' },
    { code: 'storage/unauthorized', message: 'User does not have permission to access object /uploads/secret' },
    new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'list',
        path: 'users/admin-secret/audit_logs',
      }),
    ),
  ];

  for (const sample of samples) {
    const normalized = normalizeError(sample);
    const friendly = getUserFriendlyErrorMessage(sample);
    assert.ok(friendly.length > 0);
    assert.doesNotMatch(friendly, /\bauth\//i);
    assert.doesNotMatch(friendly, /\bstorage\//i);
    assert.doesNotMatch(friendly, /permission-denied/i);
    assert.doesNotMatch(friendly, /users\/admin-secret/i);
    assert.doesNotMatch(friendly, /audit_logs/i);
    assert.equal(friendly, normalized.message);
  }

  const authCodes = [
    'auth/invalid-credential',
    'auth/wrong-password',
    'auth/user-disabled',
    'auth/email-already-in-use',
    'auth/weak-password',
    'auth/too-many-requests',
    'auth/operation-not-allowed',
    'auth/popup-blocked',
    'auth/popup-closed-by-user',
    'auth/network-request-failed',
  ];

  for (const code of authCodes) {
    const formatted = formatFirebaseAuthErrorMessage({ code }, 'vsg-connect.pages.dev');
    assert.doesNotMatch(formatted, /\(auth\//i);
    assert.doesNotMatch(formatted, /\bauth\/[a-z-]+/i);
  }
});
