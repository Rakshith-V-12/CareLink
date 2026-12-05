const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');
const { registerValidation, loginValidation } = require('../validators/authValidator');

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const changePasswordValidation = [
  body('current_password').isString().notEmpty().withMessage('Current password is required'),
  body('new_password')
    .isString()
    .isLength({ min: 8, max: 72 })
    .withMessage('New password must be between 8 and 72 characters')
    .matches(/[A-Za-z]/)
    .withMessage('New password must contain at least one letter')
    .matches(/[0-9]/)
    .withMessage('New password must contain at least one number'),
];

router.post('/register', authLimiter, registerValidation, validateRequest, authController.register);
router.post('/login', authLimiter, loginValidation, validateRequest, authController.login);
router.get('/me', authenticate, authController.getMe);
router.post('/logout', authenticate, authController.logout);
router.put('/password', authenticate, changePasswordValidation, validateRequest, authController.changePassword);

module.exports = router;
