export function isFirestoreUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const combined = `${code} ${message}`.toLowerCase();

  // Only transport/offline failures are treated as temporary unavailability.
  // Permission-denied errors must remain visible so Firestore rule defects are not hidden.
  return (
    code === 'unavailable' ||
    code.endsWith('/unavailable') ||
    code === 'deadline-exceeded' ||
    code.endsWith('/deadline-exceeded') ||
    combined.includes('the client is offline') ||
    combined.includes('connection check timed out') ||
    combined.includes('network request failed') ||
    combined.includes('failed to fetch')
  );
}
