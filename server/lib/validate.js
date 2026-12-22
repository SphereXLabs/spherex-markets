import { HttpError } from './respond.js';
import { BIST_FULL_STOCKS } from '../data/bist-full.js';
import { CRYPTO_ALIASES } from '../../shared/symbols.js';
import { ALL_METALS } from '../data/metals.js';

const bad = (message) => new HttpError(400, message);
const BIST = new Set(BIST_FULL_STOCKS.map((s) => s.symbol));
const METALS = new Set(ALL_METALS.map((m) => m.id));

/** Query values can be arrays or objects (`?q=a&q=b`); only accept plain strings. */
export function queryString(value, { max = 100, fallback = '' } = {}) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') throw bad('Geçersiz sorgu parametresi');
  return value.trim().slice(0, max);
}

export function queryInt(value, { min, max, fallback }) {
  const n = Number.parseInt(queryString(value), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function oneOf(value, allowed, fallback) {
  const v = queryString(value);
  if (!v) return fallback;
  if (!allowed.includes(v)) throw bad('Geçersiz sorgu parametresi');
  return v;
}

export function stockSymbol(raw) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(s)) throw bad('Geçersiz hisse sembolü');
  return BIST.has(`${s}.IS`) ? `${s}.IS` : s;
}

export function coinId(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(s)) throw bad('Geçersiz kripto kimliği');
  return CRYPTO_ALIASES[s] || s;
}

export function currencyCode(raw) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(s)) throw bad('Geçersiz para birimi');
  return s;
}

/** Accepts USD-TRY, USD/TRY and USDTRY. */
export function forexPair(raw) {
  const m = /^([A-Z]{3})[-/]?([A-Z]{3})$/.exec(String(raw ?? '').trim().toUpperCase());
  if (!m) throw bad('Geçersiz döviz çifti (ör: USD-TRY)');
  return `${m[1]}-${m[2]}`;
}

export function metalId(raw) {
  const s = String(raw ?? '').trim();
  const bySymbol = ALL_METALS.find((m) => m.symbol === s.toUpperCase());
  const id = bySymbol ? bySymbol.id : s.toLowerCase();
  if (!METALS.has(id)) throw bad('Bilinmeyen metal');
  return id;
}

export function assetSymbol(type, raw) {
  switch (type) {
    case 'stock': return stockSymbol(raw);
    case 'crypto': return coinId(raw);
    case 'forex': return forexPair(raw);
    case 'metal': return metalId(raw);
    default: throw bad('Geçersiz varlık türü');
  }
}

function text(value, label, max = 80) {
  if (typeof value !== 'string' || !value.trim()) throw bad(`${label} gerekli`);
  return value.trim().slice(0, max);
}

function number(value, label, { min = 0, max = 1e15, exclusive = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value > max
    || (exclusive ? value <= min : value < min)) throw bad(`${label} geçersiz`);
  return value;
}

function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('Geçersiz istek gövdesi');
  return value;
}

export function portfolioItems(body) {
  const { items } = object(body);
  if (!Array.isArray(items) || items.length > 200) throw bad('Geçersiz varlık listesi (en fazla 200)');
  return items.map((raw) => {
    const item = object(raw);
    if (!['stock', 'crypto', 'metal'].includes(item.type)) throw bad('Geçersiz varlık türü');
    return {
      type: item.type,
      symbol: assetSymbol(item.type, item.symbol),
      name: text(item.name, 'İsim'),
      amount: number(item.amount, 'Miktar', { exclusive: true }),
      buyPrice: number(item.buyPrice, 'Alış fiyatı'),
    };
  });
}

export function alertInput(body) {
  const b = object(body);
  if (!['above', 'below'].includes(b.condition)) throw bad('Geçersiz alarm koşulu');
  return {
    type: b.type,
    symbol: assetSymbol(b.type, b.symbol),
    name: text(b.name, 'Alarm adı'),
    condition: b.condition,
    target: number(b.target, 'Hedef fiyat', { exclusive: true }),
  };
}

export function watchInput(body) {
  const b = object(body);
  return { type: b.type, symbol: assetSymbol(b.type, b.symbol), name: text(b.name, 'Ad') };
}

export function scenarioInput(body) {
  const items = portfolioItems(body);
  const s = body.scenarios === undefined ? {} : object(body.scenarios);
  const pct = (key) => (s[key] === undefined ? 0 : number(s[key], key, { min: -100, max: 1000 }));
  return {
    items,
    scenarios: {
      usdChange: pct('usdChange'), bistChange: pct('bistChange'),
      goldChange: pct('goldChange'), cryptoChange: pct('cryptoChange'),
    },
  };
}

export function credentials(body) {
  const b = object(body);
  const username = typeof b.username === 'string' ? b.username.trim().toLowerCase() : '';
  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    throw bad('Kullanıcı adı 3-32 karakter olmalı; harf, rakam, nokta, tire ve alt çizgi içerebilir');
  }
  if (typeof b.password !== 'string' || b.password.length < 10 || b.password.length > 200) {
    throw bad('Parola en az 10 karakter olmalı');
  }
  return { username, password: b.password };
}
