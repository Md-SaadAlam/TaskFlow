// Entry point: loads environment variables, connects to MongoDB, then starts Express.
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const { logger } = require('./utils/logger');
let env;
try {
  env = require('./config/env');
} catch (error) {
  logger.fatal({ configurationError: error.message }, 'Invalid environment configuration');
  process.exit(1);
}

const app = require('./app');
const connectDB = require('./config/db');
const { startDeadlineReminders } = require('./utils/deadlineReminders');
const mongoose = require('mongoose');

let stopReminders = () => {};
let server;
let shuttingDown = false;

async function startServer() {
  try {
    await connectDB();
    stopReminders = startDeadlineReminders();
    server = app.listen(env.PORT, () => {
      logger.info({ port: env.PORT, environment: env.NODE_ENV }, 'TeamSync API running');
    });
  } catch (error) {
    logger.fatal({ err: error }, 'Could not start the server');
    process.exit(1);
  }
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  stopReminders();
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => { logger.fatal({ err: reason }, 'Unhandled rejection'); process.exit(1); });
process.on('uncaughtException', (error) => { logger.fatal({ err: error }, 'Uncaught exception'); process.exit(1); });

startServer();
