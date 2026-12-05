const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const userController = require('../controllers/userController');
const { ROLES } = require('../config/roles');
const {
  makeProfileUpdateValidation,
  doctorListValidation,
  doctorIdParamValidation,
} = require('../validators/userValidator');

const router = express.Router();

// Generic Phase 1 profile endpoints (any authenticated role -> own profile)
router.get('/users/profile', authenticate, userController.getMyProfile);
router.put(
  '/users/profile',
  authenticate,
  makeProfileUpdateValidation(),
  validateRequest,
  userController.updateMyProfile
);

// Phase 2 role-specific profile endpoints
router.get('/patient/profile', authenticate, authorizeRoles(ROLES.PATIENT), userController.getMyProfile);
router.put(
  '/patient/profile',
  authenticate,
  authorizeRoles(ROLES.PATIENT),
  makeProfileUpdateValidation(ROLES.PATIENT),
  validateRequest,
  userController.updateMyProfile
);

router.get('/doctor/profile', authenticate, authorizeRoles(ROLES.DOCTOR), userController.getMyProfile);
router.put(
  '/doctor/profile',
  authenticate,
  authorizeRoles(ROLES.DOCTOR),
  makeProfileUpdateValidation(ROLES.DOCTOR),
  validateRequest,
  userController.updateMyProfile
);

router.get('/pharmacy/profile', authenticate, authorizeRoles(ROLES.PHARMACIST), userController.getMyProfile);
router.put(
  '/pharmacy/profile',
  authenticate,
  authorizeRoles(ROLES.PHARMACIST),
  makeProfileUpdateValidation(ROLES.PHARMACIST),
  validateRequest,
  userController.updateMyProfile
);

// Phase 1 role-protected dashboard summary endpoints
router.get('/patient/dashboard', authenticate, authorizeRoles(ROLES.PATIENT), userController.getRoleDashboard);
router.get('/doctor/dashboard', authenticate, authorizeRoles(ROLES.DOCTOR), userController.getRoleDashboard);
router.get('/pharmacy/dashboard', authenticate, authorizeRoles(ROLES.PHARMACIST), userController.getRoleDashboard);

// Phase 2 doctor discovery endpoints
router.get(
  '/doctors',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR, ROLES.PHARMACIST),
  doctorListValidation,
  validateRequest,
  userController.listDoctors
);
router.get(
  '/doctors/:doctorId',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR, ROLES.PHARMACIST),
  doctorIdParamValidation,
  validateRequest,
  userController.getDoctorById
);

module.exports = router;
