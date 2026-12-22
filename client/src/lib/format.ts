import { locale, tr } from './i18n';

type Num = number | null | undefined;
const missing = (n: Num): n is null | undefined => n == null || Number.isNaN(n);
const SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' };

export function formatPrice(price: Num, currency = 'USD', decimals?: number): string {
  if (missing(price)) return '—';
  const abs = Math.abs(price);
  const d = decimals ?? (abs > 0 && abs < 1 ? 6 : 2);
  const digits = abs.toLocaleString(locale(), { minimumFractionDigits: Math.min(2, d), maximumFractionDigits: d });
  const sign = price < 0 ? '-' : '';
  if (currency === 'TRY') return `${sign}${digits} ₺`;
  return `${sign}${SYMBOLS[currency] ?? `${currency} `}${digits}`;
}

export function formatNumber(n: Num, maximumFractionDigits = 2, minimumFractionDigits = 0): string {
  return missing(n) ? '—' : n.toLocaleString(locale(), { maximumFractionDigits, minimumFractionDigits });
}

export function formatChange(change: Num): string {
  return missing(change) ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`;
}

export function formatVolume(vol: Num): string {
  if (!vol) return '—';
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
    if (vol >= size) return `${(vol / size).toFixed(2)}${unit}`;
  }
  return vol.toLocaleString(locale());
}

export function formatDate(date: string | number | null | undefined): string {
  const d = new Date(date ?? NaN);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(date: Date | null): string {
  if (!date) return '';
  const sec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (sec < 60) return tr(`${sec} sn önce`);
  if (sec < 3600) return tr(`${Math.floor(sec / 60)} dk önce`);
  return tr(`${Math.floor(sec / 3600)} sa önce`);
}

/** Descending order with missing values last. */
export const byNumberDesc = (a: Num, b: Num) => (missing(b) ? -Infinity : b) === (missing(a) ? -Infinity : a)
  ? 0 : (missing(b) ? -Infinity : b) - (missing(a) ? -Infinity : a);
