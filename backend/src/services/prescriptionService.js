const { pool, withTransaction } = require('../config/db');
const { ROLES } = require('../config/roles');
const ApiError = require('../utils/ApiError');

async function attachItemsToPrescriptions(prescriptions) {
  if (prescriptions.length === 0) return [];
  const ids = prescriptions.map((p) => p.id);
  const placeholders = ids.map(() => '?').join(', ');

  const [items] = await pool.execute(
    `SELECT id, prescription_id, medicine_name, dosage_instructions, frequency, duration, quantity, created_at
       FROM prescription_items
      WHERE prescription_id IN (${placeholders})
      ORDER BY id ASC`,
    ids
  );

  const byPrescription = new Map();
  for (const item of items) {
    if (!byPrescription.has(item.prescription_id)) {
      byPrescription.set(item.prescription_id, []);
    }
    byPrescription.get(item.prescription_id).push(item);
  }

  return prescriptions.map((p) => ({
    ...p,
    items: byPrescription.get(p.id) || [],
  }));
}

async function createPrescription(doctorProfileId, appointmentId, { diagnosis, notes = null, items }) {
  const prescriptionId = await withTransaction(async (conn) => {
    const [appts] = await conn.execute(
      'SELECT id, doctor_id, patient_id, status FROM appointments WHERE id = ? LIMIT 1 FOR UPDATE',
      [appointmentId]
    );
    if (appts.length === 0) {
      throw new ApiError(404, 'Appointment not found');
    }

    const appt = appts[0];
    if (appt.doctor_id !== doctorProfileId) {
      throw new ApiError(403, 'You can only create prescriptions for your own appointments');
    }

    if (!['confirmed', 'completed'].includes(appt.status)) {
      throw new ApiError(
        400,
        `Prescriptions can only be issued for confirmed or completed appointments (current status: "${appt.status}")`
      );
    }

    const [prescResult] = await conn.execute(
      `INSERT INTO prescriptions (appointment_id, doctor_id, patient_id, diagnosis, notes)
       VALUES (?, ?, ?, ?, ?)`,
      [appointmentId, doctorProfileId, appt.patient_id, diagnosis.trim(), notes ? notes.trim() : null]
    );
    const newId = prescResult.insertId;

    for (const item of items) {
      await conn.execute(
        `INSERT INTO prescription_items
           (prescription_id, medicine_name, dosage_instructions, frequency, duration, quantity)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          newId,
          item.medicine_name.trim(),
          item.dosage_instructions.trim(),
          item.frequency.trim(),
          item.duration.trim(),
          item.quantity,
        ]
      );
    }

    return newId;
  });

  return getPrescriptionById({ role: ROLES.DOCTOR, profile_id: doctorProfileId }, prescriptionId);
}

async function listPrescriptions(user) {
  let whereClause = '';
  if (user.role === ROLES.PATIENT) {
    whereClause = 'p.patient_id = ?';
  } else if (user.role === ROLES.DOCTOR) {
    whereClause = 'p.doctor_id = ?';
  } else {
    throw new ApiError(403, 'You do not have permission to list prescriptions');
  }

  const [rows] = await pool.execute(
    `SELECT p.id,
            p.appointment_id,
            p.doctor_id,
            p.patient_id,
            p.diagnosis,
            p.notes,
            p.created_at,
            p.updated_at,
            du.full_name AS doctor_name,
            dp.specialization AS doctor_specialization,
            pu.full_name AS patient_name
       FROM prescriptions AS p
       JOIN doctor_profiles  AS dp ON dp.id = p.doctor_id
       JOIN users            AS du ON du.id = dp.user_id
       JOIN patient_profiles AS pp ON pp.id = p.patient_id
       JOIN users            AS pu ON pu.id = pp.user_id
      WHERE ${whereClause}
      ORDER BY p.created_at DESC, p.id DESC`,
    [user.profile_id]
  );

  return attachItemsToPrescriptions(rows);
}

async function getPrescriptionById(user, prescriptionId) {
  const [rows] = await pool.execute(
    `SELECT p.id,
            p.appointment_id,
            p.doctor_id,
            p.patient_id,
            p.diagnosis,
            p.notes,
            p.created_at,
            p.updated_at,
            du.full_name AS doctor_name,
            dp.specialization AS doctor_specialization,
            pu.full_name AS patient_name
       FROM prescriptions AS p
       JOIN doctor_profiles  AS dp ON dp.id = p.doctor_id
       JOIN users            AS du ON du.id = dp.user_id
       JOIN patient_profiles AS pp ON pp.id = p.patient_id
       JOIN users            AS pu ON pu.id = pp.user_id
      WHERE p.id = ?
      LIMIT 1`,
    [prescriptionId]
  );

  if (rows.length === 0) {
    throw new ApiError(404, 'Prescription not found');
  }

  const prescription = rows[0];

  if (user.role === ROLES.PATIENT && prescription.patient_id !== user.profile_id) {
    throw new ApiError(403, 'You do not have permission to view this prescription');
  }

  if (user.role === ROLES.DOCTOR && prescription.doctor_id !== user.profile_id) {
    throw new ApiError(403, 'You do not have permission to view this prescription');
  }

  if (user.role === ROLES.PHARMACIST) {
    // A pharmacy may only view a prescription attached to an order assigned to it.
    const [orderLinks] = await pool.execute(
      'SELECT id FROM medicine_orders WHERE prescription_id = ? AND pharmacy_id = ? LIMIT 1',
      [prescriptionId, user.profile_id]
    );
    if (orderLinks.length === 0) {
      throw new ApiError(403, 'You can only view prescriptions linked to orders assigned to your pharmacy');
    }
  }

  const [withItems] = await attachItemsToPrescriptions([prescription]);
  return withItems;
}

module.exports = {
  createPrescription,
  listPrescriptions,
  getPrescriptionById,
};
