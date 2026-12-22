/** Public market data fetched directly by the browser (GitHub Pages build only). */
import type { CryptoDetail, CryptoMarket, LiveStreamData, Metal, NewsItem } from '../api';
import { safeUrl } from '../lib/export';

const TROY_OZ_GRAMS = 31.1035;
const GECKO = 'https://api.coingecko.com/api/v3';
const CACHE_MS = 60_000;

const FX_PAIRS = [
  ['USD', 'TRY', 'Dolar/TL'], ['EUR', 'TRY', 'Euro/TL'], ['GBP', 'TRY', 'Sterlin/TL'],
  ['EUR', 'USD', 'Euro/Dolar'], ['GBP', 'USD', 'Sterlin/Dolar'], ['USD', 'JPY', 'Dolar/Yen'],
  ['USD', 'CHF', 'Dolar/Frank'], ['USD', 'CNY', 'Dolar/Yuan'], ['USD', 'RUB', 'Dolar/Ruble'], ['USD', 'SAR', 'Dolar/Riyal'],
] as const;

const BINANCE_COINS = [
  ['BTCUSDT', 'bitcoin', 'Bitcoin'], ['ETHUSDT', 'ethereum', 'Ethereum'], ['BNBUSDT', 'binancecoin', 'BNB'],
  ['SOLUSDT', 'solana', 'Solana'], ['XRPUSDT', 'ripple', 'XRP'], ['ADAUSDT', 'cardano', 'Cardano'],
  ['AVAXUSDT', 'avalanche-2', 'Avalanche'], ['DOGEUSDT', 'dogecoin', 'Dogecoin'], ['LINKUSDT', 'chainlink', 'Chainlink'],
  ['LTCUSDT', 'litecoin', 'Litecoin'],
] as const;

const cache = new Map<string, { at: number; value: Promise<unknown> }>();

export function clearLiveCaches() { cache.clear(); }

/** Shares one request between callers and keeps successful results for a minute. */
function cached<T>(key: string, load: () => Promise<T>, ttl = CACHE_MS): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => { if (cache.get(key)?.value === value) cache.delete(key); });
  return value;
}

async function request(url: string, timeoutMs: number) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

export async function getJSON<T>(url: string, timeoutMs = 8000): Promise<T> {
  return (await request(url, timeoutMs)).json();
}

/**
 * Sources without CORS headers (Yahoo, RSS) go through public relays.
 * The relays see the requested symbol and could alter the answer; the
 * self-hosted build does not use them.
 */
async function viaRelay(url: string): Promise<Response> {
  try {
    return await request(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`, 12000);
  } catch {
    return request(`https://corsproxy.io/?${encodeURIComponent(url)}`, 12000);
  }
}

const positive = (n: unknown) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : null);

// ─── FX ──────────────────────────────────────────────────────────
export const usdRates = () => cached('usd', async () => {
  const [ecb, er] = await Promise.allSettled([
    getJSON<{ date: string; rates: Record<string, number> }>('https://api.frankfurter.app/latest?from=USD'),
    getJSON<{ rates: Record<string, number> }>('https://open.er-api.com/v6/latest/USD'),
  ]);
  const rates: Record<string, number> = {
    ...(er.status === 'fulfilled' ? er.value.rates : {}),
    ...(ecb.status === 'fulfilled' ? ecb.value.rates : {}),
    USD: 1,
  };
  if (!positive(rates.TRY)) throw new Error('Döviz kaynakları yanıt vermedi');
  return { rates, date: ecb.status === 'fulfilled' ? ecb.value.date : null };
}, 300_000);

export const cross = (rates: Record<string, number>, base: string, quote: string) => (
  rates[base] && rates[quote] ? rates[quote] / rates[base] : null
);

export async function liveForexRates() {
  const { rates, date } = await usdRates();
  return FX_PAIRS.map(([base, quote, name]) => ({ base, quote, name, rate: cross(rates, base, quote), date }));
}

