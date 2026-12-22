/**
 * Cache helpers: request de-duplication, stale-on-error, and honest failures.
 * Upstream failures never turn into made-up numbers: we serve the last real
 * payload (marked `X-SphereX-Data: stale`) or answer 503.
 */
import NodeCache from 'node-cache';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

export function createStore({ maxKeys = 2000 } = {}) {
  const fresh = new NodeCache({ checkperiod: 30, maxKeys, useClones: false });
  const stale = new NodeCache({ stdTTL: 6 * 3600, checkperiod: 120, maxKeys, useClones: false });
  const inflight = new Map();

  // NodeCache throws once maxKeys is reached; a full cache must not fail the request.
  const put = (cache, key, value, ttl) => {
    try {
      if (ttl) cache.set(key, value, ttl); else cache.set(key, value);
    } catch { /* cache full: serve uncached */ }
  };

  /** Cached value, or the result of `loader`; concurrent callers share one load. */
  async function load(key, ttl, loader) {
    const hit = fresh.get(key);
    if (hit !== undefined) return hit;
    if (inflight.has(key)) return inflight.get(key);
    const job = (async () => {
      const value = await loader();
      put(fresh, key, value, ttl);
      put(stale, key, value);
      return value;
    })();
    inflight.set(key, job);
    try {
      return await job;
    } finally {
      inflight.delete(key);
    }
  }

  /** Express handler body: fresh data, else the last good payload, else 503. */
  async function send(res, key, ttl, loader) {
    try {
      res.json(await load(key, ttl, loader));
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const last = stale.get(key);
      if (last === undefined) {
        console.warn(`[upstream] ${key}: ${err?.message}`);
        throw new HttpError(503, 'Veri kaynağına şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.');
      }
      res.setHeader('X-SphereX-Data', 'stale');
      res.json(last);
    }
  }

  return { load, send, clear: () => { fresh.flushAll(); stale.flushAll(); } };
}
