const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');

const register = asyncHandler(async (req, res) => {
  const user = await authService.registerUser(req.body);
  return res.status(201).json({
    success: true,
    message: 'User registered successfully',
    data: user,
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body);
  return res.status(200).json({
    success: true,
    message: 'Login successful',
    data: result,
  });
});

const getMe = asyncHandler(async (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Authenticated user retrieved successfully',
    data: req.user,
  });
});

const logout = asyncHandler(async (_req, res) => {
  // Stateless JWT logout: the client must discard its stored token.
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully. Please discard your authentication token on the client.',
    data: null,
  });
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user, req.body);
  return res.status(200).json({
    success: true,
    message: 'Password updated successfully',
    data: null,
  });
});

module.exports = { register, login, getMe, logout, changePassword };
