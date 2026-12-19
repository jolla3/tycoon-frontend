// src/lib/sync/shell-cache.ts
//
// Purges visited-page HTML cached by the service worker without touching the
// static-asset/offline.html cache. Called on logout, 401 expiry and identity
// changes so a different account can never reopen a previous user's cached
// authenticated pages while offline.

const PAGE_CACHE_PREFIX = 'pm-shell-pages-';

export async function clearShellPageCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(PAGE_CACHE_PREFIX))
        .map((key) => caches.delete(key))
    );
  } catch {
    // Cache Storage unavailable — nothing to clear.
  }
}
