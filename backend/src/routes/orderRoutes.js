const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const orderController = require('../controllers/orderController');
const { ROLES } = require('../config/roles');
const {
  createOrderValidation,
  listOrdersValidation,
  orderIdParamValidation,
  updateOrderStatusValidation,
} = require('../validators/orderValidator');

const router = express.Router();

router.post(
  '/orders',
  authenticate,
  authorizeRoles(ROLES.PATIENT),
  createOrderValidation,
  validateRequest,
  orderController.createOrder
);

router.get(
  '/orders',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.PHARMACIST),
  listOrdersValidation,
  validateRequest,
  orderController.listOrders
);

router.get(
  '/orders/:orderId',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.PHARMACIST),
  orderIdParamValidation,
  validateRequest,
  orderController.getOrderById
);

router.patch(
  '/pharmacy/orders/:orderId/status',
  authenticate,
  authorizeRoles(ROLES.PHARMACIST),
  updateOrderStatusValidation,
  validateRequest,
  orderController.updateOrderStatus
);

module.exports = router;
