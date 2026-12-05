const asyncHandler = require('../utils/asyncHandler');
const appointmentService = require('../services/appointmentService');

const createAppointment = asyncHandler(async (req, res) => {
  const appointment = await appointmentService.createAppointment(req.user.profile_id, req.body);
  return res.status(201).json({
    success: true,
    message: 'Appointment booked successfully',
    data: appointment,
  });
});

const listAppointments = asyncHandler(async (req, res) => {
  const appointments = await appointmentService.listAppointments(req.user, {
    status: req.query.status,
  });
  return res.status(200).json({
    success: true,
    message: 'Appointments retrieved successfully',
    data: appointments,
  });
});

const getAppointmentById = asyncHandler(async (req, res) => {
  const appointment = await appointmentService.getAppointmentById(req.user, req.params.appointmentId);
  return res.status(200).json({
    success: true,
    message: 'Appointment retrieved successfully',
    data: appointment,
  });
});

const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const updated = await appointmentService.updateAppointmentStatus(
    req.user,
    req.params.appointmentId,
    req.body
  );
  return res.status(200).json({
    success: true,
    message: 'Appointment status updated successfully',
    data: updated,
  });
});

module.exports = {
  createAppointment,
  listAppointments,
  getAppointmentById,
  updateAppointmentStatus,
};
