/**
 * Environment configuration
 * -------------------------
 * Loads backend/.env, checks that every required variable is present and
 * sensible, and exports ONE frozen config object for the rest of the app.
 *
 * Why a separate file?
 *  - Every other file reads settings from here instead of process.env, so
 *    a typo in a variable name is caught once, at startup ("fail fast").
 *  - Error messages list variable NAMES only, never their values, so
 *    secrets are never printed to the terminal.
 */
const path = require('path');
const dotenv = require('dotenv');

// Load backend/.env regardless of the folder the process was started from.
// `quiet: true` stops dotenv from printing its own log line.
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env'), quiet: true });

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

const REQUIRED_VARS = [
  'DB_HOST',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
  'FRONTEND_URL',
];

function buildConfig() {
  // DB_PASSWORD may legitimately be an empty string on some local setups,
  // so we only treat a variable as missing when it is not defined at all.
  const missing = REQUIRED_VARS.filter((name) => {
    const value = process.env[name];
    if (value === undefined) return true;
    return name !== 'DB_PASSWORD' && value.trim() === '';
  });

  if (missing.length > 0) {
    throw new ConfigError(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy backend/.env.example to backend/.env and fill in the values.'
    );
  }

  const problems = [];

  const port = Number(process.env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push('PORT must be an integer between 1 and 65535');
  }

  const dbPort = Number(process.env.DB_PORT || 3306);
  if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
    problems.push('DB_PORT must be an integer between 1 and 65535');
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (jwtSecret.length < 32 || jwtSecret === 'replace_with_a_secure_random_secret') {
    problems.push('JWT_SECRET must be a random value of at least 32 characters (see .env.example)');
  }

  // Accepts plain seconds ("3600") or a number with a unit ("15m", "1h", "7d").
  const jwtExpiresIn = process.env.JWT_EXPIRES_IN.trim();
  if (!/^\d+$/.test(jwtExpiresIn) && !/^\d+\s*(s|m|h|d)$/i.test(jwtExpiresIn)) {
    problems.push('JWT_EXPIRES_IN must look like "3600", "15m", "1h" or "1d"');
  }

  // FRONTEND_URL can hold several origins separated by commas.
  const corsOrigins = process.env.FRONTEND_URL.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  for (const origin of corsOrigins) {
    try {
      const url = new URL(origin);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('bad protocol');
    } catch {
      problems.push(`FRONTEND_URL contains an invalid URL: "${origin}"`);
    }
  }
  if (corsOrigins.includes('*')) {
    problems.push('FRONTEND_URL must list explicit origins, "*" is not allowed');
  }

  if (problems.length > 0) {
    throw new ConfigError(`Invalid environment configuration:\n  - ${problems.join('\n  - ')}`);
  }

  const nodeEnv = process.env.NODE_ENV || 'development';

  return Object.freeze({
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port,
    db: Object.freeze({
      host: process.env.DB_HOST,
      port: dbPort,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ssl: String(process.env.DB_SSL || '').toLowerCase() === 'true',
    }),
    jwt: Object.freeze({
      secret: jwtSecret,
      expiresIn: /^\d+$/.test(jwtExpiresIn) ? Number(jwtExpiresIn) : jwtExpiresIn,
    }),
    corsOrigins: Object.freeze(corsOrigins),
  });
}

module.exports = buildConfig();
module.exports.ConfigError = ConfigError;
