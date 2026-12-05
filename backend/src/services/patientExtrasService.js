const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');

async function listAlarms(patientProfileId) {
  const [rows] = await pool.execute(
    `SELECT id, medicine_name, dosage_note, alarm_time, period, is_taken, created_at
       FROM medication_schedules
      WHERE patient_id = ?
      ORDER BY id ASC`,
    [patientProfileId]
  );
  return rows.map((r) => ({ ...r, is_taken: Boolean(r.is_taken) }));
}

async function createAlarm(patientProfileId, { medicine_name, dosage_note, alarm_time, period }) {
  const [result] = await pool.execute(
    `INSERT INTO medication_schedules (patient_id, medicine_name, dosage_note, alarm_time, period)
     VALUES (?, ?, ?, ?, ?)`,
    [
      patientProfileId,
      medicine_name.trim(),
      dosage_note ? dosage_note.trim() : '1 tablet · After meal',
      alarm_time ? alarm_time.trim() : '9:00',
      period === 'PM' ? 'PM' : 'AM',
    ]
  );
  const [rows] = await pool.execute(
    'SELECT id, medicine_name, dosage_note, alarm_time, period, is_taken, created_at FROM medication_schedules WHERE id = ?',
    [result.insertId]
  );
  return { ...rows[0], is_taken: Boolean(rows[0].is_taken) };
}

async function toggleAlarm(patientProfileId, alarmId, isTaken) {
  const [existing] = await pool.execute(
    'SELECT id, patient_id FROM medication_schedules WHERE id = ? LIMIT 1',
    [alarmId]
  );
  if (existing.length === 0) throw new ApiError(404, 'Alarm not found');
  if (existing[0].patient_id !== patientProfileId) throw new ApiError(403, 'Not allowed');

  await pool.execute('UPDATE medication_schedules SET is_taken = ? WHERE id = ?', [Boolean(isTaken), alarmId]);
  const [rows] = await pool.execute(
    'SELECT id, medicine_name, dosage_note, alarm_time, period, is_taken, created_at FROM medication_schedules WHERE id = ?',
    [alarmId]
  );
  return { ...rows[0], is_taken: Boolean(rows[0].is_taken) };
}

async function deleteAlarm(patientProfileId, alarmId) {
  const [existing] = await pool.execute(
    'SELECT id, patient_id FROM medication_schedules WHERE id = ? LIMIT 1',
    [alarmId]
  );
  if (existing.length === 0) throw new ApiError(404, 'Alarm not found');
  if (existing[0].patient_id !== patientProfileId) throw new ApiError(403, 'Not allowed');
  await pool.execute('DELETE FROM medication_schedules WHERE id = ?', [alarmId]);
}

async function listFamily(patientProfileId) {
  const [rows] = await pool.execute(
    `SELECT id, member_name, relationship, blood_group, created_at
       FROM family_members
      WHERE patient_id = ?
      ORDER BY id ASC`,
    [patientProfileId]
  );
  return rows;
}

async function addFamilyMember(patientProfileId, { member_name, relationship, blood_group }) {
  const [result] = await pool.execute(
    `INSERT INTO family_members (patient_id, member_name, relationship, blood_group)
     VALUES (?, ?, ?, ?)`,
    [
      patientProfileId,
      member_name.trim(),
      relationship ? relationship.trim() : 'Family',
      blood_group || null,
    ]
  );
  const [rows] = await pool.execute(
    'SELECT id, member_name, relationship, blood_group, created_at FROM family_members WHERE id = ?',
    [result.insertId]
  );
  return rows[0];
}

async function deleteFamilyMember(patientProfileId, memberId) {
  const [existing] = await pool.execute(
    'SELECT id, patient_id FROM family_members WHERE id = ? LIMIT 1',
    [memberId]
  );
  if (existing.length === 0) throw new ApiError(404, 'Family member not found');
  if (existing[0].patient_id !== patientProfileId) throw new ApiError(403, 'Not allowed');
  await pool.execute('DELETE FROM family_members WHERE id = ?', [memberId]);
}

module.exports = {
  listAlarms,
  createAlarm,
  toggleAlarm,
  deleteAlarm,
  listFamily,
  addFamilyMember,
  deleteFamilyMember,
};