export async function liveForexHistory(base: string, quote: string) {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const data = await getJSON<{ rates: Record<string, Record<string, number>> }>(
    `https://api.frankfurter.app/${day(Date.now() - 90 * 86_400_000)}..${day(Date.now())}?from=${encodeURIComponent(base)}&to=${encodeURIComponent(quote)}`
  );
  const history = Object.entries(data.rates || {}).map(([date, r]) => ({ time: Date.parse(date), price: r[quote] }));
  return { base, quote, history };
}

// ─── Crypto ──────────────────────────────────────────────────────
export const liveCryptoMarkets = () => cached<CryptoMarket[]>('crypto', async () => {
  try {
    return await getJSON(`${GECKO}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1&sparkline=true&price_change_percentage=24h,7d`);
  } catch {
    const symbols = encodeURIComponent(JSON.stringify(BINANCE_COINS.map(([s]) => s)));
    const tickers = await getJSON<Record<string, string>[]>(`https://api.binance.com/api/v3/ticker/24hr?symbols=${symbols}`);
    return BINANCE_COINS.flatMap(([symbol, id, name]) => {
      const t = tickers.find((x) => x.symbol === symbol);
      const price = positive(t?.lastPrice);
      return t && price ? [{
        id, name, symbol: symbol.replace('USDT', '').toLowerCase(), image: '', current_price: price,
        market_cap: null, total_volume: positive(t.quoteVolume), price_change_percentage_24h: Number(t.priceChangePercent),
      }] : [];
    });
  }
});

export const liveCryptoGlobal = () => cached('crypto-global', async () => (
  (await getJSON<{ data: unknown }>(`${GECKO}/global`)).data
));

type Usd = { usd?: number };
type GeckoCoin = {
  id: string; name: string; symbol: string; image?: { large?: string }; description?: { en?: string };
  sentiment_votes_up_percentage?: number;
  market_data?: {
    market_cap?: Usd; total_volume?: Usd; current_price?: Usd; ath?: Usd; atl?: Usd;
    price_change_percentage_24h?: number; price_change_percentage_7d?: number;
    circulating_supply?: number; max_supply?: number;
  };
};

const coin = (id: string) => cached(`coin:${id}`, () => getJSON<GeckoCoin>(
  `${GECKO}/coins/${encodeURIComponent(id)}?localization=false&tickers=false&community_data=false&developer_data=false`
));

export const coinHistory = (id: string) => cached(`coin-history:${id}`, async () => (
  (await getJSON<{ prices: [number, number][] }>(`${GECKO}/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=90`))
    .prices.map(([time, price]) => ({ time, price }))
));

