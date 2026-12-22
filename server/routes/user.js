import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../lib/respond.js';
import { analyzeRisk, runScenario, valuePortfolio } from '../../shared/portfolio.js';
import * as v from '../lib/validate.js';

const MAX_ROWS = 100;

export function userRoutes({ db, auth, market, getAnalysis, authLimit }) {
  const router = Router();
  const { sql, tx } = db;
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000, limit: authLimit, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Çok fazla deneme. 15 dakika sonra tekrar deneyin.' },
  });

  const idParam = (req) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) throw new HttpError(400, 'Geçersiz kimlik');
    return id;
  };
  const checkRoom = (table, userId) => {
    if (sql(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(userId).n >= MAX_ROWS) {
      throw new HttpError(409, `En fazla ${MAX_ROWS} kayıt eklenebilir`);
    }
  };

  // ─── Account ─────────────────────────────────────────────────────
  router.get('/auth/me', (req, res) => res.json({ username: auth.currentUser(req)?.username ?? null }));
  router.post('/auth/register', authLimiter, async (req, res) => {
    res.status(201).json(await auth.register(req, res, v.credentials(req.body)));
  });
  router.post('/auth/login', authLimiter, async (req, res) => {
    res.json(await auth.login(req, res, v.credentials(req.body)));
  });
  router.post('/auth/logout', (req, res) => { auth.logout(req, res); res.json({ username: null }); });
  router.post('/auth/delete', authLimiter, async (req, res) => {
    await auth.deleteAccount(req, res, req.body?.password);
    res.json({ username: null });
  });

  // ─── Portfolio ───────────────────────────────────────────────────
  const itemsOf = (user) => (user ? sql(
    'SELECT type, symbol, name, amount, buy_price AS buyPrice FROM portfolio_items WHERE user_id = ? ORDER BY id'
  ).all(user.id) : []);

  router.get('/portfolio', (req, res) => res.json({ items: itemsOf(auth.currentUser(req)) }));

  router.post('/portfolio', (req, res) => {
    const items = v.portfolioItems(req.body);
    const user = auth.ensureUser(req, res);
    tx(() => {
      sql('DELETE FROM portfolio_items WHERE user_id = ?').run(user.id);
      for (const i of items) {
        sql('INSERT INTO portfolio_items (user_id, type, symbol, name, amount, buy_price) VALUES (?, ?, ?, ?, ?, ?)')
          .run(user.id, i.type, i.symbol, i.name, i.amount, i.buyPrice);
      }
    });
    res.json({ items });
  });

  const ratesOrNull = () => market.usdRates().then((r) => r.rates, () => null);

  router.get('/portfolio/value', async (req, res) => {
    const items = itemsOf(auth.currentUser(req));
    const [prices, rates] = await Promise.all([market.priceAssets(items), ratesOrNull()]);
    res.json(valuePortfolio(items, prices, rates));
  });

  const requireRates = async () => {
    const rates = await ratesOrNull();
    if (!rates) throw new HttpError(503, 'Döviz kuru alınamadı, hesaplama yapılamıyor.');
    return rates;
  };
  router.post('/risk/analyze', async (req, res) => {
    const items = v.portfolioItems(req.body);
    res.json(analyzeRisk(items, await requireRates()));
  });
  router.post('/scenario', async (req, res) => {
    const { items, scenarios } = v.scenarioInput(req.body);
    res.json(runScenario(items, scenarios, await requireRates()));
  });

  // ─── Alerts ──────────────────────────────────────────────────────
  const ALERT_COLUMNS = `id, type, symbol, name, condition, target, created_at AS createdAt,
    triggered_at AS triggeredAt, triggered_price AS triggeredPrice`;
  const toAlert = (a) => ({ ...a, id: String(a.id), triggered: a.triggeredAt != null });
  const alertsOf = (user) => (user
    ? sql(`SELECT ${ALERT_COLUMNS} FROM alerts WHERE user_id = ? ORDER BY id`).all(user.id).map(toAlert) : []);

  router.get('/alerts', (req, res) => res.json(alertsOf(auth.currentUser(req))));

  router.post('/alerts', (req, res) => {
    const a = v.alertInput(req.body);
    const user = auth.ensureUser(req, res);
    checkRoom('alerts', user.id);
    const row = sql(`INSERT INTO alerts (user_id, type, symbol, name, condition, target, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${ALERT_COLUMNS}`)
      .get(user.id, a.type, a.symbol, a.name, a.condition, a.target, new Date().toISOString());
    res.status(201).json(toAlert(row));
  });

  router.delete('/alerts/:id', (req, res) => {
    sql('DELETE FROM alerts WHERE id = ? AND user_id = ?').run(idParam(req), auth.currentUser(req)?.id ?? -1);
    res.json({ ok: true });
  });

  // POST: checking marks alerts as triggered.
  router.post('/alerts/check', async (req, res) => {
    const pending = alertsOf(auth.currentUser(req)).filter((a) => !a.triggered);
    const prices = await market.priceAssets(pending);
    const triggered = pending.flatMap((a, i) => {
      const { price } = prices[i];
      if (price == null) return []; // unknown price is not a price of zero
      if (a.condition === 'above' ? price < a.target : price > a.target) return [];
      const triggeredAt = new Date().toISOString();
      const { changes } = sql('UPDATE alerts SET triggered_at = ?, triggered_price = ? WHERE id = ? AND triggered_at IS NULL')
        .run(triggeredAt, price, Number(a.id));
      return changes ? [{ ...a, triggered: true, triggeredAt, triggeredPrice: price }] : [];
    });
    res.json({ triggered, checked: pending.length });
  });

  // ─── Watchlist ───────────────────────────────────────────────────
  const watchlistOf = (user) => (user ? sql(
    'SELECT id, type, symbol, name, added_at AS addedAt FROM watchlist WHERE user_id = ? ORDER BY id'
  ).all(user.id).map((w) => ({ ...w, id: String(w.id) })) : []);

  router.get('/watchlist', (req, res) => res.json(watchlistOf(auth.currentUser(req))));

  router.post('/watchlist', (req, res) => {
    const w = v.watchInput(req.body);
    const user = auth.ensureUser(req, res);
    checkRoom('watchlist', user.id);
    sql('INSERT OR IGNORE INTO watchlist (user_id, type, symbol, name, added_at) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, w.type, w.symbol, w.name, new Date().toISOString());
    res.status(201).json(watchlistOf(user));
  });

  router.delete('/watchlist/:id', (req, res) => {
    const user = auth.currentUser(req);
    sql('DELETE FROM watchlist WHERE id = ? AND user_id = ?').run(idParam(req), user?.id ?? -1);
    res.json(watchlistOf(user));
  });

  router.get('/watchlist/prices', async (req, res) => {
    const items = watchlistOf(auth.currentUser(req));
    const prices = await market.priceAssets(items);
    res.json(items.map((item, i) => ({ ...item, ...prices[i] })));
  });

  // ─── Signal history ──────────────────────────────────────────────
  router.get('/signals/history', (req, res) => {
    const user = auth.currentUser(req);
    res.json(!user ? [] : sql('SELECT id, date, payload FROM signal_snapshots WHERE user_id = ? ORDER BY id DESC LIMIT 50')
      .all(user.id).map((s) => ({ id: String(s.id), date: s.date, ...JSON.parse(s.payload) })));
  });

  router.post('/signals/snapshot', async (req, res) => {
    let analysis;
    try { analysis = await getAnalysis(); } catch { throw new HttpError(503, 'Analiz şu an üretilemiyor.'); }
    const user = auth.ensureUser(req, res);
    const payload = {
      recommendations: analysis.recommendations.map(({ id, name, action, score, price, change24h }) => (
        { id, name, action, score, price, change24h })),
      crowdConsensus: analysis.summary.crowdConsensus,
      marketMood: analysis.summary.marketMood,
    };
    const date = new Date().toISOString();
    const { lastInsertRowid } = sql('INSERT INTO signal_snapshots (user_id, date, payload) VALUES (?, ?, ?)')
      .run(user.id, date, JSON.stringify(payload));
    sql(`DELETE FROM signal_snapshots WHERE user_id = ? AND id NOT IN
         (SELECT id FROM signal_snapshots WHERE user_id = ? ORDER BY id DESC LIMIT 50)`).run(user.id, user.id);
    res.status(201).json({ id: String(lastInsertRowid), date, ...payload });
  });

  return router;
}
