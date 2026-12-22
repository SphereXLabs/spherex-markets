import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveStreamData } from './api';
import { BROWSER_MODE } from './lib/mode';
import { tr } from './lib/i18n';

export * from './lib/format';

const REFRESH_EVENT = 'spherex:refresh';

/** Makes every mounted usePolling fetch again. */
export async function refreshAll() {
  if (BROWSER_MODE) (await import('./browser/live')).clearLiveCaches();
  window.dispatchEvent(new Event(REFRESH_EVENT));
}

/**
 * Fetches now and every `intervalMs`. Pass everything the fetcher depends on
 * (filters, page, search text) in `key`: a new key refetches at once and
 * answers to older requests are dropped.
 */
export function usePolling<T>(fetcher: () => Promise<T>, intervalMs = 60000, enabled = true, key = '') {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++latest.current;
    try {
      const result = await fetcherRef.current();
      if (id !== latest.current) return;
      setData(result);
      setError(null);
      setLastUpdate(new Date());
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : tr('Veri alınamadı'));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    setLoading(true);
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, intervalMs);
    window.addEventListener(REFRESH_EVENT, refresh);
    return () => {
      latest.current += 1;
      clearInterval(timer);
      window.removeEventListener(REFRESH_EVENT, refresh);
    };
  }, [refresh, intervalMs, enabled, key]);

  return { data, loading, error, lastUpdate, refresh };
}

/** Header ticker: server-sent events, or polling in the browser-only build. */
export function useLiveData() {
  const [data, setData] = useState<LiveStreamData | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (BROWSER_MODE) {
      let cancelled = false;
      const poll = async () => {
        const { liveTick } = await import('./browser/live');
        const tick = await liveTick();
        if (cancelled) return;
        setData(tick);
        setConnected(tick.sourcesOk > 0);
      };
      poll();
      const timer = setInterval(() => { if (!document.hidden) poll(); }, 30000);
      window.addEventListener(REFRESH_EVENT, poll);
      return () => { cancelled = true; clearInterval(timer); window.removeEventListener(REFRESH_EVENT, poll); };
    }
    // EventSource reconnects by itself after a dropped connection.
    const es = new EventSource('/api/stream');
    es.onmessage = (event) => {
      const tick: LiveStreamData = JSON.parse(event.data);
      setData(tick);
      setConnected(tick.sourcesOk > 0);
    };
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, []);

  return { data, connected };
}
