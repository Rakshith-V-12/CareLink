const { body, param, query } = require('express-validator');
const { ORDER_STATUSES } = require('../utils/statusTransitions');

const createOrderValidation = [
  body('pharmacy_id')
    .isInt({ min: 1 })
    .withMessage('pharmacy_id must be a positive integer')
    .toInt(),

  body('prescription_id')
    .optional({ nullable: true })
    .isInt({ min: 1 })
    .withMessage('prescription_id must be a positive integer')
    .toInt(),

  body('delivery_address')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 255 })
    .withMessage('delivery_address must not exceed 255 characters'),

  body('notes')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('notes must not exceed 500 characters'),

  body('items')
    .isArray({ min: 1 })
    .withMessage('items must be a non-empty array')
    .custom((items) => {
      const seen = new Set();
      for (const item of items) {
        const id = Number(item && item.inventory_id);
        if (seen.has(id)) {
          throw new Error('Duplicate inventory_id entries are not allowed in the same order; combine quantities instead');
        }
        seen.add(id);
      }
      return true;
    }),

  body('items.*.inventory_id')
    .isInt({ min: 1 })
    .withMessage('Each item must have a positive integer inventory_id')
    .toInt(),

  body('items.*.quantity')
    .isInt({ min: 1, max: 10000 })
    .withMessage('Each item quantity must be an integer between 1 and 10000')
    .toInt(),
];

const listOrdersValidation = [
  query('status')
    .optional()
    .isIn(ORDER_STATUSES)
    .withMessage(`status must be one of: ${ORDER_STATUSES.join(', ')}`),
];

const orderIdParamValidation = [
  param('orderId')
    .isInt({ min: 1 })
    .withMessage('orderId must be a positive integer')
    .toInt(),
];

const updateOrderStatusValidation = [
  ...orderIdParamValidation,
  body('status')
    .trim()
    .notEmpty()
    .withMessage('status is required')
    .isIn(ORDER_STATUSES)
    .withMessage(`status must be one of: ${ORDER_STATUSES.join(', ')}`),
];

module.exports = {
  createOrderValidation,
  listOrdersValidation,
  orderIdParamValidation,
  updateOrderStatusValidation,
};
