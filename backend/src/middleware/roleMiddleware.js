/**
 * Role-based authorization middleware.
 * Must be placed AFTER authMiddleware so req.user is populated from MySQL.
 */
const ApiError = require('../utils/ApiError');

function authorizeRoles(...allowedRoles) {
  return function roleGuard(req, _res, next) {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to access this resource'));
    }
    return next();
  };
}

module.exports = authorizeRoles;
