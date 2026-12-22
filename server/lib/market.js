/** Market data: quotes, history, FX, crypto and metals. Missing values are null, never 0. */
import { COINGECKO, fetchJSON, upstream, withTimeout } from './upstream.js';
import { ALL_METALS, TROY_OUNCE_GRAMS } from '../data/metals.js';

export const FOREX_PAIRS = [
  { base: 'USD', quote: 'TRY', name: 'Dolar/TL' },
  { base: 'EUR', quote: 'TRY', name: 'Euro/TL' },
  { base: 'GBP', quote: 'TRY', name: 'Sterlin/TL' },
  { base: 'EUR', quote: 'USD', name: 'Euro/Dolar' },
  { base: 'GBP', quote: 'USD', name: 'Sterlin/Dolar' },
  { base: 'USD', quote: 'JPY', name: 'Dolar/Yen' },
  { base: 'USD', quote: 'CHF', name: 'Dolar/Frank' },
  { base: 'USD', quote: 'CNY', name: 'Dolar/Yuan' },
  { base: 'USD', quote: 'RUB', name: 'Dolar/Ruble' },
  { base: 'USD', quote: 'SAR', name: 'Dolar/Riyal' },
];

const BINANCE_COINS = [
  ['BTCUSDT', 'bitcoin', 'Bitcoin'], ['ETHUSDT', 'ethereum', 'Ethereum'], ['BNBUSDT', 'binancecoin', 'BNB'],
  ['SOLUSDT', 'solana', 'Solana'], ['XRPUSDT', 'ripple', 'XRP'], ['ADAUSDT', 'cardano', 'Cardano'],
  ['AVAXUSDT', 'avalanche-2', 'Avalanche'], ['DOGEUSDT', 'dogecoin', 'Dogecoin'], ['DOTUSDT', 'polkadot', 'Polkadot'],
  ['LINKUSDT', 'chainlink', 'Chainlink'], ['LTCUSDT', 'litecoin', 'Litecoin'], ['UNIUSDT', 'uniswap', 'Uniswap'],
  ['ATOMUSDT', 'cosmos', 'Cosmos'], ['NEARUSDT', 'near', 'NEAR'],
];

const positive = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null);
const finite = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);

/** Runs `fn` over `items` with at most `limit` in flight. */
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

