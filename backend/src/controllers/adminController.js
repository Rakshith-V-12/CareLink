const asyncHandler = require('../utils/asyncHandler');
const adminService = require('../services/adminService');

const getOverview = asyncHandler(async (_req, res) => {
  const overview = await adminService.getAdminOverview();
  return res.status(200).json({
    success: true,
    message: 'Admin overview retrieved successfully',
    data: overview,
  });
});

const listUsers = asyncHandler(async (req, res) => {
  const users = await adminService.listUsersForAdmin({
    role: req.query.role,
    search: req.query.search,
  });
  return res.status(200).json({
    success: true,
    message: 'Users retrieved successfully',
    data: users,
  });
});

const updateUserStatus = asyncHandler(async (req, res) => {
  const updated = await adminService.updateUserActiveStatus(req.params.userId, req.body.is_active);
  return res.status(200).json({
    success: true,
    message: `User account ${updated.is_active ? 'activated' : 'deactivated'}`,
    data: updated,
  });
});

module.exports = { getOverview, listUsers, updateUserStatus };
