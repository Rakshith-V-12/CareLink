/**
 * Collects express-validator results and rejects invalid requests with
 * a consistent 400 JSON response.
 */
const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');

function validateRequest(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const errors = result.array({ onlyFirstError: true }).map((item) => ({
    field: item.path || item.param || 'body',
    message: item.msg,
  }));

  return next(new ApiError(400, 'Validation failed', errors));
}

module.exports = validateRequest;
