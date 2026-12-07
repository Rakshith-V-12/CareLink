const express = require('express');
const { body } = require('express-validator');
const authenticate = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const asyncHandler = require('../utils/asyncHandler');
const { generateCareAIReply } = require('../services/careaiService');

const router = express.Router();

router.post(
  '/chat',
  authenticate,
  [
    body('message')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('message is required')
      .isLength({ max: 1000 })
      .withMessage('message must be at most 1000 characters'),
    body('history').optional().isArray({ max: 20 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const oidcToken = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || '';
    const result = await generateCareAIReply(req.user, req.body.message, req.body.history || [], {
      oidcToken: typeof oidcToken === 'string' ? oidcToken : '',
    });
    return res.status(200).json({
      success: true,
      message: 'CareAI reply generated',
      data: result,
    });
  })
);

module.exports = router;
