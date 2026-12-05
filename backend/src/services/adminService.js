const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

async function getAdminOverview() {
  const [[userCounts]] = await pool.query(
    `SELECT
       COUNT(*) AS total_users,
       SUM(role = 'patient') AS patients,
       SUM(role = 'doctor') AS doctors,
       SUM(role = 'pharmacist') AS pharmacies,
       SUM(is_active = TRUE) AS active_users,
       SUM(is_active = FALSE) AS inactive_users
     FROM users`
  );
  const [[apptCounts]] = await pool.query('SELECT COUNT(*) AS total_appointments FROM appointments');
  const [[orderCounts]] = await pool.query('SELECT COUNT(*) AS total_orders FROM medicine_orders');

  return {
    total_users: Number(userCounts.total_users || 0),
    patients: Number(userCounts.patients || 0),
    doctors: Number(userCounts.doctors || 0),
    pharmacies: Number(userCounts.pharmacies || 0),
    active_users: Number(userCounts.active_users || 0),
    inactive_users: Number(userCounts.inactive_users || 0),
    total_appointments: Number(apptCounts.total_appointments || 0),
    total_orders: Number(orderCounts.total_orders || 0),
  };
}

async function listUsersForAdmin({ role, search } = {}) {
  const conditions = ['1 = 1'];
  const params = [];

  if (role && ['patient', 'doctor', 'pharmacist'].includes(role)) {
    conditions.push('u.role = ?');
    params.push(role);
  }
  if (search) {
    conditions.push('(u.full_name LIKE ? OR u.email LIKE ? OR dp.specialization LIKE ? OR ph.pharmacy_name LIKE ?)');
    const p = `%${search}%`;
    params.push(p, p, p, p);
  }

  // Strictly non-medical metadata only — never joins prescriptions or clinical notes
  const [rows] = await pool.execute(
    `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.created_at,
            dp.specialization, dp.qualification,
            ph.pharmacy_name, ph.license_number
       FROM users AS u
       LEFT JOIN doctor_profiles   AS dp ON dp.user_id = u.id
       LEFT JOIN pharmacy_profiles AS ph ON ph.user_id = u.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY u.created_at DESC, u.id DESC`,
    params
  );

  return rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) }));
}

async function updateUserActiveStatus(userId, isActive) {
  const [result] = await pool.execute('UPDATE users SET is_active = ? WHERE id = ?', [Boolean(isActive), userId]);
  if (result.affectedRows === 0) {
    throw new ApiError(404, 'User not found');
  }
  const [rows] = await pool.execute(
    'SELECT id, full_name, email, phone, role, is_active, created_at FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  return { ...rows[0], is_active: Boolean(rows[0].is_active) };
}

module.exports = { getAdminOverview, listUsersForAdmin, updateUserActiveStatus };
