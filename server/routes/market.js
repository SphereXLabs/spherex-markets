import { Router } from 'express';
import {
  TURKISH_BANKS, BIST_INDICES, BIST_STOCKS, ALL_STOCKS,
  TURKISH_NEWS_FEEDS, GLOBAL_NEWS_FEEDS, SECTOR_LABELS,
} from '../data/turkey.js';
import { ALL_METALS, METAL_CATEGORIES } from '../data/metals.js';
import { BIST_FULL_STOCKS, BIST_FULL_COUNT } from '../data/bist-full.js';
import { getCalendar } from '../../shared/calendar.js';
import { getTurkeyMacro } from '../../shared/macro-turkey.js';
import { COINGECKO, fetchJSON } from '../lib/upstream.js';
import { fetchNews, fold, safeUrl, stripHtml } from '../lib/news.js';
import { HttpError } from '../lib/respond.js';
import * as v from '../lib/validate.js';

const ECONOMIC = [
  { id: '^GSPC', name: 'S&P 500', type: 'index' },
  { id: '^DJI', name: 'Dow Jones', type: 'index' },
  { id: '^IXIC', name: 'NASDAQ', type: 'index' },
  { id: 'XU100.IS', name: 'BIST 100', type: 'index' },
  { id: 'XU030.IS', name: 'BIST 30', type: 'index' },
  { id: 'XBANK.IS', name: 'BIST Banka', type: 'index' },
  { id: 'XUSIN.IS', name: 'BIST Sınai', type: 'index' },
  { id: '^VIX', name: 'VIX (Korku Endeksi)', type: 'volatility' },
  { id: 'CL=F', name: 'Ham Petrol (WTI)', type: 'commodity' },
  { id: 'BZ=F', name: 'Brent Petrol', type: 'commodity' },
  { id: 'NG=F', name: 'Doğalgaz', type: 'commodity' },
  { id: 'ZW=F', name: 'Buğday', type: 'commodity' },
  { id: 'DX-Y.NYB', name: 'Dolar Endeksi (DXY)', type: 'index' },
  { id: '^TNX', name: 'ABD 10Y Tahvil Faizi', type: 'bond' },
  { id: 'BTC-USD', name: 'Bitcoin', type: 'crypto' },
];

const FEEDS = [
  ...TURKISH_NEWS_FEEDS.map((f) => ({ ...f, region: 'tr' })),
  ...GLOBAL_NEWS_FEEDS.map((f) => ({ ...f, region: 'global' })),
];

const MAX_STREAMS = 500;
const MAX_STREAMS_PER_IP = 20;
const STREAM_INTERVAL_MS = 10_000;

