/** Tracks which API responses came from the server's stale cache. */
const stale = new Set<string>();
const listeners = new Set<() => void>();

export function reportServed(endpoint: string, isStale: boolean) {
  if (stale.has(endpoint) === isStale) return;
  if (isStale) stale.add(endpoint); else stale.delete(endpoint);
  listeners.forEach((fn) => fn());
}

export const isAnythingStale = () => stale.size > 0;
export function subscribeFreshness(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
