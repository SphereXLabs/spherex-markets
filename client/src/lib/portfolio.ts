import { api, PortfolioItem } from '../api';
import { usePolling } from '../hooks';
import { BROWSER_MODE } from './mode';

const LEGACY_KEY = 'spherex-portfolio';

/** Entries older versions kept in localStorage that are still usable. */
export function readLegacyItems(raw: string | null): PortfolioItem[] {
  try {
    const items = JSON.parse(raw || '{}').items;
    if (!Array.isArray(items)) return [];
    return items.filter((i) => i && ['stock', 'crypto', 'metal'].includes(i.type)
      && typeof i.symbol === 'string' && i.symbol && Number(i.amount) > 0 && Number(i.buyPrice) >= 0)
      .map((i) => ({ type: i.type, symbol: i.symbol, name: String(i.name || i.symbol), amount: Number(i.amount), buyPrice: Number(i.buyPrice) }));
  } catch { return []; }
}

/** One-time move of the old browser-only portfolio to the server. */
async function migrate() {
  if (BROWSER_MODE) return;
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return;
  const items = readLegacyItems(raw);
  if (items.length && !(await api.portfolio.get()).items.length) await api.portfolio.save(items);
  localStorage.setItem(`${LEGACY_KEY}-backup`, raw);
  localStorage.removeItem(LEGACY_KEY);
}

let migration: Promise<void> | null = null;

export function usePortfolioValue() {
  return usePolling(async () => {
    migration ??= migrate();
    // A failed migration keeps the old data and is retried on the next visit.
    await migration.catch(() => {});
    return api.portfolio.value();
  }, 60000);
}

export const toItem = ({ type, symbol, name, amount, buyPrice }: PortfolioItem): PortfolioItem => (
  { type, symbol, name, amount, buyPrice }
);