export function marketRoutes({ store, market, getAnalysis }) {
  const router = Router();
  const sectors = Object.keys(SECTOR_LABELS);

  // ─── Crypto ──────────────────────────────────────────────────────
  router.get('/crypto/markets', (_req, res) => store.send(res, 'view:crypto-markets', 30, market.cryptoMarkets));
  router.get('/crypto/global', (_req, res) => store.send(res, 'view:crypto-global', 30, market.cryptoGlobal));

  router.get('/crypto/onchain/:id', (req, res) => {
    const id = v.coinId(req.params.id);
    return store.send(res, `onchain:${id}`, 300, async () => {
      const d = await fetchJSON(`${COINGECKO}/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false`);
      const cap = d.market_data?.market_cap?.usd || null;
      const volume = d.market_data?.total_volume?.usd ?? null;
      return {
        id, name: d.name, marketCap: cap, volume24h: volume,
        volumeToMcap: cap && volume != null ? (volume / cap) * 100 : null,
        circulatingSupply: d.market_data?.circulating_supply ?? null,
        maxSupply: d.market_data?.max_supply ?? null,
        sentiment: d.sentiment_votes_up_percentage ?? null,
      };
    });
  });

  router.get('/crypto/:id', (req, res) => {
    const id = v.coinId(req.params.id);
    return store.send(res, `crypto:${id}`, 120, async () => {
      const [detail, chart] = await Promise.all([
        fetchJSON(`${COINGECKO}/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false`),
        fetchJSON(`${COINGECKO}/coins/${id}/market_chart?vs_currency=usd&days=90`).catch(() => null),
      ]);
      const m = detail.market_data || {};
      return {
        id: detail.id, name: detail.name, symbol: detail.symbol,
        image: safeUrl(detail.image?.large) || '',
        description: stripHtml(detail.description?.en).slice(0, 500),
        marketCap: m.market_cap?.usd ?? null, volume: m.total_volume?.usd ?? null,
        price: m.current_price?.usd ?? null,
        change24h: m.price_change_percentage_24h ?? null, change7d: m.price_change_percentage_7d ?? null,
        ath: m.ath?.usd ?? null, atl: m.atl?.usd ?? null,
        history: (chart?.prices || []).map(([time, price]) => ({ time, price })),
      };
    });
  });

  // ─── Stocks ──────────────────────────────────────────────────────
  const quoted = async (stocks) => {
    const quotes = await market.fetchQuotes(stocks.map((s) => s.symbol));
    return stocks.map((s, i) => market.mapStock(s, quotes[i]));
  };

  router.get('/stocks', (req, res) => {
    const which = v.oneOf(req.query.market, ['BIST', 'global'], 'all');
    const stocks = which === 'BIST' ? BIST_STOCKS
      : which === 'global' ? ALL_STOCKS.filter((s) => s.market !== 'BIST') : ALL_STOCKS;
    return store.send(res, `stocks:${which}`, 90, () => quoted(stocks));
  });

  router.get('/stocks/:symbol', (req, res) => {
    const symbol = v.stockSymbol(req.params.symbol);
    return store.send(res, `stock:${symbol}`, 120, async () => {
      const [quote, history] = await Promise.all([
        market.fetchQuote(symbol),
        market.fetchHistory(symbol).catch(() => []),
      ]);
      if (!quote) throw new HttpError(404, 'Hisse bulunamadı');
      const info = ALL_STOCKS.find((s) => s.symbol === symbol)
        || BIST_FULL_STOCKS.find((s) => s.symbol === symbol)
        || BIST_INDICES.find((s) => s.symbol === symbol)
        || { symbol, name: quote.shortName || symbol, market: symbol.endsWith('.IS') ? 'BIST' : 'Global' };
      return {
        ...market.mapStock(info, quote),
        high52: quote.fiftyTwoWeekHigh ?? null,
        low52: quote.fiftyTwoWeekLow ?? null,
        pe: quote.trailingPE ?? null,
        history,
      };
    });
  });

  router.get('/bist', (req, res) => {
    const sector = v.oneOf(req.query.sector, sectors, '');
    const stocks = sector ? BIST_STOCKS.filter((s) => s.sector === sector) : BIST_STOCKS;
    return store.send(res, `bist:${sector || 'all'}`, 90, async () => {
      const rows = await quoted([...BIST_INDICES, ...stocks]);
      return {
        indices: BIST_INDICES.map((ind, i) => ({
          ...ind, price: rows[i].price, change: rows[i].change, changePercent: rows[i].changePercent, currency: 'TRY',
        })),
        stocks: rows.slice(BIST_INDICES.length),
        sectors: sectors.map((id) => ({ id, label: SECTOR_LABELS[id], count: BIST_STOCKS.filter((s) => s.sector === id).length })),
        totalStocks: BIST_STOCKS.length,
      };
    });
  });

  router.get('/bist/all', (req, res) => {
    const sector = v.oneOf(req.query.sector, [...sectors, 'diger'], '');
    const stocks = sector ? BIST_FULL_STOCKS.filter((s) => s.sector === sector) : BIST_FULL_STOCKS;
    const limit = v.queryInt(req.query.limit, { min: 1, max: 50, fallback: 50 });
    const totalPages = Math.max(1, Math.ceil(stocks.length / limit));
    const page = v.queryInt(req.query.page, { min: 1, max: totalPages, fallback: 1 });
    return store.send(res, `bist-all:${sector}:${page}:${limit}`, 90, async () => ({
      stocks: await quoted(stocks.slice((page - 1) * limit, page * limit)),
      total: stocks.length, page, limit, totalPages,
    }));
  });

  router.get('/bist/heatmap', (_req, res) => store.send(res, 'heatmap', 120, async () => {
    const stocks = (await quoted(BIST_FULL_STOCKS.slice(0, 80))).filter((s) => s.changePercent != null);
    const groups = {};
    for (const s of stocks) {
      groups[s.sector] ||= { id: s.sector, label: SECTOR_LABELS[s.sector] || s.sector, stocks: [], count: 0, avgChange: 0 };
      groups[s.sector].stocks.push(s);
    }
    for (const g of Object.values(groups)) {
      g.count = g.stocks.length;
      g.avgChange = g.stocks.reduce((sum, s) => sum + s.changePercent, 0) / g.count;
    }
    return { sectors: groups, stocks, totalCount: BIST_FULL_COUNT };
  }));

  router.get('/banks', (_req, res) => store.send(res, 'banks', 90, async () => {
    const [index, ...banks] = await quoted([
      { symbol: 'XBANK.IS', name: 'BIST Banka Endeksi' },
      ...TURKISH_BANKS.map((b) => ({ ...b, market: 'BIST' })),
    ]);
    return {
      banks: banks.map((b) => ({ ...b, bankType: b.type })),
      bankIndex: index.price ? index : null,
      totalBanks: banks.length,
    };
  }));

  // ─── FX & metals ─────────────────────────────────────────────────
  router.get('/forex', (_req, res) => store.send(res, 'forex', 300, market.forexRates));

  router.get('/forex/:base/:quote/history', (req, res) => {
    const base = v.currencyCode(req.params.base);
    const quote = v.currencyCode(req.params.quote);
    return store.send(res, `fx-history:${base}:${quote}`, 3600, () => market.forexHistory(base, quote));
  });

  router.get('/metals', (req, res) => {
    const category = v.oneOf(req.query.category, Object.keys(METAL_CATEGORIES), 'all');
    const metals = category === 'all' ? ALL_METALS : ALL_METALS.filter((m) => m.category === category);
    return store.send(res, `metals:${category}`, 120, async () => {
      const [quotes, usdTry] = await Promise.all([market.metalQuotes(metals), market.usdTry()]);
      if (!quotes.some(Boolean)) throw new Error('Metal fiyatı alınamadı');
      return {
        metals: metals.map((m, i) => market.mapMetal(m, quotes[i], usdTry)),
        categories: Object.entries(METAL_CATEGORIES).map(([id, meta]) => ({
          id, ...meta, count: ALL_METALS.filter((m) => m.category === id).length,
        })),
        usdTry,
        totalMetals: ALL_METALS.length,
      };
    });
  });

  router.get('/metals/:id', (req, res) => {
    const id = v.metalId(req.params.id);
    const metal = ALL_METALS.find((m) => m.id === id);
    return store.send(res, `metal:${id}`, 180, async () => {
      const [[quote], history, usdTry] = await Promise.all([
        market.metalQuotes([metal]), market.fetchHistory(metal.symbol).catch(() => []), market.usdTry(),
      ]);
      if (!quote) throw new Error('Metal fiyatı alınamadı');
      return {
        ...market.mapMetal(metal, quote, usdTry), history,
        high52: quote.fiftyTwoWeekHigh ?? null, low52: quote.fiftyTwoWeekLow ?? null,
      };
    });
  });

  // ─── Macro, calendar, funds ──────────────────────────────────────
  router.get('/economic', (_req, res) => store.send(res, 'economic', 120, async () => {
    const quotes = await market.fetchQuotes(ECONOMIC.map((e) => e.id));
    return ECONOMIC.map((e, i) => {
      const { price, change, changePercent, currency } = market.mapStock({ symbol: e.id }, quotes[i]);
      return { ...e, price, change, changePercent, currency };
    });
  }));

  router.get('/macro/turkey', (_req, res) => store.send(res, 'macro', 6 * 3600, () => getTurkeyMacro(fetchJSON)));
  router.get('/calendar', (_req, res) => store.send(res, 'calendar', 3600, () => getCalendar(fetchJSON)));

  router.get('/tefas', (_req, res) => store.send(res, 'tefas', 3600, async () => {
    const data = await fetchJSON('https://www.tefas.gov.tr/api/DB/BindComparisonFundReturns', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: 'https://www.tefas.gov.tr/FonKarsilastirma.aspx',
      },
      body: new URLSearchParams({
        calismatipi: '2', fontip: 'YAT', sfontur: 'Tümü', kurucukod: '', fongrup: '', bastarih: '', bittarih: '',
        fonturkod: '', fonunvantip: '', strperiod: '1,1,1,1,1,1,1', islemdurum: '1',
      }).toString(),
      timeoutMs: 15_000,
    });
    const num = (x) => { const n = Number.parseFloat(x); return Number.isFinite(n) ? n : null; };
    const funds = (data?.data || []).map((f) => ({
      code: f.FONKODU, name: f.FONUNVAN, type: f.FONTURACIKLAMA || 'Fon',
      return1m: num(f.GETIRI1A), return3m: num(f.GETIRI3A), return1y: num(f.GETIRI1Y),
    }));
    if (!funds.length) throw new Error('TEFAS boş yanıt döndü');
    return funds.sort((a, b) => (b.return1y ?? -Infinity) - (a.return1y ?? -Infinity)).slice(0, 50);
  }));

  // ─── News & search ───────────────────────────────────────────────
  const news = async (region) => {
    // Cached per region; free-text filtering happens afterwards so that
    // arbitrary queries cannot grow the cache or trigger feed downloads.
    const items = await store.load(`news:${region}`, 300, async () => {
      const list = await fetchNews(region === 'all' ? FEEDS : FEEDS.filter((f) => f.region === region));
      if (!list.length) throw new Error('Haber kaynakları yanıt vermedi');
      return list;
    });
    return items;
  };

  router.get('/news', async (req, res) => {
    const region = v.oneOf(req.query.region, ['all', 'tr', 'global'], 'all');
    const words = fold(v.queryString(req.query.q)).split(/\s+/).filter(Boolean);
    let items;
    try { items = await news(region); } catch {
      throw new HttpError(503, 'Haber kaynaklarına şu an ulaşılamıyor.');
    }
    const matches = words.length
      ? items.filter((n) => { const text = fold(`${n.title} ${n.description}`); return words.every((w) => text.includes(w)); })
      : items;
    res.json(matches.slice(0, 50));
  });

  router.get('/search', async (req, res) => {
    const q = v.queryString(req.query.q, { max: 50 });
    if (q.length < 2) return res.json([]);
    const needle = fold(q);
    const hit = (...fields) => fields.some((f) => fold(f).includes(needle));
    const stocks = [...new Map([...ALL_STOCKS, ...BIST_FULL_STOCKS].map((s) => [s.symbol, s])).values()]
      .filter((s) => hit(s.symbol, s.name)).slice(0, 10)
      .map((s) => ({ type: 'stock', id: s.symbol, name: s.name, symbol: s.symbol, market: s.market }));
    const metals = ALL_METALS.filter((m) => hit(m.name, m.nameEn, m.id)).slice(0, 5)
      .map((m) => ({ type: 'metal', id: m.id, name: m.name, symbol: m.symbol }));
    const coins = await store.load(`search:${needle}`, 600, async () => (
      (await fetchJSON(`${COINGECKO}/search?query=${encodeURIComponent(q)}`, { timeoutMs: 3000 })).coins || []
    ).slice(0, 5).map((c) => ({ type: 'crypto', id: c.id, name: c.name, symbol: c.symbol }))).catch(() => []);
    res.json([...stocks, ...metals, ...coins].slice(0, 15));
  });

  // ─── Analysis ────────────────────────────────────────────────────
  router.get('/analysis', (_req, res) => store.send(res, 'view:analysis', 60, getAnalysis));

  router.get('/divergence', (_req, res) => store.send(res, 'divergence', 60, async () => {
    const analysis = await getAnalysis();
    const divergences = analysis.recommendations.flatMap((r) => {
      const { sentiment, crowd } = r.factors;
      const positiveNews = sentiment > 15 && (crowd < -15 || r.change24h < -1);
      const negativeNews = sentiment < -15 && (crowd > 15 || r.change24h > 1);
      if (!positiveNews && !negativeNews) return [];
      return [{
        name: r.name, expertSentiment: sentiment, crowdScore: crowd, priceChange: r.change24h, detailLink: r.detailLink,
        signal: positiveNews ? 'Haberler olumlu, fiyat düşüyor' : 'Haberler olumsuz, fiyat yükseliyor',
        severity: Math.abs(sentiment - crowd) > 40 ? 'high' : 'medium',
      }];
    });
    return { divergences, global: analysis.crowdIntelligence.divergences, updatedAt: analysis.generatedAt };
  }));

  router.get('/report/daily', (_req, res) => store.send(res, 'report', 300, async () => {
    const [analysis, macro, calendar] = await Promise.all([
      getAnalysis(),
      store.load('macro', 6 * 3600, () => getTurkeyMacro(fetchJSON)),
      store.load('calendar', 3600, () => getCalendar(fetchJSON)),
    ]);
    return {
      generatedAt: new Date().toISOString(), title: 'SphereX Markets Günlük Piyasa Raporu',
      analysis: analysis.summary, topBuys: analysis.topBuys,
      macro: macro.analysis, upcomingEvents: calendar.slice(0, 5),
    };
  }));

  router.get('/compare', async (req, res) => {
    const assets = v.queryString(req.query.assets, { max: 300 }).split(',').filter(Boolean).slice(0, 4).map((raw) => {
      const i = raw.indexOf(':');
      const type = raw.slice(0, i);
      if (!['stock', 'crypto', 'metal'].includes(type)) throw new HttpError(400, 'Varlık biçimi: tür:kimlik (ör: crypto:bitcoin)');
      return { type, symbol: v.assetSymbol(type, raw.slice(i + 1)) };
    });
    if (assets.length < 2) throw new HttpError(400, 'En az 2 varlık gerekli');
    res.json(await Promise.all(assets.map((asset) => {
      const { type, symbol } = asset;
      return store.load(`compare:${type}:${symbol}`, 300, async () => {
        const metal = type === 'metal' && ALL_METALS.find((m) => m.id === symbol);
        const [quote, history] = await Promise.all([
          market.priceAsset(asset),
          type === 'crypto'
            ? fetchJSON(`${COINGECKO}/coins/${symbol}/market_chart?vs_currency=usd&days=90`)
              .then((h) => h.prices.map(([time, price]) => ({ time, price })))
            : market.fetchHistory(metal ? metal.symbol : symbol),
        ]);
        const base = history[0]?.price;
        const known = metal || ALL_STOCKS.find((s) => s.symbol === symbol);
        return {
          id: symbol, type, name: known?.name || symbol,
          price: quote.price, currency: quote.currency, change24h: quote.change,
          history: base ? history.map((h) => ({ time: h.time, price: (h.price / base - 1) * 100 })) : [],
        };
      }).catch(() => { throw new HttpError(503, `${symbol} için veri alınamadı`); });
    })));
  });

  // ─── Live tick (SSE) ─────────────────────────────────────────────
  // One upstream poll feeds every connected browser.
  const clients = new Set();
  let timer = null;
  let lastTick = null;

  async function poll() {
    const [btc, usdTry, [bist, gold]] = await Promise.all([
      market.priceAsset({ type: 'crypto', symbol: 'bitcoin' }),
      market.usdTry(),
      market.tryQuotes(['XU100.IS', 'GC=F']),
    ]);
    const point = (q) => ({ price: q?.regularMarketPrice ?? null, change: q?.regularMarketChangePercent ?? null });
    const parts = [btc.price, usdTry, bist, gold];
    lastTick = {
      time: new Date().toISOString(),
      btc: { price: btc.price, change: btc.change }, usdTry, bist100: point(bist), gold: point(gold),
      sourcesOk: parts.filter((p) => p != null).length, sourcesTotal: parts.length,
    };
    for (const res of clients) res.write(`data: ${JSON.stringify(lastTick)}\n\n`);
  }

  router.get('/stream', (req, res) => {
    const sameIp = [...clients].filter((c) => c.req.ip === req.ip).length;
    if (clients.size >= MAX_STREAMS || sameIp >= MAX_STREAMS_PER_IP) throw new HttpError(503, 'Canlı akış dolu');
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    if (lastTick) res.write(`data: ${JSON.stringify(lastTick)}\n\n`);
    clients.add(res);
    if (!timer) {
      const tick = () => poll().catch((e) => console.warn('[stream]', e.message));
      tick();
      timer = setInterval(tick, STREAM_INTERVAL_MS);
    }
    res.on('close', () => {
      clients.delete(res);
      if (!clients.size) { clearInterval(timer); timer = null; }
    });
  });

  return { router, news };
}