export function createMarket(store, { cacheTtl = 60 } = {}) {
  // ─── Yahoo ───────────────────────────────────────────────────────
  async function chartQuote(symbol) {
    const data = await fetchJSON(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`
    );
    const meta = data?.chart?.result?.[0]?.meta;
    const price = positive(meta?.regularMarketPrice);
    if (!price) throw new Error(`${symbol}: fiyat yok`);
    const prev = positive(meta.chartPreviousClose) ?? positive(meta.previousClose);
    return {
      symbol,
      regularMarketPrice: price,
      regularMarketChange: prev ? price - prev : null,
      regularMarketChangePercent: prev ? ((price - prev) / prev) * 100 : null,
      regularMarketVolume: finite(meta.regularMarketVolume),
      currency: meta.currency,
      regularMarketDayHigh: finite(meta.regularMarketDayHigh),
      regularMarketDayLow: finite(meta.regularMarketDayLow),
      fiftyTwoWeekHigh: finite(meta.fiftyTwoWeekHigh),
      fiftyTwoWeekLow: finite(meta.fiftyTwoWeekLow),
      shortName: meta.shortName || symbol,
    };
  }

  /** Quotes in the order of `symbols`; null where no source had a price. */
  async function fetchQuotes(symbols) {
    const wanted = [...new Set(symbols)].sort();
    const found = await store.load(`quotes:${wanted.join(',')}`, cacheTtl, async () => {
      const map = new Map();
      for (let i = 0; i < wanted.length; i += 50) {
        try {
          const rows = await withTimeout(upstream.yahooQuotes(wanted.slice(i, i + 50)), 8000);
          for (const q of rows || []) if (positive(q?.regularMarketPrice)) map.set(q.symbol, q);
        } catch { break; /* fall back to the chart endpoint below */ }
      }
      let failures = 0;
      await pool(wanted.filter((s) => !map.has(s)), 8, async (symbol) => {
        if (failures >= 8 && map.size === 0) return; // Yahoo is down: stop hammering it
        try { map.set(symbol, await chartQuote(symbol)); } catch { failures += 1; }
      });
      if (!map.size) throw new Error('Yahoo Finance yanıt vermedi');
      return map;
    });
    return symbols.map((s) => found.get(s) || null);
  }

  /** Like fetchQuotes, but an unreachable source yields nulls instead of throwing. */
  const tryQuotes = (symbols) => fetchQuotes(symbols).catch(() => symbols.map(() => null));

  async function fetchQuote(symbol) {
    const [q] = await fetchQuotes([symbol]);
    return q;
  }

  async function fetchHistory(symbol, range = '3mo') {
    const data = await fetchJSON(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}`
    );
    const result = data?.chart?.result?.[0];
    const { close = [], volume = [] } = result?.indicators?.quote?.[0] || {};
    return (result?.timestamp || [])
      .map((t, i) => ({ time: t * 1000, price: close[i], volume: volume[i] ?? 0 }))
      .filter((d) => d.price > 0);
  }

  function mapStock(stock, quote) {
    return {
      symbol: stock.symbol,
      name: stock.name,
      market: stock.market || 'BIST',
      sector: stock.sector || null,
      type: stock.type || null,
      price: positive(quote?.regularMarketPrice),
      change: finite(quote?.regularMarketChange),
      changePercent: finite(quote?.regularMarketChangePercent),
      volume: finite(quote?.regularMarketVolume),
      marketCap: positive(quote?.marketCap),
      currency: quote?.currency || (stock.symbol.endsWith('.IS') ? 'TRY' : 'USD'),
      high: positive(quote?.regularMarketDayHigh),
      low: positive(quote?.regularMarketDayLow),
    };
  }

  // ─── FX ──────────────────────────────────────────────────────────
  /** Units of each currency per 1 USD. */
  const usdRates = () => store.load('usd-rates', 300, async () => {
    const [ecb, er] = await Promise.allSettled([
      fetchJSON('https://api.frankfurter.app/latest?from=USD'),
      fetchJSON('https://open.er-api.com/v6/latest/USD'),
    ]);
    // ECB (Frankfurter) wins; ER-API fills currencies ECB does not publish (RUB, SAR).
    const rates = { ...(er.value?.rates || {}), ...(ecb.value?.rates || {}), USD: 1 };
    if (!positive(rates.TRY)) throw new Error('Döviz kaynakları yanıt vermedi');
    const erDate = er.value?.time_last_update_unix;
    return {
      rates,
      date: ecb.value?.date || (erDate ? new Date(erDate * 1000).toISOString().slice(0, 10) : null),
    };
  });

  const cross = (rates, base, quote) => (
    positive(rates[base]) && positive(rates[quote]) ? rates[quote] / rates[base] : null
  );

  async function forexRates() {
    const { rates, date } = await usdRates();
    return FOREX_PAIRS.map((p) => ({ ...p, rate: cross(rates, p.base, p.quote), date }));
  }

  async function usdTry() {
    try { return (await usdRates()).rates.TRY; } catch { return null; }
  }

  async function forexHistory(base, quote, days = 90) {
    const day = (ms) => new Date(ms).toISOString().slice(0, 10);
    const data = await fetchJSON(
      `https://api.frankfurter.app/${day(Date.now() - days * 86_400_000)}..${day(Date.now())}?from=${base}&to=${quote}`
    );
    const history = Object.entries(data.rates || {})
      .map(([date, r]) => ({ time: Date.parse(date), price: r[quote] }))
      .filter((d) => d.price > 0);
    return { base, quote, history };
  }

  // ─── Crypto ──────────────────────────────────────────────────────
  async function binanceMarkets() {
    const symbols = JSON.stringify(BINANCE_COINS.map(([s]) => s));
    const tickers = await fetchJSON(`https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbols)}`);
    const bySymbol = new Map(tickers.map((t) => [t.symbol, t]));
    const rows = BINANCE_COINS.flatMap(([symbol, id, name]) => {
      const t = bySymbol.get(symbol);
      const price = positive(Number(t?.lastPrice));
      return price ? [{
        id, name, symbol: symbol.replace('USDT', '').toLowerCase(), image: '',
        current_price: price, market_cap: null, total_volume: finite(Number(t.quoteVolume)),
        price_change_percentage_24h: finite(Number(t.priceChangePercent)),
        sparkline_in_7d: { price: [] },
      }] : [];
    });
    if (!rows.length) throw new Error('Binance boş döndü');
    return rows;
  }

  // CoinGecko first: it also carries market cap and the 7-day sparkline.
  const cryptoMarkets = () => store.load('crypto-markets', cacheTtl, async () => {
    try {
      return await fetchJSON(`${COINGECKO}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1&sparkline=true&price_change_percentage=1h,24h,7d`);
    } catch {
      return binanceMarkets();
    }
  });

  const cryptoGlobal = () => store.load('crypto-global', cacheTtl, async () => (await fetchJSON(`${COINGECKO}/global`)).data);

  async function coinPrice(id) {
    const listed = (await cryptoMarkets().catch(() => [])).find((c) => c.id === id);
    if (listed) return { price: positive(listed.current_price), change: finite(listed.price_change_percentage_24h) };
    return store.load(`coin-price:${id}`, cacheTtl, async () => {
      const d = await fetchJSON(`${COINGECKO}/simple/price?ids=${id}&vs_currencies=usd&include_24hr_change=true`);
      return { price: positive(d[id]?.usd), change: finite(d[id]?.usd_24h_change) };
    });
  }

  // ─── Metals ──────────────────────────────────────────────────────
  async function metalQuotes(metals) {
    const quotes = await tryQuotes(metals.map((m) => m.symbol));
    return Promise.all(metals.map(async (metal, i) => {
      const code = { gold: 'XAU', silver: 'XAG' }[metal.id];
      if (quotes[i] || !code) return quotes[i];
      try {
        const spot = await fetchJSON(`https://api.gold-api.com/price/${code}`);
        return positive(spot?.price) ? { regularMarketPrice: spot.price } : null;
      } catch { return null; }
    }));
  }

  function mapMetal(metal, quote, tryRate) {
    const price = positive(quote?.regularMarketPrice);
    const change = finite(quote?.regularMarketChange);
    const { gramConversion, ...meta } = metal;
    const row = {
      ...meta, price, change,
      changePercent: finite(quote?.regularMarketChangePercent),
      high: positive(quote?.regularMarketDayHigh),
      low: positive(quote?.regularMarketDayLow),
      volume: finite(quote?.regularMarketVolume),
      currency: 'USD',
      previousClose: price && change != null ? price - change : null,
    };
    if (gramConversion && price) {
      row.pricePerGramUsd = price / TROY_OUNCE_GRAMS;
      if (tryRate) {
        row.pricePerGramTry = row.pricePerGramUsd * tryRate;
        row.pricePerOunceTry = price * tryRate;
      }
    }
    return row;
  }

  // ─── One price for any asset ─────────────────────────────────────
  /** `{ price, change, currency }`; price is null when it could not be fetched. */
  async function priceAsset({ type, symbol }) {
    try {
      if (type === 'crypto') return { ...(await coinPrice(symbol)), currency: 'USD' };
      if (type === 'forex') {
        const [base, quote] = symbol.split('-');
        return { price: cross((await usdRates()).rates, base, quote), change: null, currency: quote };
      }
      if (type === 'metal') {
        const metal = ALL_METALS.find((m) => m.id === symbol);
        const [q] = await metalQuotes([metal]);
        return { price: positive(q?.regularMarketPrice), change: finite(q?.regularMarketChangePercent), currency: 'USD' };
      }
      const q = await fetchQuote(symbol);
      if (q?.currency === 'GBp') { // London quotes in pence
        return { price: positive(q.regularMarketPrice / 100), change: finite(q.regularMarketChangePercent), currency: 'GBP' };
      }
      return {
        price: positive(q?.regularMarketPrice),
        change: finite(q?.regularMarketChangePercent),
        currency: q?.currency || (symbol.endsWith('.IS') ? 'TRY' : 'USD'),
      };
    } catch {
      return { price: null, change: null, currency: type === 'stock' && symbol.endsWith('.IS') ? 'TRY' : 'USD' };
    }
  }

  const priceAssets = (assets) => pool(assets, 6, priceAsset);

  return {
    fetchQuotes, tryQuotes, fetchQuote, fetchHistory, mapStock,
    usdRates, forexRates, usdTry, forexHistory,
    cryptoMarkets, cryptoGlobal, metalQuotes, mapMetal, priceAsset, priceAssets,
  };
}
