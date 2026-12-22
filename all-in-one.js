/**
 * CoinTracer — All-in-One Server (single-process deployment)
 *
 * Runs every microservice inside ONE Node process on ONE port. Each service
 * keeps its own Express app, routes and code; this file only routes requests
 * to the right app by URL prefix — the same table the API gateway uses.
 *
 * Why: free hosting tiers (e.g. Render) put each web service to sleep after
 * ~15 min idle. With six separate services a cold visit has to wake the
 * gateway and then every upstream service in turn, which takes minutes and
 * times out. One process wakes once, and a single always-on instance fits
 * within the free monthly instance hours.
 *
 * The microservice layout is unchanged: `node server.js` + each service's own
 * entry point (or docker compose) still runs them as separate processes.
 *
 * Usage:  node all-in-one.js        (listens on $PORT, default 3000)
 */

require('dotenv').config();

const PORT = Number(process.env.PORT || 3000);

// ----------------------------------------------------------------------------
// Environment that only makes sense in single-process mode.
// Must be set BEFORE any service module is required (they read env at load).
// ----------------------------------------------------------------------------

// Services that call the market-data API reach it on this same process.
process.env.MARKET_DATA_SERVICE_URL = `http://127.0.0.1:${PORT}/api/v1`;

// One shared connection pool sees every service schema. Table names do not
// collide across these schemas; user-service queries public.users explicitly.
process.env.DB_SCHEMA = 'portfolios_svc, personalization_svc, alerts_svc';

const http = require('http');
const { createLogger, database, eventBus } = require('./shared');

const logger = createLogger('CoinTracer-AllInOne');

const user = require('./user-service/index');
const portfolio = require('./exchange-connections-service/server');
const market = require('./market-data-service/index');
const personalization = require('./personalization-service/app');
const alerts = require('./alerts-service/index');

// URL prefix -> service app (mirrors the routing table in server.js)
const ROUTES = [
  ['/api/v1/auth', user.app],
  ['/api/v1/portfolios', portfolio.app],
  ['/api/v1/exchanges', portfolio.app],
  ['/api/v1/manual-holdings', portfolio.app],
  ['/api/v1/market', market.app],
  ['/api/v1/dashboard', market.app],
  ['/api/v1/news', market.app],
  ['/api/v1/favorites', personalization.app],
  ['/api/v1/alerts', alerts.app],
];

function sendJson (res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function health (res) {
  let dbStatus = 'connected';
  try {
    await database.pool.query('SELECT 1');
  } catch (err) {
    dbStatus = `error: ${err.message}`;
  }
  const healthy = dbStatus === 'connected';
  sendJson(res, healthy ? 200 : 503, {
    status: healthy ? 'healthy' : 'unhealthy',
    service: 'CoinTracer (all-in-one)',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    database: dbStatus,
    eventBus: process.env.REDIS_URL ? 'redis' : 'in-process',
  });
}

// A plain Node server (not Express) on purpose: the services do not all use
// the same Express major version, so each one must receive the raw request
// exactly as it would when running on its own.
const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];

  if (path === '/health') return health(res);

  const match = ROUTES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  if (match) return match[1](req, res);

  return sendJson(res, 404, { error: 'Not Found', message: `Route ${req.method} ${path} does not exist` });
});

server.listen(PORT, () => {
  logger.info('CoinTracer all-in-one server started', {
    port: PORT,
    environment: process.env.NODE_ENV || 'development',
    services: ['user', 'portfolio', 'market', 'personalization', 'alerts'],
  });

  portfolio.startBackgroundTasks();
  personalization.startBackgroundTasks();
  alerts.startBackgroundTasks();
});

const shutdown = (signal) => {
  logger.info(`${signal} received, shutting down...`);
  alerts.stopBackgroundTasks();
  eventBus.shutdown();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = server;
