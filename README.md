# SphereX Markets

**SphereX Labs** — open-source full-stack market intelligence for equities, crypto, FX/TRY rates, precious metals, financial news, portfolio tracking, and Turkish macro / economic calendar data.

[![CI](https://github.com/SphereXLabs/spherex-markets/actions/workflows/ci.yml/badge.svg)](https://github.com/SphereXLabs/spherex-markets/actions/workflows/ci.yml)
[![Pages](https://img.shields.io/badge/GitHub%20Pages-Live%20Demo-2088FF?logo=github)](https://spherexlabs.github.io/spherex-markets/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](client/tsconfig.json)

**Live demo:** [https://spherexlabs.github.io/spherex-markets/](https://spherexlabs.github.io/spherex-markets/)

> The GitHub Pages build has no backend. It reads Frankfurter / ER-API (FX), CoinGecko or Binance (crypto) and gold-api (metals) directly. Stock prices and news go through the public relays `allorigins` and `corsproxy.io`, which can be slow, incomplete, or alter the data. Investment analysis, TEFAS, reports and accounts need the server. Nothing is filled in with sample prices: missing data is shown as missing.

---

## Overview

SphereX Markets is a monorepo:

- **Client** — React 18 + TypeScript (strict) + Vite + Tailwind; Turkish and English, desktop and mobile
- **Server** — Express 5 API with caching, SQLite storage and optional accounts
- **Shared** — portfolio maths, calendar and macro code used by both the server and the browser-only build

If a provider is down, the API returns the last real response (up to 6 hours old, marked `X-SphereX-Data: stale`) or `503`. It never invents prices.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     SphereX Markets                         │
│                   (SphereX Labs · MIT)                      │
├──────────────────────┬──────────────────────────────────────┤
│   client/ (Vite)     │           server/ (Express)          │
│   React + TS         │                                      │
│                      │   /api/stocks  /api/bist  /api/banks │
│   Dashboard · BIST   │   /api/crypto  /api/forex /api/metals│
│   Crypto · Forex     │   /api/news    /api/economic         │
│   Metals · Portfolio │   /api/portfolio /api/calendar       │
│   News · Calendar    │   /api/macro/turkey /api/analysis    │
│   Alerts · Tools     │   /api/health  /api/meta             │
│         │            │            │                         │
│         └──── /api ──proxy────────┘                         │
│                           │                                 │
│           Yahoo Finance · CoinGecko · Frankfurter · RSS     │
│        (+ stale cache) · SQLite for accounts & user data    │
└─────────────────────────────────────────────────────────────┘
```

---

## Features

- **Overview dashboard** — live summary across asset classes
- **BIST & global stocks** — sector filters, heatmap, bank index
- **Crypto** — top markets, dominance, detail charts
- **FX / TRY** — Frankfurter-backed major pairs + history
- **Precious & industrial metals** — USD and TRY/gram views
- **Economic indicators** — S&P, BIST, VIX, oil, bonds, DXY
- **TR macro + calendar** — World Bank yearly data, Forex Factory's weekly calendar, and estimated TurkStat release days (marked as estimates). A few hand-entered 2025 figures are marked as archived. CBRT (TCMB EVDS) is not connected because it needs an API key.
- **News** — Turkish & global RSS aggregation
- **Portfolio / alerts / watchlist** — stored per browser session, or in an optional account
- **Analysis & tools** — experimental signals from keyword matching and price/volume data (not back-tested), scenarios, daily report export

---

## Quickstart

### Prerequisites

- Node.js **22.13+** (uses the built-in SQLite module)
- npm 9+

### Install

```bash
git clone https://github.com/SphereXLabs/spherex-markets.git
cd spherex-markets
npm run install:all
```

### Environment

```bash
cp .env.example .env
```

All variables in `.env.example` are **optional**. Defaults work for local development without API keys.

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `3001` | API server port |
| `CACHE_TTL` | `60` | Live cache TTL (seconds) |
| `SERVE_CLIENT` | `false` | Serve `client/dist` from Express |
| `DATA_DIR` | `server/var` | Folder of the SQLite database |
| `RATE_LIMIT` | `300` | API requests per minute and IP |
| `AUTH_RATE_LIMIT` | `20` | Sign-in/sign-up attempts per 15 minutes and IP |
| `TRUST_PROXY` | `false` | Number of reverse proxies in front of the app |
| `COINGECKO_API_KEY` | _(empty)_ | Optional CoinGecko rate-limit boost |
| `USER_AGENT` | `SphereXMarkets/2.0` | Outbound request User-Agent |

### Development

```bash
npm run dev
```

- Frontend: http://localhost:5173  
- API: http://localhost:3001  

Vite proxies `/api` → `http://localhost:3001`.

### Production build

```bash
npm run build
npm start
# optional: SERVE_CLIENT=true npm start  (after build)
```

### Docker

```bash
docker compose up --build
# → http://localhost:3001  (API + static UI)
```

Or without Compose:

```bash
docker build -t spherex-markets .
docker run --rm -p 3001:3001 -v spherex-data:/data spherex-markets
```

User data lives in the `spherex-data` volume (`/data/spherex.db`). Back that file up; deleting the volume deletes all accounts.

When exposing the app to the internet, put it behind an HTTPS reverse proxy and set `TRUST_PROXY=1`, so cookies are marked `Secure` and rate limits apply per visitor.

### GitHub Pages

Every push to `main` builds the client with `VITE_BASE=/spherex-markets/ VITE_DATA_MODE=browser` and deploys via `.github/workflows/pages.yml`.  
Enable **Settings → Pages → Source: GitHub Actions** once on the repository.

### Quality checks

```bash
npm run typecheck   # client tsc --noEmit
npm test            # server (node:test) and client (vitest) suites
npm run ci          # typecheck + test + vite build
```

---

## API reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Liveness + service metadata |
| `GET` | `/api/meta` | Project branding / license |
| `GET` | `/api/stocks?market=` | Equities (`BIST` \| `global`) |
| `GET` | `/api/stocks/:symbol` | Stock detail + history |
| `GET` | `/api/bist?sector=` | BIST indices + stocks |
| `GET` | `/api/bist/all` | Extended BIST universe |
| `GET` | `/api/bist/heatmap` | Sector heatmap |
| `GET` | `/api/banks` | Turkish banks + bank index |
| `GET` | `/api/crypto/markets` | Top crypto markets |
| `GET` | `/api/crypto/global` | Global crypto stats |
| `GET` | `/api/crypto/:id` | Coin detail + chart |
| `GET` | `/api/forex` | FX rates incl. TRY pairs |
| `GET` | `/api/forex/:base/:quote/history` | FX history |
| `GET` | `/api/metals?category=` | Metals list |
| `GET` | `/api/metals/:id` | Metal detail |
| `GET` | `/api/economic` | Macro market indicators |
| `GET` | `/api/macro/turkey` | Turkey macro + outlook |
| `GET` | `/api/calendar` | Economic calendar |
| `GET` | `/api/news?region=&q=` | News feed |
| `GET` | `/api/search?q=` | Cross-asset search |
| `GET` | `/api/analysis` | Full investment analysis |
| `GET` | `/api/compare?assets=` | 90-day performance of 2–4 assets |
| `GET`/`POST` | `/api/portfolio` | Read / replace your portfolio |
| `GET` | `/api/portfolio/value` | Current values, totals in TRY and USD |
| `GET`/`POST`/`DELETE` | `/api/alerts`, `/api/alerts/:id` | Price alerts |
| `POST` | `/api/alerts/check` | Check your alerts now |
| `GET`/`POST`/`DELETE` | `/api/watchlist`, `/api/watchlist/:id` | Watchlist |
| `POST` | `/api/risk/analyze`, `/api/scenario` | Portfolio risk and what-if |
| `GET` | `/api/auth/me` | Current account |
| `POST` | `/api/auth/register`, `login`, `logout`, `delete` | Account management |
| `GET` | `/api/tefas` | TEFAS fund snapshot |
| `GET` | `/api/report/daily` | Daily market report |
| `GET` | `/api/stream` | Live SSE tick stream |

User data endpoints act on the caller's own session cookie; there are no user ids in the URLs.

---

## Project structure

```
spherex-markets/
├── client/                 # React + Vite UI (browser/ = build without a backend)
├── server/                 # Express API
├── shared/                 # Code used by both
├── .github/workflows/
│   ├── ci.yml              # typecheck · test · build
│   └── pages.yml           # GitHub Pages deploy
├── Dockerfile              # multi-stage API + UI
├── docker-compose.yml
├── .env.example
├── LICENSE                 # MIT · Copyright (c) 2026 SphereX Labs
└── README.md
```

---

## Security notes

- No hardcoded API keys or personal machine paths are committed
- Secrets belong only in `.env` (gitignored); use `.env.example` as the template
- Passwords are hashed with scrypt and session tokens with SHA-256; cookies are `HttpOnly` and `SameSite=Lax`
- Cross-site writes are rejected, there is no CORS, a Content-Security-Policy is set, and requests are rate-limited and size-limited
- There is no password reset, since the app stores no e-mail address
- The database (`server/var/` or `DATA_DIR`) is gitignored

---

## Disclaimer

SphereX Markets is provided for **educational and informational purposes only**. It is **not** investment advice, a brokerage, or a trading platform. Market data may be delayed, incomplete, or approximate . Always verify prices with licensed data providers before making financial decisions. SphereX Labs and contributors accept no liability for trading losses or decisions made using this software.

---

## License

[MIT](LICENSE) — Copyright (c) 2026 **SphereX Labs**
