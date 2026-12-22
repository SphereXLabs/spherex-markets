/** Answers API calls inside the browser for the build without a backend. */
import { analyzeRisk, runScenario, valuePortfolio } from '../../../shared/portfolio.js';
import { getCalendar } from '../../../shared/calendar.js';
import { getTurkeyMacro } from '../../../shared/macro-turkey.js';
import { CRYPTO_ALIASES } from '../../../shared/symbols.js';
import type { Alert, PortfolioItem, ScenarioRequest, WatchlistItem } from '../api';
import { tr } from '../lib/i18n';
import * as live from './live';
import { BIST_STOCKS, ECONOMIC, GLOBAL_STOCKS, INDICES, SECTORS } from './universe';

const LS = { alerts: 'spherex-demo-alerts', watchlist: 'spherex-demo-watchlist', portfolio: 'spherex-portfolio' };
const ALL_STOCKS = [...GLOBAL_STOCKS, ...BIST_STOCKS];

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
const newId = () => crypto.randomUUID();

export function normalizeSymbol(type: string, raw: string): string {
  const s = raw.trim();
  if (type === 'crypto') return CRYPTO_ALIASES[s.toLowerCase()] || s.toLowerCase();
  if (type === 'metal') return s.toLowerCase();
  const up = s.toUpperCase();
  if (type === 'forex') return up.replace(/^([A-Z]{3})[-/]?([A-Z]{3})$/, '$1-$2');
  return BIST_STOCKS.some((b) => b.symbol === `${up}.IS`) ? `${up}.IS` : up;
}

const portfolio = () => read<{ items: PortfolioItem[] }>(LS.portfolio, { items: [] }).items
  .map((i) => ({ ...i, symbol: normalizeSymbol(i.type, i.symbol) }));

type Listed = (typeof BIST_STOCKS)[number];
const row = (s: Listed, q: live.Quote = live.NO_QUOTE) => ({
  ...s, price: q.price, change: q.change, changePercent: q.changePercent, volume: q.volume, high: q.high, low: q.low,
  marketCap: null, currency: q.currency || (s.symbol.endsWith('.IS') ? 'TRY' : 'USD'),
});

async function quoted(stocks: Listed[]) {
  const quotes = await live.liveQuotes(stocks.map((s) => s.symbol));
  return stocks.map((s) => row(s, quotes.get(s.symbol)));
}

const needsServer = () => { throw new Error(tr('Bu özellik yalnızca sunucu kurulumunda çalışır (bkz. README).')); };

type Handler = (args: { id: string; id2: string; params: URLSearchParams; body: never }) => unknown;

