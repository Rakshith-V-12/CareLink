/**
 * Centralized 404 and error-handling middleware.
 * Ensures consistent JSON error responses without exposing stack traces,
 * SQL queries, or internal credentials.
 */
const ApiError = require('../utils/ApiError');

function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

function errorHandler(err, _req, res, _next) {
  // Malformed JSON body sent by the client
  if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400))) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON payload',
    });
  }

  // Known application errors
  if (err instanceof ApiError) {
    const payload = {
      success: false,
      message: err.message,
    };
    if (err.errors) {
      payload.errors = err.errors;
    }
    return res.status(err.statusCode).json(payload);
  }

  // JWT verification errors
  if (err && (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError')) {
    return res.status(401).json({
      success: false,
      message: err.name === 'TokenExpiredError' ? 'Authentication token has expired' : 'Invalid authentication token',
    });
  }

  // Common MySQL constraint / data errors mapped safely
  if (err && err.code) {
    switch (err.code) {
      case 'ER_DUP_ENTRY':
        return res.status(409).json({
          success: false,
          message: 'A record with the same unique value already exists',
        });
      case 'ER_NO_REFERENCED_ROW_2':
        return res.status(400).json({
          success: false,
          message: 'Referenced record does not exist or role mismatch',
        });
      case 'ER_CHECK_CONSTRAINT_VIOLATED':
      case 'ER_DATA_TOO_LONG':
      case 'ER_TRUNCATED_WRONG_VALUE':
      case 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD':
      case 'ER_WARN_DATA_OUT_OF_RANGE':
      case 'WARN_DATA_TRUNCATED':
        return res.status(400).json({
          success: false,
          message: 'Input value violates database constraints',
        });
      default:
        break;
    }
  }

  // Unexpected server error — log minimal safe info, return generic response
  console.error('[error]', err && err.code ? `${err.name} (${err.code})` : err && err.name ? err.name : 'UnexpectedError');
  return res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
}

module.exports = { notFoundHandler, errorHandler };
