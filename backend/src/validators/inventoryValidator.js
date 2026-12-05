const { body, param, query } = require('express-validator');

const browseMedicinesValidation = [
  query('search').optional().trim().isLength({ max: 100 }),
  query('category').optional().trim().isLength({ max: 100 }),
  query('pharmacy_id')
    .optional()
    .isInt({ min: 1 })
    .withMessage('pharmacy_id must be a positive integer')
    .toInt(),
];

const addInventoryValidation = [
  body().custom((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Request body must be a JSON object');
    }
    const hasMedicineId = value.medicine_id !== undefined && value.medicine_id !== null;
    const hasName = typeof value.name === 'string' && value.name.trim().length > 0;
    if (!hasMedicineId && !hasName) {
      throw new Error('Provide either medicine_id or medicine name');
    }
    return true;
  }),

  body('medicine_id')
    .optional({ nullable: true })
    .isInt({ min: 1 })
    .withMessage('medicine_id must be a positive integer')
    .toInt(),

  body('name')
    .optional()
    .trim()
    .isLength({ min: 1, max: 150 })
    .withMessage('Medicine name must be between 1 and 150 characters'),

  body('generic_name')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 150 })
    .withMessage('generic_name must not exceed 150 characters'),

  body('category')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 100 })
    .withMessage('category must not exceed 100 characters'),

  body('manufacturer')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 150 })
    .withMessage('manufacturer must not exceed 150 characters'),

  body('dosage_form')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 50 })
    .withMessage('dosage_form must not exceed 50 characters'),

  body('strength')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 50 })
    .withMessage('strength must not exceed 50 characters'),

  body('requires_prescription')
    .optional()
    .isBoolean()
    .withMessage('requires_prescription must be a boolean')
    .toBoolean(),

  body('stock_quantity')
    .notEmpty()
    .withMessage('stock_quantity is required')
    .isInt({ min: 0, max: 1000000 })
    .withMessage('stock_quantity must be a non-negative integer')
    .toInt(),

  body('unit_price')
    .notEmpty()
    .withMessage('unit_price is required')
    .isFloat({ min: 0, max: 99999999.99 })
    .withMessage('unit_price must be a non-negative number')
    .toFloat(),

  body('is_available')
    .optional()
    .isBoolean()
    .withMessage('is_available must be a boolean')
    .toBoolean(),
];

const inventoryIdParamValidation = [
  param('inventoryId')
    .isInt({ min: 1 })
    .withMessage('inventoryId must be a positive integer')
    .toInt(),
];

const updateInventoryValidation = [
  ...inventoryIdParamValidation,
  body().custom((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Request body must be a JSON object');
    }
    const updatable = ['stock_quantity', 'unit_price', 'is_available'];
    const hasOne = updatable.some((key) => Object.prototype.hasOwnProperty.call(value, key));
    if (!hasOne) {
      throw new Error('Provide at least one of: stock_quantity, unit_price, is_available');
    }
    return true;
  }),

  body('stock_quantity')
    .optional()
    .isInt({ min: 0, max: 1000000 })
    .withMessage('stock_quantity must be a non-negative integer')
    .toInt(),

  body('unit_price')
    .optional()
    .isFloat({ min: 0, max: 99999999.99 })
    .withMessage('unit_price must be a non-negative number')
    .toFloat(),

  body('is_available')
    .optional()
    .isBoolean()
    .withMessage('is_available must be a boolean')
    .toBoolean(),
];

module.exports = {
  browseMedicinesValidation,
  addInventoryValidation,
  inventoryIdParamValidation,
  updateInventoryValidation,
};