const plainText = (html = '') => (new DOMParser().parseFromString(html, 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();

export async function liveCryptoDetail(id: string): Promise<CryptoDetail> {
  const [d, history] = await Promise.all([coin(id), coinHistory(id).catch(() => [])]);
  const m = d.market_data || {};
  return {
    id: d.id, name: d.name, symbol: d.symbol, image: safeUrl(d.image?.large) || '',
    description: plainText(d.description?.en).slice(0, 500),
    marketCap: m.market_cap?.usd ?? null, volume: m.total_volume?.usd ?? null, price: m.current_price?.usd ?? null,
    change24h: m.price_change_percentage_24h ?? null, change7d: m.price_change_percentage_7d ?? null,
    ath: m.ath?.usd ?? null, atl: m.atl?.usd ?? null, history,
  };
}

export async function liveOnchain(id: string) {
  const d = await coin(id);
  const m = d.market_data || {};
  const cap = m.market_cap?.usd || null;
  const volume = m.total_volume?.usd ?? null;
  return {
    id, name: d.name, marketCap: cap, volume24h: volume,
    volumeToMcap: cap && volume != null ? (volume / cap) * 100 : null,
    circulatingSupply: m.circulating_supply ?? null, maxSupply: m.max_supply ?? null,
    sentiment: d.sentiment_votes_up_percentage ?? null,
  };
}

export async function liveCryptoSearch(q: string) {
  const data = await getJSON<{ coins?: { id: string; name: string; symbol: string }[] }>(`${GECKO}/search?query=${encodeURIComponent(q)}`, 4000);
  return (data.coins || []).slice(0, 5).map((c) => ({ type: 'crypto' as const, id: c.id, name: c.name, symbol: c.symbol }));
}

// ─── Yahoo (through a relay) ─────────────────────────────────────
type YahooChart = { chart?: { result?: {
  meta?: Record<string, number | string>; timestamp?: number[];
  indicators?: { quote?: { close?: (number | null)[]; volume?: (number | null)[] }[] };
}[] } };

const yahooChart = (symbol: string, range: string) => cached(`yahoo:${symbol}:${range}`, async () => {
  const res = await viaRelay(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}`);
  const result = ((await res.json()) as YahooChart).chart?.result?.[0];
  if (!result) throw new Error(`${symbol}: veri yok`);
  return result;
});

export type Quote = {
  price: number | null; change: number | null; changePercent: number | null;
  high: number | null; low: number | null; volume: number | null;
  high52: number | null; low52: number | null; currency: string | null;
};

export const NO_QUOTE: Quote = {
  price: null, change: null, changePercent: null, high: null, low: null, volume: null, high52: null, low52: null, currency: null,
};

/** Missing data stays null; a failed source never becomes a price. */
export async function liveQuote(symbol: string): Promise<Quote> {
  try {
    const { meta = {} } = await yahooChart(symbol, '1d');
    const price = positive(meta.regularMarketPrice);
    if (!price) return NO_QUOTE;
    const prev = positive(meta.chartPreviousClose) ?? positive(meta.previousClose);
    return {
      price, change: prev && price - prev, changePercent: prev && (price / prev - 1) * 100,
      high: positive(meta.regularMarketDayHigh), low: positive(meta.regularMarketDayLow), volume: positive(meta.regularMarketVolume),
      high52: positive(meta.fiftyTwoWeekHigh), low52: positive(meta.fiftyTwoWeekLow),
      currency: typeof meta.currency === 'string' ? meta.currency : null,
    };
  } catch { return NO_QUOTE; }
}

/** Small batches, because the relays rate-limit. Throws when nothing answered. */
export async function liveQuotes(symbols: string[]): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>();
  for (let i = 0; i < symbols.length; i += 4) {
    const chunk = symbols.slice(i, i + 4);
    const quotes = await Promise.all(chunk.map(liveQuote));
    chunk.forEach((s, j) => out.set(s, quotes[j]));
    if (i === 0 && quotes.every((q) => q.price == null)) throw new Error('Yahoo Finance verisine ulaşılamıyor');
  }
  return out;
}

export async function liveHistory(symbol: string) {
  const r = await yahooChart(symbol, '3mo');
  const { close = [], volume = [] } = r.indicators?.quote?.[0] || {};
  return (r.timestamp || []).flatMap((t, i) => (close[i] ? [{ time: t * 1000, price: close[i] as number, volume: volume[i] ?? 0 }] : []));
}

// ─── Metals ──────────────────────────────────────────────────────
const METALS = [
  { id: 'gold', symbol: 'GC=F', code: 'XAU', name: 'Altın', nameEn: 'Gold', icon: '🥇' },
  { id: 'silver', symbol: 'SI=F', code: 'XAG', name: 'Gümüş', nameEn: 'Silver', icon: '🥈' },
  { id: 'platinum', symbol: 'PL=F', code: 'XPT', name: 'Platin', nameEn: 'Platinum', icon: '💎' },
  { id: 'palladium', symbol: 'PA=F', code: 'XPD', name: 'Paladyum', nameEn: 'Palladium', icon: '⚙️' },
];

const spot = (code: string) => cached(`spot:${code}`, async () => {
  const price = positive((await getJSON<{ price: number }>(`https://api.gold-api.com/price/${code}`)).price);
  if (!price) throw new Error(`${code}: veri yok`);
  return price;
});

/** Spot prices; the source publishes no daily change, so none is shown. */
export async function liveMetals(): Promise<{ metals: Metal[]; usdTry: number | null }> {
  const [usdTry, ...prices] = await Promise.all([
    usdRates().then((r) => r.rates.TRY).catch(() => null),
    ...METALS.map((m) => spot(m.code).catch(() => null)),
  ]);
  if (prices.every((p) => p == null)) throw new Error('Metal fiyatlarına ulaşılamıyor');
  const metals = METALS.map(({ code, ...m }, i): Metal => {
    const price = prices[i];
    const gram = price && price / TROY_OZ_GRAMS;
    return {
      ...m, category: 'precious', unit: 'USD/ons', description: `${code} spot`, currency: 'USD',
      price, change: null, changePercent: null, high: null, low: null, volume: null,
      ...(gram ? { pricePerGramUsd: gram } : {}),
      ...(gram && price && usdTry ? { pricePerGramTry: gram * usdTry, pricePerOunceTry: price * usdTry } : {}),
    };
  });
  return { metals, usdTry };
}

// ─── One price for any asset ─────────────────────────────────────
export async function priceAsset(type: string, symbol: string): Promise<{ price: number | null; change: number | null; currency: string }> {
  const currency = type === 'stock' && symbol.endsWith('.IS') ? 'TRY' : 'USD';
  try {
    if (type === 'crypto') {
      const listed = (await liveCryptoMarkets()).find((c) => c.id === symbol);
      if (listed) return { price: listed.current_price, change: listed.price_change_percentage_24h, currency };
      const { price, change24h } = await liveCryptoDetail(symbol);
      return { price, change: change24h, currency };
    }
    if (type === 'forex') {
      const [base, quote] = symbol.split('-');
      return { price: cross((await usdRates()).rates, base, quote), change: null, currency: quote };
    }
    if (type === 'metal') {
      return { price: (await liveMetals()).metals.find((m) => m.id === symbol)?.price ?? null, change: null, currency };
    }
    const q = await liveQuote(symbol);
    return { price: q.price, change: q.changePercent, currency: q.currency || currency };
  } catch { return { price: null, change: null, currency }; }
}

export async function liveTick(): Promise<LiveStreamData> {
  const [btc, usdTry, bist, gold] = await Promise.all([
    priceAsset('crypto', 'bitcoin'),
    usdRates().then((r) => r.rates.TRY).catch(() => null),
    liveQuote('XU100.IS'),
    priceAsset('metal', 'gold'),
  ]);
  const values = [btc.price, usdTry, bist.price, gold.price];
  return {
    time: new Date().toISOString(),
    btc: { price: btc.price, change: btc.change }, usdTry,
    bist100: { price: bist.price, change: bist.changePercent },
    gold: { price: gold.price, change: gold.change },
    sourcesOk: values.filter((v) => v != null).length, sourcesTotal: values.length,
  };
}

// ─── News ────────────────────────────────────────────────────────
const NEWS = {
  tr: 'https://news.google.com/rss/search?q=ekonomi+OR+borsa+OR+TCMB+OR+d%C3%B6viz&hl=tr&gl=TR&ceid=TR:tr',
  global: 'https://news.google.com/rss/search?q=economy+OR+markets+OR+%22Federal+Reserve%22+OR+stocks&hl=en-US&gl=US&ceid=US:en',
};

const newsFeed = (region: 'tr' | 'global') => cached<NewsItem[]>(`news:${region}`, async () => {
  const xml = await (await viaRelay(NEWS[region])).text();
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  return [...doc.querySelectorAll('item')].slice(0, 30).flatMap((item) => {
    const text = (tag: string) => item.querySelector(tag)?.textContent?.trim() || '';
    const url = safeUrl(text('link'));
    if (!url || !text('title')) return [];
    const date = new Date(text('pubDate'));
    return [{
      id: url, title: text('title'), description: plainText(text('description')).slice(0, 280), url,
      source: text('source') || 'Google News', date: Number.isNaN(date.getTime()) ? null : date.toISOString(),
      image: null, region,
    }];
  });
}, 300_000);

export async function liveNews(region: 'all' | 'tr' | 'global', q: string): Promise<NewsItem[]> {
  const regions = region === 'all' ? (['tr', 'global'] as const) : [region];
  const settled = await Promise.allSettled(regions.map(newsFeed));
  const items = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []));
  if (!items.length) throw new Error('Haber kaynaklarına şu an ulaşılamıyor.');
  const words = q.toLocaleLowerCase('tr').split(/\s+/).filter(Boolean);
  return items
    .filter((n) => { const text = `${n.title} ${n.description}`.toLocaleLowerCase('tr'); return words.every((w) => text.includes(w)); })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 50);
}
