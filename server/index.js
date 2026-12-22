import './lib/env.js'; // first: other modules read process.env while loading
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { runFullAnalysis } from './analysis-engine.js';
import { ALL_METALS } from './data/metals.js';
import { BIST_STOCKS } from './data/turkey.js';
import { createAuth } from './lib/auth.js';
import { openDb } from './lib/db.js';
import { createMarket } from './lib/market.js';
import { HttpError, createStore } from './lib/respond.js';
import { COINGECKO, fetchJSON } from './lib/upstream.js';
import { marketRoutes } from './routes/market.js';
import { userRoutes } from './routes/user.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const VERSION = '2.0.0';

/** `false`, a hop count, or an Express trust-proxy expression. */
function trustProxy(value) {
  if (!value || value === 'false') return false;
  return /^\d+$/.test(value) ? Number(value) : value;
}

/**
 * Blocks cross-site writes. Browsers label every request with Sec-Fetch-Site;
 * together with the SameSite cookie and the JSON-only body parser this stops CSRF.
 */
function sameSiteWrites(req, _res, next) {
  const site = req.get('sec-fetch-site');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && site && !['same-origin', 'none'].includes(site)) {
    throw new HttpError(403, 'Siteler arası istek reddedildi');
  }
  next();
}

export function createApp({ dbFile, env = process.env } = {}) {
  const db = openDb(dbFile || path.join(env.DATA_DIR || path.join(here, 'var'), 'spherex.db'));
  db.purge();
  const purgeTimer = setInterval(() => db.purge(), 24 * 3_600_000);
  purgeTimer.unref();

  const store = createStore();
  const market = createMarket(store, { cacheTtl: Number(env.CACHE_TTL) || 60 });
  const auth = createAuth(db);

  let news;
  const getAnalysis = () => store.load('analysis', 300, () => runFullAnalysis({
    tryQuotes: market.tryQuotes, cryptoMarkets: market.cryptoMarkets, cryptoGlobal: market.cryptoGlobal,
    usdTry: market.usdTry,
    usdTryChange: async () => {
      const { history } = await market.forexHistory('USD', 'TRY', 10);
      const [prev, last] = history.slice(-2);
      return last ? (last.price / prev.price - 1) * 100 : null;
    },
    news: () => news('all'),
    fetchJSON, COINGECKO, BIST_STOCKS, ALL_METALS,
  }));

  const app = express();
  app.set('trust proxy', trustProxy(env.TRUST_PROXY));
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        // The container is often opened over plain http on localhost.
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }));

  const api = express.Router();
  api.use(rateLimit({
    windowMs: 60_000, limit: Number(env.RATE_LIMIT) || 300, standardHeaders: 'draft-8', legacyHeaders: false,
    skip: (req) => req.path === '/health',
    message: { error: 'Çok fazla istek. Lütfen biraz bekleyin.' },
  }));
  api.use(sameSiteWrites);
  api.use(express.json({ limit: '64kb' }));
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  api.get('/health', (_req, res) => res.json({
    status: 'ok', service: 'spherex-markets', org: 'SphereX Labs', version: VERSION, time: new Date().toISOString(),
  }));
  api.get('/meta', (_req, res) => res.json({
    name: 'SphereX Markets', organization: 'SphereX Labs', license: 'MIT',
    repository: 'https://github.com/SphereXLabs/spherex-markets',
  }));

  api.use(userRoutes({ db, auth, market, getAnalysis, authLimit: Number(env.AUTH_RATE_LIMIT) || 20 }));
  const marketApi = marketRoutes({ store, market, getAnalysis });
  news = marketApi.news;
  api.use(marketApi.router);
  api.use(() => { throw new HttpError(404, 'Bulunamadı'); });
  app.use('/api', api);

  if (env.SERVE_CLIENT === 'true') {
    const dist = path.join(here, '..', 'client', 'dist');
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(dist, { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500 && !(err instanceof HttpError)) console.error(err);
    const message = err instanceof HttpError ? err.message : status < 500 ? 'Geçersiz istek' : 'Sunucu hatası';
    res.status(status).json({ error: message });
  });

  return { app, store, db, close: () => { clearInterval(purgeTimer); db.close(); } };
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  const port = Number(process.env.PORT) || 3001;
  const { app, close } = createApp();
  const server = app.listen(port, (err) => {
    if (err) { console.error(err.message); process.exit(1); }
    console.log(`SphereX Markets API → http://localhost:${port}`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(() => { close(); process.exit(0); });
      server.closeAllConnections();
    });
  }
}
