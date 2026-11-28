// Tells the service worker which build assets the page actually loaded, so
// on-demand chunks (e.g. the map) are available for an offline reload even on
// the very first visit, before the worker controlled any request.

const STATIC_PATH = '/_next/static/';

/** Same-origin build asset URLs among the given resource timing entries. */
export function staticAssetUrls(entries: readonly { name: string }[], origin: string): string[] {
  const urls = new Set<string>();
  for (const { name } of entries) {
    try {
      const url = new URL(name);
      if (url.origin === origin && url.pathname.startsWith(STATIC_PATH)) urls.add(url.pathname);
    } catch {
      /* Not an absolute URL. */
    }
  }
  return [...urls];
}

/** Sends the loaded asset list to the active worker; a no-op without one. */
export async function shareLoadedAssets(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.ready;
  const urls = staticAssetUrls(performance.getEntriesByType('resource'), location.origin);
  if (urls.length > 0) registration.active?.postMessage({ type: 'cache-assets', urls });
}
