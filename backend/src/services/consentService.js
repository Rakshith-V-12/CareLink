const { pool } = require('../config/db');
const { ROLES } = require('../config/roles');
const ApiError = require('../utils/ApiError');

async function createConsentRequest(doctorProfileId, { patient_id, appointment_id = null, reason }) {
  // Confirm the doctor actually has an appointment with this patient
  const [apptRows] = await pool.execute(
    'SELECT id FROM appointments WHERE doctor_id = ? AND patient_id = ? LIMIT 1',
    [doctorProfileId, patient_id]
  );
  if (apptRows.length === 0) {
    throw new ApiError(403, 'You can only request history access for patients assigned to your appointments');
  }

  const [result] = await pool.execute(
    `INSERT INTO record_access_requests (doctor_id, patient_id, appointment_id, reason, status)
     VALUES (?, ?, ?, ?, 'pending')`,
    [doctorProfileId, patient_id, appointment_id || apptRows[0].id, reason.trim()]
  );

  const [rows] = await pool.execute(
    `SELECT r.id, r.doctor_id, r.patient_id, r.appointment_id, r.reason, r.status, r.expires_at, r.created_at,
            du.full_name AS doctor_name, dp.specialization AS doctor_specialization,
            pu.full_name AS patient_name
       FROM record_access_requests AS r
       JOIN doctor_profiles  AS dp ON dp.id = r.doctor_id
       JOIN users            AS du ON du.id = dp.user_id
       JOIN patient_profiles AS pp ON pp.id = r.patient_id
       JOIN users            AS pu ON pu.id = pp.user_id
      WHERE r.id = ? LIMIT 1`,
    [result.insertId]
  );
  return rows[0];
}

async function listConsentRequests(user) {
  const where = user.role === ROLES.DOCTOR ? 'r.doctor_id = ?' : 'r.patient_id = ?';
  const [rows] = await pool.execute(
    `SELECT r.id, r.doctor_id, r.patient_id, r.appointment_id, r.reason, r.status, r.expires_at, r.created_at,
            du.full_name AS doctor_name, dp.specialization AS doctor_specialization,
            pu.full_name AS patient_name
       FROM record_access_requests AS r
       JOIN doctor_profiles  AS dp ON dp.id = r.doctor_id
       JOIN users            AS du ON du.id = dp.user_id
       JOIN patient_profiles AS pp ON pp.id = r.patient_id
       JOIN users            AS pu ON pu.id = pp.user_id
      WHERE ${where}
      ORDER BY r.created_at DESC, r.id DESC`,
    [user.profile_id]
  );
  return rows;
}

async function respondToConsentRequest(patientProfileId, requestId, decision) {
  const [existing] = await pool.execute(
    'SELECT id, patient_id, status FROM record_access_requests WHERE id = ? LIMIT 1',
    [requestId]
  );
  if (existing.length === 0) {
    throw new ApiError(404, 'Consent request not found');
  }
  if (existing[0].patient_id !== patientProfileId) {
    throw new ApiError(403, 'You can only respond to consent requests addressed to you');
  }

  if (decision === 'approved') {
    await pool.execute(
      "UPDATE record_access_requests SET status = 'approved', expires_at = DATE_ADD(NOW(), INTERVAL 24 HOUR) WHERE id = ?",
      [requestId]
    );
  } else {
    await pool.execute(
      "UPDATE record_access_requests SET status = 'denied', expires_at = NULL WHERE id = ?",
      [requestId]
    );
  }

  const [rows] = await pool.execute(
    `SELECT r.id, r.doctor_id, r.patient_id, r.appointment_id, r.reason, r.status, r.expires_at, r.created_at,
            du.full_name AS doctor_name, dp.specialization AS doctor_specialization,
            pu.full_name AS patient_name
       FROM record_access_requests AS r
       JOIN doctor_profiles  AS dp ON dp.id = r.doctor_id
       JOIN users            AS du ON du.id = dp.user_id
       JOIN patient_profiles AS pp ON pp.id = r.patient_id
       JOIN users            AS pu ON pu.id = pp.user_id
      WHERE r.id = ? LIMIT 1`,
    [requestId]
  );
  return rows[0];
}

async function getPatientHistoryForDoctor(doctorProfileId, patientId) {
  const [grants] = await pool.execute(
    `SELECT id, expires_at
       FROM record_access_requests
      WHERE doctor_id = ? AND patient_id = ? AND status = 'approved' AND expires_at > NOW()
      ORDER BY expires_at DESC
      LIMIT 1`,
    [doctorProfileId, patientId]
  );
  if (grants.length === 0) {
    throw new ApiError(403, 'Active patient consent is required to view full medical history');
  }

  const [prescriptions] = await pool.execute(
    `SELECT p.id, p.appointment_id, p.diagnosis, p.notes, p.created_at,
            du.full_name AS doctor_name, dp.specialization AS doctor_specialization
       FROM prescriptions AS p
       JOIN doctor_profiles AS dp ON dp.id = p.doctor_id
       JOIN users           AS du ON du.id = dp.user_id
      WHERE p.patient_id = ?
      ORDER BY p.created_at DESC`,
    [patientId]
  );

  if (prescriptions.length > 0) {
    const ids = prescriptions.map((p) => p.id);
    const placeholders = ids.map(() => '?').join(', ');
    const [items] = await pool.execute(
      `SELECT id, prescription_id, medicine_name, dosage_instructions, frequency, duration, quantity
         FROM prescription_items
        WHERE prescription_id IN (${placeholders})
        ORDER BY id ASC`,
      ids
    );
    const byId = new Map();
    for (const it of items) {
      if (!byId.has(it.prescription_id)) byId.set(it.prescription_id, []);
      byId.get(it.prescription_id).push(it);
    }
    for (const p of prescriptions) {
      p.items = byId.get(p.id) || [];
    }
  }

  return {
    expires_at: grants[0].expires_at,
    prescriptions,
  };
}

module.exports = {
  createConsentRequest,
  listConsentRequests,
  respondToConsentRequest,
  getPatientHistoryForDoctor,
};
