const { pool, withTransaction } = require('../config/db');
const { ROLES } = require('../config/roles');
const ApiError = require('../utils/ApiError');
const { toMysqlDateTime } = require('../validators/appointmentValidator');
const {
  canTransitionAppointment,
  getAllowedAppointmentTransitions,
} = require('../utils/statusTransitions');

const BASE_APPOINTMENT_SELECT = `
  SELECT a.id,
         a.patient_id,
         a.doctor_id,
         a.appointment_datetime,
         a.status,
         a.reason,
         a.notes,
         a.created_at,
         a.updated_at,
         du.full_name AS doctor_name,
         dp.specialization AS doctor_specialization,
         dp.consultation_fee AS doctor_consultation_fee,
         pu.full_name AS patient_name,
         pu.phone AS patient_phone,
         pp.date_of_birth AS patient_date_of_birth,
         pp.gender AS patient_gender,
         pp.blood_group AS patient_blood_group,
         pp.allergies AS patient_allergies
    FROM appointments AS a
    JOIN doctor_profiles  AS dp ON dp.id = a.doctor_id
    JOIN users            AS du ON du.id = dp.user_id
    JOIN patient_profiles AS pp ON pp.id = a.patient_id
    JOIN users            AS pu ON pu.id = pp.user_id
`;

function formatAppointmentRow(row, viewerRole) {
  const base = {
    id: row.id,
    patient_id: row.patient_id,
    doctor_id: row.doctor_id,
    appointment_datetime: row.appointment_datetime,
    status: row.status,
    reason: row.reason,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
    doctor: {
      doctor_id: row.doctor_id,
      full_name: row.doctor_name,
      specialization: row.doctor_specialization,
      consultation_fee: row.doctor_consultation_fee,
    },
  };

  if (viewerRole === ROLES.DOCTOR) {
    base.patient = {
      patient_id: row.patient_id,
      full_name: row.patient_name,
      phone: row.patient_phone,
      date_of_birth: row.patient_date_of_birth,
      gender: row.patient_gender,
      blood_group: row.patient_blood_group,
      allergies: row.patient_allergies || null,
    };
  }

  return base;
}

async function createAppointment(patientProfileId, { doctor_id, appointment_datetime, reason = null, notes = null }) {
  if (!patientProfileId) {
    throw new ApiError(400, 'Patient profile is missing for this account');
  }

  const mysqlDateTime = toMysqlDateTime(appointment_datetime);
  if (!mysqlDateTime) {
    throw new ApiError(400, 'Invalid appointment_datetime');
  }

  try {
    const appointmentId = await withTransaction(async (conn) => {
      // Confirm the doctor exists and is active
      const [doctors] = await conn.execute(
        `SELECT dp.id
           FROM doctor_profiles AS dp
           JOIN users AS u ON u.id = dp.user_id
          WHERE dp.id = ? AND u.role = 'doctor' AND u.is_active = TRUE
          LIMIT 1`,
        [doctor_id]
      );
      if (doctors.length === 0) {
        throw new ApiError(404, 'Doctor not found');
      }

      // Check for an existing active appointment for the same doctor & time slot
      const [conflicts] = await conn.execute(
        `SELECT id
           FROM appointments
          WHERE doctor_id = ?
            AND appointment_datetime = ?
            AND status IN ('pending', 'confirmed')
          LIMIT 1
          FOR UPDATE`,
        [doctor_id, mysqlDateTime]
      );
      if (conflicts.length > 0) {
        throw new ApiError(409, 'This doctor already has an active appointment at the requested time');
      }

      const [result] = await conn.execute(
        `INSERT INTO appointments (patient_id, doctor_id, appointment_datetime, status, reason, notes)
         VALUES (?, ?, ?, 'pending', ?, ?)`,
        [
          patientProfileId,
          doctor_id,
          mysqlDateTime,
          reason ? reason.trim() : null,
          notes ? notes.trim() : null,
        ]
      );

      return result.insertId;
    });

    const [rows] = await pool.execute(`${BASE_APPOINTMENT_SELECT} WHERE a.id = ? LIMIT 1`, [appointmentId]);
    return formatAppointmentRow(rows[0], ROLES.PATIENT);
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'This doctor already has an active appointment at the requested time');
    }
    throw error;
  }
}

async function listAppointments(user, { status } = {}) {
  const conditions = [];
  const params = [];

  if (user.role === ROLES.PATIENT) {
    conditions.push('a.patient_id = ?');
    params.push(user.profile_id);
  } else if (user.role === ROLES.DOCTOR) {
    conditions.push('a.doctor_id = ?');
    params.push(user.profile_id);
  } else {
    throw new ApiError(403, 'You do not have permission to view appointments');
  }

  if (status) {
    conditions.push('a.status = ?');
    params.push(status);
  }

  const [rows] = await pool.execute(
    `${BASE_APPOINTMENT_SELECT}
      WHERE ${conditions.join(' AND ')}
      ORDER BY a.appointment_datetime DESC, a.id DESC`,
    params
  );

  return rows.map((row) => formatAppointmentRow(row, user.role));
}

async function getAppointmentById(user, appointmentId) {
  const [rows] = await pool.execute(`${BASE_APPOINTMENT_SELECT} WHERE a.id = ? LIMIT 1`, [appointmentId]);
  if (rows.length === 0) {
    throw new ApiError(404, 'Appointment not found');
  }

  const row = rows[0];
  if (user.role === ROLES.PATIENT && row.patient_id !== user.profile_id) {
    throw new ApiError(403, 'You do not have permission to view this appointment');
  }
  if (user.role === ROLES.DOCTOR && row.doctor_id !== user.profile_id) {
    throw new ApiError(403, 'You do not have permission to view this appointment');
  }

  return formatAppointmentRow(row, user.role);
}

async function updateAppointmentStatus(user, appointmentId, { status, notes }) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.execute(
      'SELECT id, patient_id, doctor_id, status FROM appointments WHERE id = ? LIMIT 1 FOR UPDATE',
      [appointmentId]
    );
    if (rows.length === 0) {
      throw new ApiError(404, 'Appointment not found');
    }

    const appt = rows[0];
    if (user.role === ROLES.PATIENT && appt.patient_id !== user.profile_id) {
      throw new ApiError(403, 'You do not have permission to modify this appointment');
    }
    if (user.role === ROLES.DOCTOR && appt.doctor_id !== user.profile_id) {
      throw new ApiError(403, 'You do not have permission to modify this appointment');
    }

    if (!canTransitionAppointment(user.role, appt.status, status)) {
      const allowed = getAllowedAppointmentTransitions(user.role, appt.status);
      const hint = allowed.length > 0 ? `Allowed next status: ${allowed.join(', ')}` : 'No further transitions allowed';
      throw new ApiError(400, `Cannot change appointment status from "${appt.status}" to "${status}". ${hint}`);
    }

    if (notes !== undefined && user.role === ROLES.DOCTOR) {
      await conn.execute('UPDATE appointments SET status = ?, notes = ? WHERE id = ?', [
        status,
        notes === null || notes === '' ? null : notes.trim(),
        appointmentId,
      ]);
    } else {
      await conn.execute('UPDATE appointments SET status = ? WHERE id = ?', [status, appointmentId]);
    }
  });

  return getAppointmentById(user, appointmentId);
}

module.exports = {
  createAppointment,
  listAppointments,
  getAppointmentById,
  updateAppointmentStatus,
};
