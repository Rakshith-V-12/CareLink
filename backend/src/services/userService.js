const { pool, withTransaction } = require('../config/db');
const { ROLE_PROFILES } = require('../config/roles');
const ApiError = require('../utils/ApiError');

async function getUserProfile(userId, role) {
  const roleMeta = ROLE_PROFILES[role];
  if (!roleMeta) {
    throw new ApiError(400, 'Invalid user role');
  }

  const [userRows] = await pool.execute(
    'SELECT id, full_name, email, phone, role, is_active, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  if (userRows.length === 0) {
    throw new ApiError(404, 'User not found');
  }

  const profileCols = ['id', ...roleMeta.fields, 'created_at', 'updated_at'].join(', ');
  const [profileRows] = await pool.execute(
    `SELECT ${profileCols} FROM ${roleMeta.table} WHERE user_id = ? LIMIT 1`,
    [userId]
  );

  return {
    ...userRows[0],
    is_active: Boolean(userRows[0].is_active),
    profile: profileRows[0] || null,
  };
}

async function updateUserProfile(userId, role, payload) {
  const roleMeta = ROLE_PROFILES[role];
  if (!roleMeta) {
    throw new ApiError(400, 'Invalid user role');
  }

  const userUpdates = [];
  const userValues = [];

  if (payload.full_name !== undefined) {
    userUpdates.push('full_name = ?');
    userValues.push(payload.full_name.trim());
  }
  if (payload.phone !== undefined) {
    userUpdates.push('phone = ?');
    userValues.push(payload.phone === null || payload.phone === '' ? null : String(payload.phone).trim());
  }

  // Merge flat role fields and nested `payload.profile` fields
  const mergedProfileInput = { ...(payload.profile || {}) };
  for (const field of roleMeta.fields) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      mergedProfileInput[field] = payload[field];
    }
  }

  const profileUpdates = [];
  const profileValues = [];

  for (const field of roleMeta.fields) {
    if (!Object.prototype.hasOwnProperty.call(mergedProfileInput, field)) continue;
    let val = mergedProfileInput[field];
    if (typeof val === 'string') {
      val = val.trim();
      if (val === '') val = null;
    }
    profileUpdates.push(`${field} = ?`);
    profileValues.push(val);
  }

  try {
    await withTransaction(async (conn) => {
      if (userUpdates.length > 0) {
        userValues.push(userId);
        await conn.execute(`UPDATE users SET ${userUpdates.join(', ')} WHERE id = ?`, userValues);
      }

      if (profileUpdates.length > 0) {
        profileValues.push(userId);
        const [result] = await conn.execute(
          `UPDATE ${roleMeta.table} SET ${profileUpdates.join(', ')} WHERE user_id = ?`,
          profileValues
        );
        if (result.affectedRows === 0) {
          throw new ApiError(404, 'Role profile not found');
        }
      }
    });
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'A pharmacy with this license number already exists');
    }
    throw error;
  }

  return getUserProfile(userId, role);
}

async function listDoctors({ specialization, search } = {}) {
  const conditions = ["u.role = 'doctor'", 'u.is_active = TRUE'];
  const params = [];

  if (specialization) {
    conditions.push('dp.specialization LIKE ?');
    params.push(`%${specialization}%`);
  }

  if (search) {
    conditions.push('(u.full_name LIKE ? OR dp.specialization LIKE ? OR dp.qualification LIKE ?)');
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern);
  }

  const [rows] = await pool.execute(
    `SELECT dp.id AS doctor_id,
            u.id AS user_id,
            u.full_name,
            u.phone,
            dp.specialization,
            dp.qualification,
            dp.experience_years,
            dp.consultation_fee
       FROM doctor_profiles AS dp
       JOIN users AS u ON u.id = dp.user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY u.full_name ASC`,
    params
  );

  return rows;
}

async function getDoctorById(doctorId) {
  const [rows] = await pool.execute(
    `SELECT dp.id AS doctor_id,
            u.id AS user_id,
            u.full_name,
            u.phone,
            dp.specialization,
            dp.qualification,
            dp.experience_years,
            dp.consultation_fee,
            dp.created_at
       FROM doctor_profiles AS dp
       JOIN users AS u ON u.id = dp.user_id
      WHERE dp.id = ? AND u.role = 'doctor' AND u.is_active = TRUE
      LIMIT 1`,
    [doctorId]
  );

  if (rows.length === 0) {
    throw new ApiError(404, 'Doctor not found');
  }

  return rows[0];
}

module.exports = {
  getUserProfile,
  updateUserProfile,
  listDoctors,
  getDoctorById,
};
