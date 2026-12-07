/**
 * Public Emergency Medical Card Route
 * -----------------------------------
 * GET /api/emergency/:patientId
 *
 * Intentionally public (no JWT required) so any paramedic, doctor, or
 * bystander scanning a patient's CareLink Emergency QR code with any
 * phone camera / QR scanner immediately sees critical life-saving details.
 *
 * Returns ONLY emergency-safe fields (never email, password, or private notes).
 */
const express = require('express');
const { param } = require('express-validator');
const { pool } = require('../config/db');
const validateRequest = require('../middleware/validateRequest');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

const router = express.Router();

router.get(
  '/:patientId',
  [param('patientId').isInt({ min: 1 }).toInt()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const patientId = req.params.patientId;

    const [rows] = await pool.execute(
      `SELECT pp.id AS patient_id,
              u.full_name,
              u.phone,
              pp.date_of_birth,
              pp.gender,
              pp.blood_group,
              pp.allergies,
              pp.emergency_contact,
              pp.address,
              pp.updated_at
         FROM patient_profiles AS pp
         INNER JOIN users AS u ON u.id = pp.user_id
        WHERE pp.id = ? AND u.is_active = 1
        LIMIT 1`,
      [patientId]
    );

    if (rows.length === 0) {
      throw new ApiError(404, 'Emergency medical card not found');
    }

    let familyContacts = [];
    try {
      const [famRows] = await pool.execute(
        `SELECT member_name, relationship, blood_group
           FROM family_members
          WHERE patient_id = ?
          ORDER BY id ASC
          LIMIT 5`,
        [patientId]
      );
      familyContacts = famRows;
    } catch {
      familyContacts = [];
    }

    const row = rows[0];
    return res.status(200).json({
      success: true,
      message: 'Emergency medical card retrieved',
      data: {
        patient_id: row.patient_id,
        full_name: row.full_name,
        phone: row.phone || null,
        date_of_birth: row.date_of_birth || null,
        gender: row.gender || null,
        blood_group: row.blood_group || 'Not set',
        allergies: row.allergies || 'None reported',
        emergency_contact: row.emergency_contact || null,
        address: row.address || null,
        family_contacts: familyContacts,
        updated_at: row.updated_at,
      },
    });
  })
);

module.exports = router;
