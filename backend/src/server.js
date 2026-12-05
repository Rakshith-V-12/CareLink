/**
 * Server entry point
 * ------------------
 * Loads validated environment variables, verifies the MySQL connection
 * BEFORE opening the HTTP port, and handles clean shutdown on SIGINT/SIGTERM.
 */
const config = require('./config/env');
const { verifyConnection, describeDbError, closePool } = require('./config/db');
const app = require('./app');

async function startServer() {
  try {
    const dbInfo = await verifyConnection();
    console.log(
      `[db] Connected to MySQL ${dbInfo.version} (database: ${dbInfo.database_name})`
    );
  } catch (error) {
    console.error(`[startup] ${describeDbError(error)}`);
    console.error('[startup] Server not started because the database connection failed.');
    process.exit(1);
  }

  const server = app.listen(config.port, () => {
    console.log(
      `[server] CareLink API running on http://localhost:${config.port} (${config.nodeEnv})`
    );
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`[startup] Port ${config.port} is already in use. Change PORT in backend/.env or stop the other process.`);
    } else {
      console.error(`[startup] Server failed to start: ${error.code || error.message}`);
    }
    process.exit(1);
  });

  const shutdown = async (signal) => {
    console.log(`\n[server] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
