import assert from 'node:assert/strict';
import test from 'node:test';
import { isFirestoreUnavailableError } from '../src/utils/firestoreErrors';

test('Firestore unavailable classifier recognizes transport failures', () => {
  assert.equal(isFirestoreUnavailableError({ code: 'unavailable', message: 'Service unavailable' }), true);
  assert.equal(isFirestoreUnavailableError(new Error('The client is offline')), true);
  assert.equal(isFirestoreUnavailableError(new Error('Firestore connection check timed out')), true);
  assert.equal(isFirestoreUnavailableError(new Error('Network request failed')), true);
});

test('Firestore permission errors are not mistaken for offline failures', () => {
  assert.equal(
    isFirestoreUnavailableError({
      code: 'permission-denied',
      message: 'Missing or insufficient permissions.',
    }),
    false,
  );
  assert.equal(
    isFirestoreUnavailableError(new Error('permission denied on the service at firestore.googleapis.com')),
    false,
  );
});
