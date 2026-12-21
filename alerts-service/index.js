require('dotenv').config();

const express = require('express');
const {
  corsMiddleware,
  errorHandler,
  notFoundHandler,
  createLogger,
  healthCheck,
  eventBus
} = require('../shared');
const { query } = require('../shared/database');

const alertRoutes = require('./routes/alert.routes');
const AlertWorker = require('./services/alertWorker.service');

const logger = createLogger('Alerts-Service');
const app = express();

// ======================
// Middleware
// ======================
app.use(corsMiddleware);
app.use(express.json());

// Logging middleware
app.use((req, res, next) => {
  logger.http(req.method, req.path);
  next();
});

// ======================
// Health Check
// ======================
app.get('/health', healthCheck('Alerts Service', '1.0.0'));

// ======================
// API Routes
// ======================
app.use('/api/v1/alerts', alertRoutes);

// ======================
// Error Handlers
// ======================
app.use(notFoundHandler);
app.use(errorHandler);

// ======================
// Background tasks (event subscriptions + alert worker)
// ======================
const alertWorker = new AlertWorker({
  intervalMs: parseInt(process.env.ALERT_CHECK_INTERVAL_MS || '60000') // Default: 1 minute
});

function startBackgroundTasks () {
  eventBus.subscribe('user.deleted', async (data) => {
    const { userId } = data;
    logger.info('Received user.deleted event', { userId });
    try {
      const result = await query('DELETE FROM alerts WHERE user_id = $1', [userId]);
      logger.info('Cleaned up user alerts', { userId, deleted: result.rowCount });
    } catch (err) {
      logger.error('Failed to clean up alerts', { userId, error: err.message });
    }
  });

  if (process.env.ENABLE_ALERT_WORKER !== 'false') {
    alertWorker.start();
    logger.info('Alert worker started', { intervalMs: alertWorker.intervalMs });
  }
}

function stopBackgroundTasks () {
  alertWorker.stop();
}

// ======================
// Start Server (only when run directly; all-in-one.js mounts the app in-process)
// ======================
if (require.main === module) {
  const PORT = process.env.PORT || 5002;
  const server = app.listen(PORT, () => {
    logger.info('Alerts Service started', { port: PORT, url: `http://localhost:${PORT}` });
    startBackgroundTasks();
  });

  const shutdown = () => {
    logger.info('Shutdown signal received, closing gracefully...');
    stopBackgroundTasks();
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { app, startBackgroundTasks, stopBackgroundTasks };
