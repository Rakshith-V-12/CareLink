const asyncHandler = require('../utils/asyncHandler');
const svc = require('../services/patientExtrasService');

const listAlarms = asyncHandler(async (req, res) => {
  const data = await svc.listAlarms(req.user.profile_id);
  return res.status(200).json({ success: true, message: 'Alarms retrieved', data });
});

const createAlarm = asyncHandler(async (req, res) => {
  const data = await svc.createAlarm(req.user.profile_id, req.body);
  return res.status(201).json({ success: true, message: 'Alarm created', data });
});

const toggleAlarm = asyncHandler(async (req, res) => {
  const data = await svc.toggleAlarm(req.user.profile_id, req.params.alarmId, req.body.is_taken);
  return res.status(200).json({ success: true, message: 'Alarm updated', data });
});

const deleteAlarm = asyncHandler(async (req, res) => {
  await svc.deleteAlarm(req.user.profile_id, req.params.alarmId);
  return res.status(200).json({ success: true, message: 'Alarm deleted', data: null });
});

const listFamily = asyncHandler(async (req, res) => {
  const data = await svc.listFamily(req.user.profile_id);
  return res.status(200).json({ success: true, message: 'Family circle retrieved', data });
});

const addFamilyMember = asyncHandler(async (req, res) => {
  const data = await svc.addFamilyMember(req.user.profile_id, req.body);
  return res.status(201).json({ success: true, message: 'Family member added', data });
});

const deleteFamilyMember = asyncHandler(async (req, res) => {
  await svc.deleteFamilyMember(req.user.profile_id, req.params.memberId);
  return res.status(200).json({ success: true, message: 'Family member removed', data: null });
});

module.exports = {
  listAlarms,
  createAlarm,
  toggleAlarm,
  deleteAlarm,
  listFamily,
  addFamilyMember,
  deleteFamilyMember,
};
