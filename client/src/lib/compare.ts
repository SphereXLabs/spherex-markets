import type { CompareAsset } from '../api';

export const assetKey = (a: Pick<CompareAsset, 'type' | 'id'>) => `${a.type}:${a.id}`;

/** One row per calendar day; markets close on different days, so index alignment would be wrong. */
export function alignByDay(assets: CompareAsset[]) {
  const rows = new Map<string, Record<string, number | string>>();
  for (const asset of assets) {
    for (const { time, price } of asset.history) {
      const day = new Date(time).toISOString().slice(0, 10);
      if (!rows.has(day)) rows.set(day, { day });
      rows.get(day)![assetKey(asset)] = price;
    }
  }
  return [...rows.values()].sort((a, b) => String(a.day).localeCompare(String(b.day)));
}
