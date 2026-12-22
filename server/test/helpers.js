/** Starts the app against a fake upstream; no test touches the network. */
import { createApp } from '../index.js';
import { upstream } from '../lib/upstream.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const PRICES = { 'THYAO.IS': [300, 290, 'TRY'], AAPL: [200, 198, 'USD'], 'GC=F': [4000, 3960, 'USD'], 'XU100.IS': [10000, 9900, 'TRY'], '^VIX': [16, 17, 'USD'] };

/** `state.down` lists host fragments that should fail. */
export const state = { down: [], calls: [] };

function yahooRow(symbol) {
  const known = PRICES[symbol] || (symbol.endsWith('.IS') ? [50, 49, 'TRY'] : [100, 99, 'USD']);
  return { price: known[0], prev: known[1], currency: known[2] };
}

upstream.yahooQuotes = async (symbols) => {
  state.calls.push(`yahoo:${symbols.join(',')}`);
  if (state.down.includes('yahoo')) throw new Error('down');
  return symbols.filter((s) => s !== 'NOPE').map((symbol) => {
    const { price, prev, currency } = yahooRow(symbol);
    return {
      symbol, currency, regularMarketPrice: price, regularMarketChange: price - prev,
      regularMarketChangePercent: (price / prev - 1) * 100, regularMarketVolume: 4e6, averageDailyVolume3Month: 1e6,
    };
  });
};

upstream.fetch = async (raw) => {
  const url = new URL(raw);
  state.calls.push(url.href);
  if (state.down.some((d) => url.host.includes(d))) return json({}, 500);
  if (url.host.includes('frankfurter')) {
    return url.pathname.includes('..')
      ? json({ rates: { '2026-12-01': { TRY: 40 }, '2026-12-02': { TRY: 41 } } })
      : json({ date: '2026-12-21', rates: { TRY: 40, EUR: 0.9, GBP: 0.8, JPY: 150, CHF: 0.9, CNY: 7 } });
  }
  if (url.host.includes('er-api')) return json({ rates: { TRY: 39, RUB: 90, SAR: 3.75 } });
  if (url.host.includes('yahoo')) {
    return json({ chart: { result: [{ meta: { regularMarketPrice: 100, chartPreviousClose: 99, currency: 'USD' }, timestamp: [1, 2], indicators: { quote: [{ close: [10, 11], volume: [1, null] }] } }] } });
  }
  if (url.host.includes('coingecko')) {
    if (url.pathname.endsWith('/coins/markets')) {
      return json([{ id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', current_price: 100000, market_cap: 2e12, total_volume: 5e10, price_change_percentage_24h: 2 }]);
    }
    if (url.pathname.endsWith('/global')) return json({ data: { market_cap_percentage: { btc: 55, eth: 12 }, total_market_cap: { usd: 3e12 }, total_volume: { usd: 1e11 } } });
    if (url.pathname.endsWith('/market_chart')) return json({ prices: [[1, 10], [2, 12]] });
    if (url.pathname.endsWith('/simple/price')) return json({});
    if (url.pathname.endsWith('/search')) return json({ coins: [] });
    if (url.pathname.endsWith('/bitcoin')) return json({ id: 'bitcoin', name: 'Bitcoin', symbol: 'btc', description: { en: 'Hi <img src=x onerror=alert(1)> there' }, market_data: { current_price: { usd: 100000 } } });
    return json({}, 404);
  }
  if (url.host.includes('alternative.me')) return json({ data: [{ value: '40', timestamp: '1700000000' }] });
  if (url.host.includes('bloomberght')) {
    return new Response(`<rss version="2.0"><channel><title>t</title>
      <item><title>İş Bankası rekor kâr açıkladı</title><link>https://example.com/1</link><pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title>Altın yükseliş gösterdi</title><link>https://example.com/2</link><pubDate>Mon, 21 Dec 2026 11:00:00 GMT</pubDate></item>
      <item><title>Kötü bağlantı</title><link>javascript:alert(1)</link></item></channel></rss>`);
  }
  if (url.host.includes('faireconomy')) return json([{ title: 'Core CPI', country: 'USD', impact: 'High', date: new Date(Date.now() + 86_400_000).toISOString() }]);
  if (url.host.includes('worldbank')) return json([{}, [{ date: '2025', value: 35 }, { date: '2024', value: 58 }]]);
  return json({}, 404);
};

export async function startApp(env = {}) {
  state.down = [];
  state.calls = [];
  const instance = createApp({ dbFile: ':memory:', env: { RATE_LIMIT: '10000', AUTH_RATE_LIMIT: '1000', ...env } });
  const server = await new Promise((resolve) => { const s = instance.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  /** A browser: keeps its own cookie. */
  function browser() {
    let cookie = '';
    return async function call(method, path, body, headers = {}) {
      const res = await fetch(base + path, {
        method,
        headers: { ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const set = res.headers.getSetCookie()[0];
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let data = text;
      try { data = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, headers: res.headers, body: data, setCookie: set };
    };
  }
  return {
    base, browser, store: instance.store, db: instance.db,
    stop: async () => { server.closeAllConnections(); await new Promise((r) => { server.close(r); }); instance.close(); },
  };
}
