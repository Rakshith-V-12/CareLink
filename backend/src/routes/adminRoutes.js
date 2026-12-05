const express = require('express');
const { body, param } = require('express-validator');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const adminController = require('../controllers/adminController');

const router = express.Router();

// Every admin route requires a valid JWT issued from admin_accounts
router.use(authenticate, authorizeRoles('admin'));

router.get('/overview', adminController.getOverview);
router.get('/users', adminController.listUsers);
router.patch(
  '/users/:userId/status',
  [
    param('userId').isInt({ min: 1 }).toInt(),
    body('is_active').isBoolean().withMessage('is_active must be a boolean').toBoolean(),
  ],
  validateRequest,
  adminController.updateUserStatus
);

module.exports = router;
