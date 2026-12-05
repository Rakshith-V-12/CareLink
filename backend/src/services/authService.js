const bcrypt = require('bcrypt');
const { pool, withTransaction } = require('../config/db');
const { ROLES } = require('../config/roles');
const { generateToken } = require('../utils/generateToken');
const ApiError = require('../utils/ApiError');

const BCRYPT_ROUNDS = 12;
// Dummy bcrypt hash used when login email is not found so timing stays similar
const DUMMY_BCRYPT_HASH = '$2b$12$Ohp0Awldth/VEk6Fn9PT/O7w10EB0yInY5bcr6RgCTHYRvVfKp64W';

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

async function registerUser({ full_name, email, password, phone = null, role, profile = {} }) {
  const cleanEmail = normalizeEmail(email);

  // Fast pre-check for duplicate email; the DB UNIQUE constraint is still the final guard.
  const [existing] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [cleanEmail]);
  if (existing.length > 0) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    const created = await withTransaction(async (conn) => {
      const [userResult] = await conn.execute(
        `INSERT INTO users (full_name, email, phone, password_hash, role)
         VALUES (?, ?, ?, ?, ?)`,
        [full_name.trim(), cleanEmail, phone ? phone.trim() : null, passwordHash, role]
      );
      const userId = userResult.insertId;

      let profileId = null;

      if (role === ROLES.DOCTOR) {
        const [profResult] = await conn.execute(
          `INSERT INTO doctor_profiles (user_id, specialization, qualification, experience_years, consultation_fee)
           VALUES (?, ?, ?, ?, ?)`,
          [
            userId,
            profile.specialization.trim(),
            profile.qualification.trim(),
            profile.experience_years ?? 0,
            profile.consultation_fee ?? 0.0,
          ]
        );
        profileId = profResult.insertId;
      } else if (role === ROLES.PATIENT) {
        const [profResult] = await conn.execute(
          `INSERT INTO patient_profiles (user_id, date_of_birth, gender, blood_group, address, emergency_contact)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            userId,
            profile.date_of_birth || null,
            profile.gender || null,
            profile.blood_group || null,
            profile.address ? profile.address.trim() : null,
            profile.emergency_contact ? profile.emergency_contact.trim() : null,
          ]
        );
        profileId = profResult.insertId;
      } else if (role === ROLES.PHARMACIST) {
        const [profResult] = await conn.execute(
          `INSERT INTO pharmacy_profiles (user_id, pharmacy_name, license_number, address, contact_number)
           VALUES (?, ?, ?, ?, ?)`,
          [
            userId,
            profile.pharmacy_name.trim(),
            profile.license_number ? profile.license_number.trim() : null,
            profile.address ? profile.address.trim() : null,
            profile.contact_number ? profile.contact_number.trim() : null,
          ]
        );
        profileId = profResult.insertId;
      } else {
        throw new ApiError(400, 'Invalid role');
      }

      const [rows] = await conn.execute(
        'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ?',
        [userId]
      );

      return {
        ...rows[0],
        is_active: Boolean(rows[0].is_active),
        profile_id: profileId,
      };
    });

    return created;
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      if (String(error.message).includes('uq_pharmacy_profiles_license_number')) {
        throw new ApiError(409, 'A pharmacy with this license number already exists');
      }
      throw new ApiError(409, 'An account with this email already exists');
    }
    throw error;
  }
}

async function loginUser({ email, password }) {
  const cleanEmail = normalizeEmail(email);

  const [rows] = await pool.execute(
    `SELECT u.id, u.full_name, u.email, u.phone, u.password_hash, u.role, u.is_active,
            dp.id AS doctor_profile_id,
            pp.id AS patient_profile_id,
            ph.id AS pharmacy_profile_id
       FROM users AS u
       LEFT JOIN doctor_profiles   AS dp ON dp.user_id = u.id
       LEFT JOIN patient_profiles  AS pp ON pp.user_id = u.id
       LEFT JOIN pharmacy_profiles AS ph ON ph.user_id = u.id
      WHERE u.email = ?
      LIMIT 1`,
    [cleanEmail]
  );

  if (rows.length === 0) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    throw new ApiError(401, 'Invalid email or password');
  }

  const user = rows[0];
  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatches) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (!user.is_active) {
    throw new ApiError(403, 'Account is deactivated');
  }

  let profileId = null;
  if (user.role === ROLES.DOCTOR) profileId = user.doctor_profile_id;
  else if (user.role === ROLES.PATIENT) profileId = user.patient_profile_id;
  else if (user.role === ROLES.PHARMACIST) profileId = user.pharmacy_profile_id;

  const token = generateToken({ id: user.id, role: user.role });

  return {
    token,
    user: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      is_active: Boolean(user.is_active),
      profile_id: profileId,
    },
  };
}

module.exports = { registerUser, loginUser };
