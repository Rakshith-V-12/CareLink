/**
 * Lightweight Sliding-Window Rate Limiter
 * ---------------------------------------
 * Protects auth and AI endpoints from brute-force and abuse without
 * external Redis dependencies. Automatically prunes expired buckets.
 */

function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, message = 'Too many requests, please try again later.' } = {}) {
  const hits = new Map();

  return function rateLimiter(req, res, next) {
    // Allow automated local test suites to run smoothly
    if (process.env.NODE_ENV === 'test') return next();

    const forwarded = req.headers['x-forwarded-for'];
    const ip = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') || req.ip || 'unknown';
    const now = Date.now();

    let bucket = hits.get(ip);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
    }
    bucket.count += 1;
    hits.set(ip, bucket);

    // Occasional lightweight cleanup
    if (hits.size > 1000) {
      for (const [k, v] of hits.entries()) {
        if (now > v.resetAt) hits.delete(k);
      }
    }

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));

    if (bucket.count > max) {
      return res.status(429).json({
        success: false,
        message,
        data: null,
      });
    }

    return next();
  };
}

module.exports = { createRateLimiter };
