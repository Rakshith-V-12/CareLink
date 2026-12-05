const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const prescriptionController = require('../controllers/prescriptionController');
const { ROLES } = require('../config/roles');
const { prescriptionIdParamValidation } = require('../validators/prescriptionValidator');

const router = express.Router();

router.get(
  '/',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR),
  prescriptionController.listPrescriptions
);

router.get(
  '/:prescriptionId',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR, ROLES.PHARMACIST),
  prescriptionIdParamValidation,
  validateRequest,
  prescriptionController.getPrescriptionById
);

module.exports = router;
