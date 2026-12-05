const asyncHandler = require('../utils/asyncHandler');
const orderService = require('../services/orderService');

const createOrder = asyncHandler(async (req, res) => {
  const order = await orderService.createOrder(req.user.profile_id, req.body);
  return res.status(201).json({
    success: true,
    message: 'Medicine order placed successfully',
    data: order,
  });
});

const listOrders = asyncHandler(async (req, res) => {
  const orders = await orderService.listOrders(req.user, {
    status: req.query.status,
  });
  return res.status(200).json({
    success: true,
    message: 'Orders retrieved successfully',
    data: orders,
  });
});

const getOrderById = asyncHandler(async (req, res) => {
  const order = await orderService.getOrderById(req.user, req.params.orderId);
  return res.status(200).json({
    success: true,
    message: 'Order retrieved successfully',
    data: order,
  });
});

const updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrderStatus(
    req.user.profile_id,
    req.params.orderId,
    req.body.status
  );
  return res.status(200).json({
    success: true,
    message: 'Order status updated successfully',
    data: order,
  });
});

module.exports = {
  createOrder,
  listOrders,
  getOrderById,
  updateOrderStatus,
};
