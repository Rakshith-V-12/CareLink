/**
 * MySQL connection pool
 * ---------------------
 * A "pool" keeps a small number of open connections and lends them out.
 * Opening a brand-new connection for every query is slow; a pool reuses them.
 *
 * Exports:
 *  - pool               -> use pool.execute(sql, params) for single queries
 *  - withTransaction()  -> run several queries as one all-or-nothing unit
 *  - verifyConnection() -> used at startup to make sure MySQL is reachable
 *  - describeDbError()  -> turns low-level MySQL errors into helpful hints
 *  - closePool()        -> closes all connections (graceful shutdown, tests)
 */
const mysql = require('mysql2/promise');
const config = require('./env');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true, // wait (instead of failing) if all connections are busy
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  // Return DATE / TIMESTAMP values as plain strings (e.g. '1995-01-15').
  // Without this, a date of birth could shift by a day due to time zones.
  dateStrings: true,
  // Return DECIMAL columns (consultation_fee) as JS numbers instead of strings.
  decimalNumbers: true,
  // Enable TLS/SSL when connecting to cloud MySQL (Aiven, TiDB Cloud, etc.).
  // On local non-TLS MySQL 8 after a server restart, allow public key retrieval for caching_sha2_password.
  ...(config.db.ssl
    ? { ssl: { rejectUnauthorized: false } }
    : { allowPublicKeyRetrieval: true }),
});

// Make every pooled connection use strict SQL mode, so MySQL rejects bad
// data (e.g. negative numbers in UNSIGNED columns) instead of silently
// "fixing" it. MySQL 8 is strict by default; this guarantees it even if a
// local server was configured differently.
// MySQL runs commands on one connection in order, so this SET always
// finishes before the first real query on that connection.
pool.pool.on('connection', (connection) => {
  connection.query(
    "SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'",
    (error) => {
      // A failure here is not fatal (MySQL 8 is strict by default), but we
      // report it. Only the error code is logged, never credentials.
      if (error) console.warn(`[db] Could not set strict sql_mode: ${error.code}`);
    }
  );
});

/**
 * Runs `work(connection)` inside a transaction.
 *  - If `work` finishes, the transaction is COMMITted.
 *  - If `work` throws, everything is ROLLed BACK (nothing is saved).
 *  - The connection is ALWAYS returned to the pool (finally block).
 *
 * Usage:
 *   const result = await withTransaction(async (conn) => {
 *     await conn.execute('INSERT ...', [...]);
 *     await conn.execute('INSERT ...', [...]);
 *     return something;
 *   });
 */
async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // If rollback itself fails (e.g. connection lost) we still want the
      // ORIGINAL error to reach the caller, so we ignore this one.
    }
    throw error;
  } finally {
    connection.release();
  }
}

/** Pings MySQL and returns basic, non-sensitive server info. */
async function verifyConnection() {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.ping();
    const [rows] = await connection.query('SELECT DATABASE() AS database_name, VERSION() AS version');
    return rows[0];
  } finally {
    if (connection) connection.release();
  }
}

/**
 * Converts common connection errors into beginner-friendly hints.
 * Never includes the password.
 */
function describeDbError(error) {
  const target = `${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`;
  switch (error && error.code) {
    case 'ECONNREFUSED':
      return `MySQL refused the connection (${target}). Is the MySQL server running? Check DB_HOST and DB_PORT.`;
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `MySQL host "${config.db.host}" could not be found. Check DB_HOST.`;
    case 'ETIMEDOUT':
      return `Timed out connecting to MySQL (${target}). Check DB_HOST/DB_PORT and any firewall.`;
    case 'ER_ACCESS_DENIED_ERROR':
      return `MySQL rejected the username or password for "${config.db.user}". Check DB_USER and DB_PASSWORD.`;
    case 'ER_DBACCESS_DENIED_ERROR':
      return `User "${config.db.user}" has no access to database "${config.db.database}". Grant privileges (see database/create_app_user.sql).`;
    case 'ER_BAD_DB_ERROR':
      return `Database "${config.db.database}" does not exist. Run database/schema.sql in MySQL Workbench first.`;
    default:
      return `Could not connect to MySQL (${target}): ${error && error.code ? error.code : 'unknown error'}`;
  }
}

async function closePool() {
  await pool.end();
}

module.exports = { pool, withTransaction, verifyConnection, describeDbError, closePool };
