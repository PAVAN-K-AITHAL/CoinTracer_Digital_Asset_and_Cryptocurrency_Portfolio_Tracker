# CoinTracer — Crypto Portfolio Tracker

Track crypto holdings across exchanges in one place: live prices, profit & loss, price alerts, favorites and market news.

**Live demo:** https://cointracer-ochre.vercel.app
(The backend runs on a free tier. If it has been idle, the first request can take up to a minute while it wakes up.)

## Features

- **Exchange sync**: connect Binance, KuCoin, Bitget or BingX with read-only API keys. Balances and trade history are imported, and keys are stored encrypted (AES-256).
- **Manual holdings**: add assets held elsewhere (wallets, other exchanges).
- **Portfolio analytics**: cost basis, unrealized P&L per asset and per portfolio, allocation charts.
- **Live market data**: prices, market cap and volume from CoinMarketCap, plus asset detail pages.
- **Price alerts**: price-target and percentage-change alerts, checked by a background worker.
- **Favorites and news**: a watchlist with live prices, and a crypto news feed.
- **Accounts**: JWT authentication, profile management, password reset, account deletion.

## Architecture

```
React (Vite) on Vercel
   │  /api/*  (Vercel rewrite)
   ▼
Backend on Render ─────────────────────────────────────────────┐
   /api/v1/auth                     → user-service             │
   /api/v1/portfolios, exchanges,   → exchange-connections-    │
          manual-holdings              service                 │
   /api/v1/market, dashboard, news  → market-data-service      │
   /api/v1/favorites                → personalization-service  │
   /api/v1/alerts                   → alerts-service           │
────────────────────────────────────────────────────────────────┘
   │
   ▼
PostgreSQL (Neon). Each service owns its own schema:
users / portfolios_svc / personalization_svc / alerts_svc
```

The backend is five independent Express services with shared utilities in [`shared/`](shared/). Services talk to each other over HTTP (with retries and a circuit breaker) and through domain events (for example, `user.deleted` cleans up the user's data in every service).

The services can run in two ways:

| Mode | Entry point | Used for |
|---|---|---|
| **Single process** | [`all-in-one.js`](all-in-one.js) loads every service into one Node process and routes requests by URL prefix. Events are delivered in-process. | Production on Render's free tier: one instance that wakes once instead of six. |
| **Separate processes** | [`server.js`](server.js) (API gateway / reverse proxy) plus each service's own entry point. Events go through Redis pub/sub. | Local development, and [`docker-compose.yml`](docker-compose.yml). |

## Tech stack

**Frontend:** React 19, Vite, Chakra UI, Recharts, React Router
**Backend:** Node.js, Express, PostgreSQL (`pg`), Redis (`ioredis`, optional), JWT, bcrypt
**Testing and CI:** Jest, Supertest, ESLint, GitHub Actions
**Hosting:** Vercel (frontend), Render (backend), Neon (Postgres)

## Running locally

Prerequisites: Node.js 20+, and PostgreSQL 14+ (or a free [Neon](https://neon.tech) database).

```bash
git clone https://github.com/PAVAN-K-AITHAL/CoinTracer_Digital_Asset_and_Cryptocurrency_Portfolio_Tracker.git
cd CoinTracer_Digital_Asset_and_Cryptocurrency_Portfolio_Tracker
npm install
cp .env.example .env            # then fill in DATABASE_URL (or PG* vars) and CMC_API_KEY

# Create the database schema
psql "$DATABASE_URL" -f db/migrations/001_initial_schema.sql
psql "$DATABASE_URL" -f db/migrations/002_schema_per_service.sql

npm run dev                     # frontend on :5173 and every service on its own port
```

To run the backend the way production does, use `npm start`, which starts `all-in-one.js` on port 3000.

## Deployment

1. **Database**: create a Neon project and run the two migrations above against it.
2. **Backend**: in Render, create a Blueprint from this repo. [`render.yaml`](render.yaml) defines a single web service. In the dashboard, set `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, `API_KEY_HASH_SECRET` (generate each with `openssl rand -hex 32`), `CMC_API_KEY` and `FRONTEND_URL`.
3. **Frontend**: import the repo in Vercel with `frontend` as the root directory. [`frontend/vercel.json`](frontend/vercel.json) forwards `/api/*` to the Render backend, so no frontend environment variables are needed.
4. **Keep-alive (optional)**: [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml) pings `/health` every 10 minutes so the free instance doesn't sleep.

## Testing

```bash
npm run test:all                # every service's test suite
npm test -w user-service        # a single service
```

CI ([`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml)) lints all services and runs every test suite on each push and pull request.

## Project structure

```
├── frontend/                      React app (Vite)
├── user-service/                  Authentication, profiles
├── exchange-connections-service/  Portfolios, exchange sync, holdings, P&L
├── market-data-service/           Prices (CoinMarketCap), dashboard, news
├── personalization-service/       Favorites / watchlist
├── alerts-service/                Price alerts and background worker
├── shared/                        DB pool, auth, CORS, logging, event bus, HTTP client
├── db/                            Schema and migrations
├── server.js                      API gateway (separate-process mode)
└── all-in-one.js                  Single-process entry point (production)
```

## Team

Built by team **CoinTracer** as the course project for UE23CS341A at PES University (2025):

- [@Prajwal-M-K](https://github.com/Prajwal-M-K): Scrum Master
- [@P-Vishnupranav-Reddy](https://github.com/P-Vishnupranav-Reddy): Developer
- [@night-fury-lab](https://github.com/night-fury-lab): Developer

Teaching assistants: [@dhruva1311](https://github.com/dhruva1311), [@aadhyadarshan](https://github.com/aadhyadarshan). Faculty supervisor: [@Sivagamasundari](https://github.com/Sivagamasundari).
