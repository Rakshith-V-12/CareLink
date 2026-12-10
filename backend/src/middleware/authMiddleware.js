/**
 * Authentication middleware
 * -------------------------
 * 1. Reads Authorization: Bearer <token>
 * 2. Verifies the JWT signature and expiry
 * 3. Loads the user and their role-specific profile ID from MySQL
 *    (MySQL is the authoritative source for role & is_active)
 * 4. Attaches req.user for downstream middleware and controllers
 */
const { pool } = require('../config/db');
const { verifyToken, computeTokenVersion } = require('../utils/generateToken');
const ApiError = require('../utils/ApiError');

async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError(401, 'Authentication token is required');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new ApiError(401, 'Authentication token is required');
    }

    const decoded = verifyToken(token);
    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new ApiError(401, 'Invalid authentication token');
    }

    // Isolated admin accounts table (only seeded admins can authenticate as 'admin')
    if (decoded.role === 'admin') {
      const [adminRows] = await pool.execute(
        'SELECT id, full_name, email, password_hash, is_active FROM admin_accounts WHERE id = ? LIMIT 1',
        [userId]
      );
      if (adminRows.length === 0) {
        throw new ApiError(401, 'Admin account not found');
      }
      const admin = adminRows[0];
      if (!admin.is_active) {
        throw new ApiError(401, 'Account is deactivated');
      }
      if (decoded.phv && computeTokenVersion(admin.password_hash) !== decoded.phv) {
        throw new ApiError(401, 'Session revoked after password change. Please sign in again.');
      }
      req.user = {
        id: admin.id,
        full_name: admin.full_name,
        email: admin.email,
        phone: null,
        role: 'admin',
        is_active: true,
        profile_id: null,
      };
      return next();
    }

    const [rows] = await pool.execute(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.password_hash, u.is_active,
              dp.id AS doctor_profile_id,
              pp.id AS patient_profile_id,
              ph.id AS pharmacy_profile_id
         FROM users AS u
         LEFT JOIN doctor_profiles   AS dp ON dp.user_id = u.id
         LEFT JOIN patient_profiles  AS pp ON pp.user_id = u.id
         LEFT JOIN pharmacy_profiles AS ph ON ph.user_id = u.id
        WHERE u.id = ?
        LIMIT 1`,
      [userId]
    );

    if (rows.length === 0) {
      throw new ApiError(401, 'User account not found');
    }

    const user = rows[0];
    if (!user.is_active) {
      throw new ApiError(401, 'Account is deactivated');
    }
    if (decoded.phv && computeTokenVersion(user.password_hash) !== decoded.phv) {
      throw new ApiError(401, 'Session revoked after password change. Please sign in again.');
    }

    let profileId = null;
    if (user.role === 'doctor') profileId = user.doctor_profile_id;
    else if (user.role === 'patient') profileId = user.patient_profile_id;
    else if (user.role === 'pharmacist') profileId = user.pharmacy_profile_id;

    req.user = {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      is_active: Boolean(user.is_active),
      profile_id: profileId,
    };

    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = authenticate;
