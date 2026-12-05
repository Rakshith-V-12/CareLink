const asyncHandler = require('../utils/asyncHandler');
const consentService = require('../services/consentService');

const createRequest = asyncHandler(async (req, res) => {
  const created = await consentService.createConsentRequest(req.user.profile_id, req.body);
  return res.status(201).json({
    success: true,
    message: 'Access request sent to patient',
    data: created,
  });
});

const listRequests = asyncHandler(async (req, res) => {
  const list = await consentService.listConsentRequests(req.user);
  return res.status(200).json({
    success: true,
    message: 'Consent requests retrieved successfully',
    data: list,
  });
});

const respondRequest = asyncHandler(async (req, res) => {
  const updated = await consentService.respondToConsentRequest(
    req.user.profile_id,
    req.params.requestId,
    req.body.status
  );
  return res.status(200).json({
    success: true,
    message: `Consent request ${req.body.status}`,
    data: updated,
  });
});

const getPatientHistory = asyncHandler(async (req, res) => {
  const history = await consentService.getPatientHistoryForDoctor(
    req.user.profile_id,
    req.params.patientId
  );
  return res.status(200).json({
    success: true,
    message: 'Patient medical history retrieved with active consent',
    data: history,
  });
});

module.exports = { createRequest, listRequests, respondRequest, getPatientHistory };
