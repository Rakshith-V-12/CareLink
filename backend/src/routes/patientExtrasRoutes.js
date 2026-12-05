const express = require('express');
const { body, param } = require('express-validator');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const ctrl = require('../controllers/patientExtrasController');
const { ROLES } = require('../config/roles');

const router = express.Router();

router.use(authenticate, authorizeRoles(ROLES.PATIENT));

router.get('/alarms', ctrl.listAlarms);
router.post(
  '/alarms',
  [
    body('medicine_name').trim().notEmpty().withMessage('medicine_name is required').isLength({ max: 150 }),
    body('dosage_note').optional().trim().isLength({ max: 200 }),
    body('alarm_time').optional().trim().isLength({ max: 20 }),
    body('period').optional().isIn(['AM', 'PM']),
  ],
  validateRequest,
  ctrl.createAlarm
);
router.patch(
  '/alarms/:alarmId',
  [param('alarmId').isInt({ min: 1 }).toInt(), body('is_taken').isBoolean().toBoolean()],
  validateRequest,
  ctrl.toggleAlarm
);
router.delete('/alarms/:alarmId', [param('alarmId').isInt({ min: 1 }).toInt()], validateRequest, ctrl.deleteAlarm);

router.get('/family', ctrl.listFamily);
router.post(
  '/family',
  [
    body('member_name').trim().notEmpty().withMessage('member_name is required').isLength({ max: 100 }),
    body('relationship').optional().trim().isLength({ max: 50 }),
    body('blood_group').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 10 }),
  ],
  validateRequest,
  ctrl.addFamilyMember
);
router.delete('/family/:memberId', [param('memberId').isInt({ min: 1 }).toInt()], validateRequest, ctrl.deleteFamilyMember);

module.exports = router;
