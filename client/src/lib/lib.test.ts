import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import en from '../i18n/en.json';
import type { CompareAsset } from '../api';
import { alignByDay } from './compare';
import { csvCell, escapeHtml, safeUrl } from './export';
import { byNumberDesc, formatChange, formatPrice, formatVolume } from './format';
import { setLang, tr } from './i18n';
import { readLegacyItems } from './portfolio';
import { normalizeSymbol } from '../browser/resolve';

beforeEach(() => setLang('tr'));

describe('formatting', () => {
  it('never shows a missing price as zero', () => {
    expect(formatPrice(null)).toBe('—');
    expect(formatChange(undefined)).toBe('—');
    expect(formatVolume(null)).toBe('—');
  });
  it('uses the right currency', () => {
    expect(formatPrice(1234.5, 'TRY')).toBe('1.234,50 ₺');
    expect(formatPrice(-3, 'USD')).toBe('-$3,00');
  });
  it('sorts missing values last', () => {
    expect([1, null, 3].sort(byNumberDesc)).toEqual([3, 1, null]);
    expect([null, -5].sort(byNumberDesc)).toEqual([-5, null]);
  });
});

describe('exports and links', () => {
  it('defuses spreadsheet formulas but keeps numbers', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell(-5)).toBe('-5');
  });
  it('escapes HTML and rejects script URLs', () => {
    expect(escapeHtml('<b>"')).toBe('&#60;b&#62;&#34;');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('translations', () => {
  it('translates, with numbers carried over', () => {
    setLang('en');
    expect(tr('Kapat')).toBe('Close');
    expect(tr('5 dk önce')).toBe('5 min ago');
    expect(tr('Unknown text')).toBe('Unknown text');
  });
  it('has an English text for every tr() literal', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (
      f.isDirectory() ? files(join(dir, f.name)) : /(?<!\.test)\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []
    ));
    const missing = files('src').flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\btr\('((?:[^'\\]|\\.)*)'\)/g)])
      .map((m) => m[1].replace(/\\'/g, "'")).filter((k) => !(k in en));
    expect(missing).toEqual([]);
  });
});

describe('comparison chart', () => {
  it('aligns by day, not by index', () => {
    const asset = (id: string, days: string[]) => ({ type: 'stock', id, history: days.map((d, i) => ({ time: Date.parse(d), price: i })) }) as CompareAsset;
    const rows = alignByDay([asset('A', ['2026-01-01', '2026-01-02', '2026-01-03']), asset('B', ['2026-01-03'])]);
    expect(rows.map((r) => r.day)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
    expect(rows[2]).toMatchObject({ 'stock:A': 2, 'stock:B': 0 });
  });
});

describe('stored data', () => {
  it('reads old portfolios and drops unusable rows', () => {
    const items = [{ type: 'stock', symbol: 'AAPL', name: 'A', amount: 1, buyPrice: 2 }, { type: 'stock', symbol: '', amount: 1 }, null];
    expect(readLegacyItems(JSON.stringify({ items }))).toHaveLength(1);
    expect(readLegacyItems('not json')).toEqual([]);
  });
  it('normalizes typed symbols', () => {
    expect(normalizeSymbol('crypto', ' BTC ')).toBe('bitcoin');
    expect(normalizeSymbol('stock', 'garan')).toBe('GARAN.IS');
    expect(normalizeSymbol('forex', 'usd/try')).toBe('USD-TRY');
  });
});
