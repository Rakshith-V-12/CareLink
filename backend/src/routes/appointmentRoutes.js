const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const appointmentController = require('../controllers/appointmentController');
const prescriptionController = require('../controllers/prescriptionController');
const { ROLES } = require('../config/roles');
const {
  createAppointmentValidation,
  listAppointmentsValidation,
  appointmentIdParamValidation,
  updateAppointmentStatusValidation,
} = require('../validators/appointmentValidator');
const { createPrescriptionValidation } = require('../validators/prescriptionValidator');

const router = express.Router();

router.post(
  '/',
  authenticate,
  authorizeRoles(ROLES.PATIENT),
  createAppointmentValidation,
  validateRequest,
  appointmentController.createAppointment
);

router.get(
  '/',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR),
  listAppointmentsValidation,
  validateRequest,
  appointmentController.listAppointments
);

router.get(
  '/:appointmentId',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR),
  appointmentIdParamValidation,
  validateRequest,
  appointmentController.getAppointmentById
);

router.patch(
  '/:appointmentId/status',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR),
  updateAppointmentStatusValidation,
  validateRequest,
  appointmentController.updateAppointmentStatus
);

// Doctor creates a prescription for their appointment
router.post(
  '/:appointmentId/prescriptions',
  authenticate,
  authorizeRoles(ROLES.DOCTOR),
  createPrescriptionValidation,
  validateRequest,
  prescriptionController.createPrescription
);

module.exports = router;
