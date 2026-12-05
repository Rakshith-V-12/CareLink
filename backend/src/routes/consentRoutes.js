const express = require('express');
const { body, param } = require('express-validator');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const consentController = require('../controllers/consentController');
const { ROLES } = require('../config/roles');

const router = express.Router();

router.post(
  '/requests',
  authenticate,
  authorizeRoles(ROLES.DOCTOR),
  [
    body('patient_id').isInt({ min: 1 }).withMessage('patient_id must be a positive integer').toInt(),
    body('appointment_id').optional({ nullable: true }).isInt({ min: 1 }).toInt(),
    body('reason').trim().notEmpty().withMessage('reason is required').isLength({ max: 500 }),
  ],
  validateRequest,
  consentController.createRequest
);

router.get(
  '/requests',
  authenticate,
  authorizeRoles(ROLES.DOCTOR, ROLES.PATIENT),
  consentController.listRequests
);

router.patch(
  '/requests/:requestId',
  authenticate,
  authorizeRoles(ROLES.PATIENT),
  [
    param('requestId').isInt({ min: 1 }).toInt(),
    body('status').isIn(['approved', 'denied']).withMessage('status must be approved or denied'),
  ],
  validateRequest,
  consentController.respondRequest
);

router.get(
  '/patients/:patientId/history',
  authenticate,
  authorizeRoles(ROLES.DOCTOR),
  [param('patientId').isInt({ min: 1 }).toInt()],
  validateRequest,
  consentController.getPatientHistory
);

module.exports = router;
