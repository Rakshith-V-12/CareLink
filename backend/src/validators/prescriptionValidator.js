const { body, param } = require('express-validator');

const createPrescriptionValidation = [
  param('appointmentId')
    .isInt({ min: 1 })
    .withMessage('appointmentId must be a positive integer')
    .toInt(),

  body('diagnosis')
    .trim()
    .notEmpty()
    .withMessage('diagnosis is required')
    .isLength({ max: 255 })
    .withMessage('diagnosis must not exceed 255 characters'),

  body('notes')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 2000 })
    .withMessage('notes must not exceed 2000 characters'),

  body('items')
    .isArray({ min: 1 })
    .withMessage('items must be a non-empty array of prescribed medicines'),

  body('items.*.medicine_name')
    .trim()
    .notEmpty()
    .withMessage('Each item must include medicine_name')
    .isLength({ max: 150 })
    .withMessage('medicine_name must not exceed 150 characters'),

  body('items.*.dosage_instructions')
    .trim()
    .notEmpty()
    .withMessage('Each item must include dosage_instructions')
    .isLength({ max: 150 })
    .withMessage('dosage_instructions must not exceed 150 characters'),

  body('items.*.frequency')
    .trim()
    .notEmpty()
    .withMessage('Each item must include frequency')
    .isLength({ max: 100 })
    .withMessage('frequency must not exceed 100 characters'),

  body('items.*.duration')
    .trim()
    .notEmpty()
    .withMessage('Each item must include duration')
    .isLength({ max: 100 })
    .withMessage('duration must not exceed 100 characters'),

  body('items.*.quantity')
    .isInt({ min: 1, max: 10000 })
    .withMessage('Each item quantity must be an integer between 1 and 10000')
    .toInt(),
];

const prescriptionIdParamValidation = [
  param('prescriptionId')
    .isInt({ min: 1 })
    .withMessage('prescriptionId must be a positive integer')
    .toInt(),
];

module.exports = {
  createPrescriptionValidation,
  prescriptionIdParamValidation,
};
