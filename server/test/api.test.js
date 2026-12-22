import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, state } from './helpers.js';

let app;
let call;
before(async () => { app = await startApp(); });
beforeEach(() => { state.down = []; state.calls = []; app.store.clear(); call = app.browser(); });
after(() => app.stop());

const get = (path) => call('GET', path);

describe('robustness', () => {
  const hostile = [
    ['GET', '/news?q=a&q=b'], ['GET', '/search?q=ab&q=cd'], ['GET', '/bist?sector=a&sector=b'],
    ['GET', '/stocks?market=evil'], ['GET', '/crypto/..%2F..%2Fping%3Fx%3D'], ['GET', '/forex/USD%26x/TRY/history'],
    ['GET', '/compare?assets=a&assets=b'], ['GET', '/stocks/%3Cscript%3E'],
    ['POST', '/risk/analyze', { items: { length: 1 } }], ['POST', '/scenario', { items: 'x' }],
    ['POST', '/scenario', { items: [], scenarios: null }], ['POST', '/portfolio', { items: [null] }],
    ['POST', '/alerts', []], ['POST', '/watchlist'], ['DELETE', '/alerts/abc'],
    ['POST', '/portfolio', { items: [{ type: 'stock', symbol: 'AAPL', name: 'x', amount: -1, buyPrice: 1 }] }],
  ];
  for (const [method, path, body] of hostile) {
    it(`${method} ${path} ${body === undefined ? '' : JSON.stringify(body)} → 400`, async () => {
      assert.equal((await call(method, path, body)).status, 400);
      assert.equal((await get('/health')).status, 200);
    });
  }

  it('rejects malformed JSON without leaking details', async () => {
    const res = await fetch(`${app.base}/alerts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'Geçersiz istek' });
  });

  it('answers unknown API routes with JSON 404', async () => {
    const res = await get('/nope');
    assert.equal(res.status, 404);
    assert.ok(res.body.error);
  });

  it('caps the page size', async () => {
    const { body } = await get('/bist/all?limit=9999&page=-3');
    assert.equal(body.limit, 50);
    assert.equal(body.page, 1);
    assert.equal(body.stocks.length, 50);
  });

  it('sets security headers and no CORS', async () => {
    const { headers } = await call('GET', '/health', undefined, { origin: 'https://evil.example' });
    assert.match(headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(headers.get('access-control-allow-origin'), null);
    assert.equal(headers.get('x-powered-by'), null);
  });

  it('blocks cross-site writes', async () => {
    const res = await call('POST', '/watchlist', { type: 'crypto', symbol: 'btc', name: 'x' }, { 'sec-fetch-site': 'cross-site' });
    assert.equal(res.status, 403);
  });

  it('rate limits', async () => {
    const limited = await startApp({ RATE_LIMIT: '3' });
    const c = limited.browser();
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await c('GET', '/meta')).status);
    await limited.stop();
    assert.deepEqual(codes, [200, 200, 200, 429]);
  });
});

describe('market data', () => {
  it('returns every endpoint', async () => {
    for (const p of ['/crypto/markets', '/crypto/global', '/crypto/bitcoin', '/crypto/onchain/bitcoin', '/stocks', '/stocks/THYAO.IS',
      '/bist', '/bist?sector=banka', '/bist/heatmap', '/banks', '/forex', '/metals', '/metals/gold', '/economic', '/macro/turkey',
      '/calendar', '/news', '/analysis', '/divergence', '/report/daily', '/compare?assets=crypto:bitcoin,metal:gold']) {
      assert.equal((await get(p)).status, 200, p);
    }
  });

  it('answers 503, not invented prices, when upstream is down', async () => {
    state.down = ['yahoo', 'coingecko', 'binance', 'frankfurter', 'er-api', 'gold-api', 'bloomberght'];
    for (const p of ['/bist', '/banks', '/stocks', '/economic', '/crypto/markets', '/crypto/global', '/forex', '/metals', '/tefas', '/news', '/analysis']) {
      const res = await get(p);
      assert.equal(res.status, 503, p);
      assert.ok(res.body.error);
    }
  });

  it('keeps the same shape for cached FX history', async () => {
    const a = await get('/forex/USD/TRY/history');
    const b = await get('/forex/USD/TRY/history');
    assert.deepEqual(a.body, b.body);
    assert.equal(a.body.history.length, 2);
  });

  it('fills currencies ECB does not publish', async () => {
    const { body } = await get('/forex');
    assert.equal(body.find((p) => p.quote === 'RUB').rate, 90);
    assert.equal(body.find((p) => p.base === 'EUR' && p.quote === 'TRY').rate, 40 / 0.9);
  });

  it('falls back to the chart endpoint when the Yahoo library fails', async () => {
    state.down = [];
    const { upstream } = await import('../lib/upstream.js');
    const original = upstream.yahooQuotes;
    upstream.yahooQuotes = async () => { throw new Error('crumb'); };
    try { assert.equal((await get('/stocks/AAPL')).body.price, 100); } finally { upstream.yahooQuotes = original; }
  });

  it('shares one upstream call between concurrent requests', async () => {
    await Promise.all([get('/banks'), get('/banks'), get('/banks')]);
    assert.equal(state.calls.filter((c) => c.startsWith('yahoo:')).length, 1);
  });

  it('strips HTML from coin descriptions', async () => {
    assert.equal((await get('/crypto/bitcoin')).body.description, 'Hi there');
  });

  it('gives news unique ids and drops unsafe links', async () => {
    const { body } = await get('/news?region=tr');
    assert.equal(body.length, 2);
    assert.equal(new Set(body.map((n) => n.id)).size, 2);
  });

  it('matches Turkish letters regardless of case or accents', async () => {
    for (const q of ['iş bankası', 'IS BANKASI', 'İŞ BANKASI']) {
      const { body } = await get(`/search?q=${encodeURIComponent(q)}`);
      assert.ok(body.some((r) => r.symbol === 'ISCTR.IS'), q);
    }
    assert.equal((await get(`/news?q=${encodeURIComponent('iş bankası')}`)).body.length, 1);
  });

  it('flags estimated dates and archived figures', async () => {
    const calendar = (await get('/calendar')).body;
    assert.ok(calendar.filter((e) => e.source === 'TÜİK').every((e) => e.estimated));
    assert.ok(calendar.some((e) => e.title === 'Core CPI' && !e.estimated));
    const { indicators } = (await get('/macro/turkey')).body;
    assert.ok(indicators.filter((i) => i.period.includes('2025') && i.source !== 'Dünya Bankası').every((i) => i.archived));
  });

  it('streams live ticks', async () => {
    const controller = new AbortController();
    const res = await fetch(`${app.base}/stream`, { signal: controller.signal });
    const { value } = await res.body.getReader().read();
    const tick = JSON.parse(new TextDecoder().decode(value).replace(/^data: /, ''));
    controller.abort();
    assert.equal(tick.btc.price, 100000);
    assert.equal(tick.usdTry, 40);
    assert.equal(tick.gold.price, 4000);
  });
});

describe('user data', () => {
  const alarm = (extra = {}) => ({ type: 'crypto', symbol: 'BTC', name: 'BTC', condition: 'above', target: 1, ...extra });

  it('isolates browsers from each other', async () => {
    const other = app.browser();
    const { body: created, setCookie } = await call('POST', '/alerts', alarm());
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.deepEqual((await other('GET', '/alerts')).body, []);
    await other('POST', '/alerts', alarm());
    await other('DELETE', `/alerts/${created.id}`);
    assert.equal((await get('/alerts')).body.length, 1);
  });

  it('does not create users for reads', async () => {
    assert.equal((await get('/portfolio')).setCookie, undefined);
  });

  it('never triggers an alarm on a missing price', async () => {
    await call('POST', '/alerts', alarm({ symbol: 'unknown-coin', condition: 'below', target: 50000 }));
    assert.deepEqual((await call('POST', '/alerts/check')).body.triggered, []);
  });

  it('triggers each alarm once, for the right FX pair', async () => {
    await call('POST', '/alerts', alarm({ type: 'forex', symbol: 'eur/try', target: 44 }));
    const { body } = await call('POST', '/alerts/check');
    assert.equal(body.triggered.length, 1);
    assert.equal(body.triggered[0].symbol, 'EUR-TRY');
    assert.equal((await call('POST', '/alerts/check')).body.triggered.length, 0);
  });

  it('values a mixed-currency portfolio correctly', async () => {
    await call('POST', '/portfolio', { items: [
      { type: 'stock', symbol: 'thyao', name: 'THY', amount: 10, buyPrice: 200 },
      { type: 'stock', symbol: 'AAPL', name: 'Apple', amount: 1, buyPrice: 100 },
      { type: 'crypto', symbol: 'BITCOIN', name: 'BTC', amount: 0.01, buyPrice: 50000 },
      { type: 'crypto', symbol: 'unknown-coin', name: '?', amount: 1, buyPrice: 5 },
    ] });
    const { body } = await get('/portfolio/value');
    // 3000 ₺ + 200 $ + 1000 $ at 40 ₺/$
    assert.equal(body.total.TRY, 3000 + 1200 * 40);
    assert.equal(body.total.USD, 3000 / 40 + 1200);
    assert.equal(body.cost.TRY, 2000 + 600 * 40);
    assert.equal(body.unpriced, 1);
    assert.equal(body.items[0].symbol, 'THYAO.IS');
    assert.equal(body.items[0].profitPercent, 50);
    assert.equal(body.items[3].profit, null);
  });

  it('computes risk and scenario from the actual holdings', async () => {
    const items = [{ type: 'crypto', symbol: 'bitcoin', name: 'BTC', amount: 1, buyPrice: 100 }];
    const risk = (await call('POST', '/risk/analyze', { items })).body;
    assert.equal(risk.breakdown.cryptoPct, 100);
    assert.equal(risk.profile, 'Agresif');
    const sc = (await call('POST', '/scenario', { items, scenarios: { cryptoChange: -10, usdChange: 10 } })).body;
    assert.equal(sc.currentTotal, 4000);
    assert.ok(Math.abs(sc.scenarioTotal - 4000 * 0.9 * 1.1) < 1e-6);
  });

  it('keeps the watchlist unique', async () => {
    await call('POST', '/watchlist', { type: 'crypto', symbol: 'btc', name: 'a' });
    await call('POST', '/watchlist', { type: 'crypto', symbol: 'bitcoin', name: 'b' });
    const { body } = await get('/watchlist/prices');
    assert.equal(body.length, 1);
    assert.equal(body[0].price, 100000);
  });

  it('stores signal snapshots per user', async () => {
    assert.equal((await call('POST', '/signals/snapshot')).status, 201);
    assert.equal((await get('/signals/history')).body.length, 1);
    assert.equal((await app.browser()('GET', '/signals/history')).body.length, 0);
  });
});

describe('accounts', () => {
  const cred = { username: 'Ayse.1', password: 'uzun-bir-parola' };

  it('registers, signs in elsewhere, merges and deletes', async () => {
    const watch = (symbol) => ({ type: 'crypto', symbol, name: symbol });
    await call('POST', '/watchlist', watch('bitcoin'));
    assert.equal((await call('POST', '/auth/register', cred)).status, 201);
    assert.equal((await get('/auth/me')).body.username, 'ayse.1');
    assert.equal((await get('/watchlist')).body.length, 1);

    const phone = app.browser();
    assert.equal((await phone('POST', '/auth/register', cred)).status, 409);
    assert.equal((await phone('POST', '/auth/login', { ...cred, password: 'yanlis-parola' })).status, 401);
    await phone('POST', '/watchlist', watch('bitcoin'));
    await phone('POST', '/watchlist', watch('ethereum'));
    assert.equal((await phone('POST', '/auth/login', cred)).status, 200);
    assert.equal((await phone('GET', '/watchlist')).body.length, 2);

    await phone('POST', '/auth/logout');
    assert.deepEqual((await phone('GET', '/watchlist')).body, []);
    assert.equal((await get('/watchlist')).body.length, 2);

    assert.equal((await call('POST', '/auth/delete', { password: 'yanlis-parola' })).status, 401);
    assert.equal((await call('POST', '/auth/delete', { password: cred.password })).status, 200);
    assert.equal((await phone('POST', '/auth/login', cred)).status, 401);
  });

  it('stores neither passwords nor session tokens in clear text', async () => {
    const { setCookie } = await call('POST', '/auth/register', { ...cred, username: 'mehmet' });
    const token = setCookie.split(';')[0].split('=')[1];
    const dump = JSON.stringify([
      app.db.sql('SELECT * FROM users').all(), app.db.sql('SELECT * FROM sessions').all(),
    ]);
    assert.ok(!dump.includes(cred.password));
    assert.ok(!dump.includes(token));
  });

  it('enforces credential rules and limits attempts', async () => {
    assert.equal((await call('POST', '/auth/register', { username: 'a', password: cred.password })).status, 400);
    assert.equal((await call('POST', '/auth/register', { username: 'abc', password: 'kisa' })).status, 400);
    const limited = await startApp({ AUTH_RATE_LIMIT: '2' });
    const c = limited.browser();
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await c('POST', '/auth/login', cred)).status);
    await limited.stop();
    assert.deepEqual(codes, [401, 401, 429]);
  });
});
