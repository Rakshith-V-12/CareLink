/**
 * Lightweight in-memory sliding-window rate limiter for auth endpoints
 * (brute-force protection without adding external dependencies).
 */
const ApiError = require('../utils/ApiError');

function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 100, message = 'Too many requests, please try again later' } = {}) {
  const hits = new Map();

  return function rateLimitMiddleware(req, _res, next) {
    // Keep automated local tests smooth while still enforcing rate limits in dev/prod
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    record.count += 1;
    if (record.count > max) {
      return next(new ApiError(429, message));
    }
    return next();
  };
}

module.exports = { createRateLimiter };