const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/auth\/me$/, () => ({ username: null })],
  ['GET', /^\/crypto\/markets$/, () => live.liveCryptoMarkets()],
  ['GET', /^\/crypto\/global$/, () => live.liveCryptoGlobal()],
  ['GET', /^\/crypto\/onchain\/([^/]+)$/, ({ id }) => live.liveOnchain(id)],
  ['GET', /^\/crypto\/([^/]+)$/, ({ id }) => live.liveCryptoDetail(id)],
  ['GET', /^\/forex$/, () => live.liveForexRates()],
  ['GET', /^\/forex\/([^/]+)\/([^/]+)\/history$/, ({ id, id2 }) => live.liveForexHistory(id, id2)],
  ['GET', /^\/stocks$/, ({ params }) => {
    const market = params.get('market');
    return quoted(market === 'BIST' ? BIST_STOCKS : market === 'global' ? GLOBAL_STOCKS : ALL_STOCKS);
  }],
  ['GET', /^\/stocks\/([^/]+)$/, async ({ id }) => {
    const symbol = normalizeSymbol('stock', id);
    const bist = symbol.endsWith('.IS');
    const info = [...ALL_STOCKS, ...INDICES.map((i) => ({ ...i, market: 'BIST', sector: null, type: null }))].find((s) => s.symbol === symbol)
      || { symbol, name: symbol, market: bist ? 'BIST' : 'Global', sector: null, type: null };
    const [quote, history] = await Promise.all([live.liveQuote(symbol), live.liveHistory(symbol).catch(() => [])]);
    if (quote.price == null) throw new Error(tr('Yahoo Finance verisine ulaşılamıyor'));
    return { ...row(info, quote), high52: quote.high52, low52: quote.low52, pe: null, history };
  }],
  ['GET', /^\/bist$/, async ({ params }) => {
    const sector = params.get('sector');
    const stocks = sector ? BIST_STOCKS.filter((s) => s.sector === sector) : BIST_STOCKS;
    const quotes = await live.liveQuotes([...INDICES, ...stocks].map((s) => s.symbol));
    return {
      indices: INDICES.map((i) => {
        const { price, change, changePercent } = quotes.get(i.symbol) || live.NO_QUOTE;
        return { ...i, price, change, changePercent, currency: 'TRY' };
      }),
      stocks: stocks.map((s) => row(s, quotes.get(s.symbol))), sectors: SECTORS, totalStocks: BIST_STOCKS.length,
    };
  }],
  ['GET', /^\/bist\/all$/, async ({ params }) => {
    const sector = params.get('sector');
    const stocks = await quoted(sector ? BIST_STOCKS.filter((s) => s.sector === sector) : BIST_STOCKS);
    return { stocks, total: stocks.length, page: 1, limit: 50, totalPages: 1 };
  }],
  ['GET', /^\/bist\/heatmap$/, async () => {
    const stocks = (await quoted(BIST_STOCKS)).filter((s) => s.changePercent != null);
    const sectors = Object.fromEntries(SECTORS.flatMap(({ id, label }) => {
      const list = stocks.filter((s) => s.sector === id);
      if (!list.length) return [];
      const avgChange = list.reduce((sum, s) => sum + (s.changePercent ?? 0), 0) / list.length;
      return [[id, { id, label, stocks: list, avgChange, count: list.length }]];
    }));
    return { sectors, stocks, totalCount: BIST_STOCKS.length };
  }],
  ['GET', /^\/banks$/, async () => {
    const index = { ...INDICES[2], name: 'BIST Banka Endeksi', market: 'BIST', sector: null, type: null };
    const [bankIndex, ...banks] = await quoted([index, ...BIST_STOCKS.filter((s) => s.sector === 'banka')]);
    return {
      banks: banks.map((b) => ({ ...b, bankType: b.type })), bankIndex: bankIndex.price ? bankIndex : null, totalBanks: banks.length,
    };
  }],
  ['GET', /^\/metals$/, async ({ params }) => {
    const { metals, usdTry } = await live.liveMetals();
    const category = params.get('category');
    return {
      metals: category ? metals.filter((m) => m.category === category) : metals, usdTry, totalMetals: metals.length,
      categories: [{ id: 'precious', label: 'Değerli Metaller', icon: '✨', count: metals.length }],
    };
  }],
  ['GET', /^\/metals\/([^/]+)$/, async ({ id }) => {
    const metal = (await live.liveMetals()).metals.find((m) => m.id === id);
    if (!metal) throw new Error(tr('Bilinmeyen metal'));
    const history = await live.liveHistory(metal.symbol).catch(() => []);
    return { ...metal, history, high52: null, low52: null, previousClose: null };
  }],
  ['GET', /^\/economic$/, async () => {
    const quotes = await live.liveQuotes(ECONOMIC.map((e) => e.id));
    return ECONOMIC.map((e) => {
      const { price, change, changePercent, currency } = quotes.get(e.id) || live.NO_QUOTE;
      return { ...e, price, change, changePercent, currency: currency || 'USD' };
    });
  }],
  ['GET', /^\/macro\/turkey$/, () => getTurkeyMacro(live.getJSON)],
  ['GET', /^\/calendar$/, () => getCalendar(live.getJSON)],
  ['GET', /^\/news$/, ({ params }) => live.liveNews((params.get('region') || 'all') as 'all' | 'tr' | 'global', params.get('q') || '')],
  ['GET', /^\/search$/, async ({ params }) => {
    const q = (params.get('q') || '').toLocaleLowerCase('tr');
    const hit = (s: { symbol: string; name: string }) => `${s.symbol} ${s.name}`.toLocaleLowerCase('tr').includes(q);
    const metals = [['gold', 'Altın', 'GC=F'], ['silver', 'Gümüş', 'SI=F'], ['platinum', 'Platin', 'PL=F'], ['palladium', 'Paladyum', 'PA=F']]
      .map(([id, name, symbol]) => ({ type: 'metal', id, name, symbol }));
    return [
      ...ALL_STOCKS.filter(hit).map((s) => ({ type: 'stock', id: s.symbol, name: s.name, symbol: s.symbol, market: s.market })),
      ...metals.filter(hit),
      ...await live.liveCryptoSearch(q).catch(() => []),
    ];
  }],
  ['GET', /^\/compare$/, ({ params }) => Promise.all((params.get('assets') || '').split(',').map(async (asset) => {
    const i = asset.indexOf(':');
    const type = asset.slice(0, i);
    const symbol = normalizeSymbol(type, asset.slice(i + 1));
    const yahoo = type === 'metal' ? ({ gold: 'GC=F', silver: 'SI=F', platinum: 'PL=F', palladium: 'PA=F' })[symbol] || symbol : symbol;
    const [quote, history] = await Promise.all([
      live.priceAsset(type, symbol),
      type === 'crypto' ? live.coinHistory(symbol) : live.liveHistory(yahoo),
    ]);
    const base = history[0]?.price;
    return {
      id: symbol, type, name: ALL_STOCKS.find((s) => s.symbol === symbol)?.name || symbol,
      price: quote.price, currency: quote.currency, change24h: quote.change,
      history: base ? history.map((h) => ({ time: h.time, price: (h.price / base - 1) * 100 })) : [],
    };
  }))],

  // ─── Personal data lives in this browser ───────────────────────
  ['GET', /^\/portfolio$/, () => ({ items: portfolio() })],
  ['POST', /^\/portfolio$/, ({ body }) => {
    const { items } = body as { items: PortfolioItem[] };
    write(LS.portfolio, { items });
    return { items: portfolio() };
  }],
  ['GET', /^\/portfolio\/value$/, async () => {
    const items = portfolio();
    const [prices, rates] = await Promise.all([
      Promise.all(items.map((i) => live.priceAsset(i.type, i.symbol))),
      live.usdRates().then((r) => r.rates).catch(() => null),
    ]);
    return valuePortfolio(items, prices, rates);
  }],
  ['POST', /^\/risk\/analyze$/, async ({ body }) => (
    analyzeRisk((body as { items: PortfolioItem[] }).items, (await live.usdRates()).rates)
  )],
  ['POST', /^\/scenario$/, async ({ body }) => {
    const { items, scenarios } = body as ScenarioRequest;
    const all = { usdChange: 0, bistChange: 0, goldChange: 0, cryptoChange: 0, ...scenarios };
    return runScenario(items, all, (await live.usdRates()).rates);
  }],
  ['GET', /^\/alerts$/, () => read<Alert[]>(LS.alerts, [])],
  ['POST', /^\/alerts$/, ({ body }) => {
    const input = body as Alert;
    const alert: Alert = {
      ...input, symbol: normalizeSymbol(input.type, input.symbol), id: newId(), createdAt: new Date().toISOString(), triggered: false,
    };
    write(LS.alerts, [...read<Alert[]>(LS.alerts, []), alert]);
    return alert;
  }],
  ['POST', /^\/alerts\/check$/, async () => {
    const pending = read<Alert[]>(LS.alerts, []).filter((a) => !a.triggered);
    const prices = await Promise.all(pending.map((a) => live.priceAsset(a.type, a.symbol)));
    const triggered = pending.flatMap((a, i): Alert[] => {
      const { price } = prices[i];
      if (price == null || (a.condition === 'above' ? price < a.target : price > a.target)) return [];
      return [{ ...a, triggered: true, triggeredAt: new Date().toISOString(), triggeredPrice: price }];
    });
    if (triggered.length) {
      // Re-read: the list may have changed while prices were loading.
      write(LS.alerts, read<Alert[]>(LS.alerts, []).map((a) => triggered.find((t) => t.id === a.id) || a));
    }
    return { triggered, checked: pending.length };
  }],
  ['DELETE', /^\/alerts\/([^/]+)$/, ({ id }) => {
    write(LS.alerts, read<Alert[]>(LS.alerts, []).filter((a) => a.id !== id));
    return { ok: true };
  }],
  ['POST', /^\/watchlist$/, ({ body }) => {
    const input = body as WatchlistItem;
    const list = read<WatchlistItem[]>(LS.watchlist, []);
    const item = { ...input, symbol: normalizeSymbol(input.type, input.symbol), id: newId(), addedAt: new Date().toISOString() };
    const next = list.some((w) => w.type === item.type && w.symbol === item.symbol) ? list : [...list, item];
    write(LS.watchlist, next);
    return next;
  }],
  ['DELETE', /^\/watchlist\/([^/]+)$/, ({ id }) => {
    const next = read<WatchlistItem[]>(LS.watchlist, []).filter((w) => w.id !== id);
    write(LS.watchlist, next);
    return next;
  }],
  ['GET', /^\/watchlist\/prices$/, () => Promise.all(read<WatchlistItem[]>(LS.watchlist, []).map(async (w) => (
    { ...w, ...await live.priceAsset(w.type, normalizeSymbol(w.type, w.symbol)) }
  )))],
];

/** Analysis, reports, funds and accounts have no honest browser-only version. */
export async function resolve(method: string, endpoint: string, body?: unknown): Promise<unknown> {
  const [path, search = ''] = endpoint.split('?');
  for (const [m, pattern, handler] of routes) {
    const match = m === method && pattern.exec(path);
    if (match) {
      const [id = '', id2 = ''] = match.slice(1).map(decodeURIComponent);
      return handler({ id, id2, params: new URLSearchParams(search), body: body as never });
    }
  }
  return needsServer();
}
