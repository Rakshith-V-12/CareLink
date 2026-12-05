const asyncHandler = require('../utils/asyncHandler');
const prescriptionService = require('../services/prescriptionService');

const createPrescription = asyncHandler(async (req, res) => {
  const prescription = await prescriptionService.createPrescription(
    req.user.profile_id,
    req.params.appointmentId,
    req.body
  );
  return res.status(201).json({
    success: true,
    message: 'Prescription created successfully',
    data: prescription,
  });
});

const listPrescriptions = asyncHandler(async (req, res) => {
  const prescriptions = await prescriptionService.listPrescriptions(req.user);
  return res.status(200).json({
    success: true,
    message: 'Prescriptions retrieved successfully',
    data: prescriptions,
  });
});

const getPrescriptionById = asyncHandler(async (req, res) => {
  const prescription = await prescriptionService.getPrescriptionById(
    req.user,
    req.params.prescriptionId
  );
  return res.status(200).json({
    success: true,
    message: 'Prescription retrieved successfully',
    data: prescription,
  });
});

module.exports = {
  createPrescription,
  listPrescriptions,
  getPrescriptionById,
};
