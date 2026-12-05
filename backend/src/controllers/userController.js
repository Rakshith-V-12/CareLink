const asyncHandler = require('../utils/asyncHandler');
const userService = require('../services/userService');

const getMyProfile = asyncHandler(async (req, res) => {
  const profile = await userService.getUserProfile(req.user.id, req.user.role);
  return res.status(200).json({
    success: true,
    message: 'Profile retrieved successfully',
    data: profile,
  });
});

const updateMyProfile = asyncHandler(async (req, res) => {
  const updated = await userService.updateUserProfile(req.user.id, req.user.role, req.body);
  return res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    data: updated,
  });
});

const getRoleDashboard = asyncHandler(async (req, res) => {
  const profile = await userService.getUserProfile(req.user.id, req.user.role);
  return res.status(200).json({
    success: true,
    message: `Welcome to the ${req.user.role} dashboard`,
    data: {
      role: req.user.role,
      user: {
        id: profile.id,
        full_name: profile.full_name,
        email: profile.email,
      },
      profile: profile.profile,
    },
  });
});

const listDoctors = asyncHandler(async (req, res) => {
  const doctors = await userService.listDoctors({
    specialization: req.query.specialization,
    search: req.query.search,
  });
  return res.status(200).json({
    success: true,
    message: 'Doctors retrieved successfully',
    data: doctors,
  });
});

const getDoctorById = asyncHandler(async (req, res) => {
  const doctor = await userService.getDoctorById(req.params.doctorId);
  return res.status(200).json({
    success: true,
    message: 'Doctor profile retrieved successfully',
    data: doctor,
  });
});

module.exports = {
  getMyProfile,
  updateMyProfile,
  getRoleDashboard,
  listDoctors,
  getDoctorById,
};
