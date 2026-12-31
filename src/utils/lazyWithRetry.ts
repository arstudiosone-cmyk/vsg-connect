import { lazy, type LazyExoticComponent } from 'react';
import { isDynamicImportError } from './errorClassification';

const CHUNK_RETRY_PREFIX = 'vsg_chunk_retry_';

type LazyComponentConstraint = Parameters<typeof lazy>[0] extends () => Promise<{
  default: infer C;
}>
  ? C
  : never;

export function lazyWithRetry<T extends LazyComponentConstraint>(
  factory: () => Promise<{ default: T }>,
  chunkKey: string,
): LazyExoticComponent<T> {
  return lazy(async () => {
    const storageKey = `${CHUNK_RETRY_PREFIX}${chunkKey}`;
    try {
      const mod = await factory();
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.removeItem(storageKey);
        } catch {
          // Ignore storage restrictions (e.g. private browsing)
        }
      }
      return mod;
    } catch (firstErr) {
      if (!isDynamicImportError(firstErr)) {
        throw firstErr;
      }

      // Single transient retry before surfacing error boundary
      try {
        const mod = await factory();
        return mod;
      } catch (retryErr) {
        if (typeof window !== 'undefined') {
          let alreadyReloaded = false;
          try {
            alreadyReloaded = window.sessionStorage.getItem(storageKey) === '1';
            if (!alreadyReloaded) {
              window.sessionStorage.setItem(storageKey, '1');
            }
          } catch {
            alreadyReloaded = true;
          }
          if (!alreadyReloaded) {
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
        }
        throw retryErr;
      }
    }
  });
}
