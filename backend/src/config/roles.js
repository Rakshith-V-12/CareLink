/**
 * Roles and role-specific profiles
 * --------------------------------
 * The single source of truth for which roles exist and which profile table
 * and fields belong to each role. Validators, services and middleware all
 * read from here, so adding/changing a field happens in one place.
 *
 * SECURITY NOTE: table and column names below are fixed constants written
 * by us, never taken from user input. That is why services may safely place
 * them into SQL text, while all VALUES still go through `?` placeholders.
 */

const ROLES = Object.freeze({
  DOCTOR: 'doctor',
  PATIENT: 'patient',
  PHARMACIST: 'pharmacist',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

const ROLE_PROFILES = Object.freeze({
  [ROLES.DOCTOR]: Object.freeze({
    table: 'doctor_profiles',
    fields: Object.freeze(['specialization', 'qualification', 'experience_years', 'consultation_fee']),
  }),
  [ROLES.PATIENT]: Object.freeze({
    table: 'patient_profiles',
    fields: Object.freeze(['date_of_birth', 'gender', 'blood_group', 'address', 'emergency_contact', 'allergies']),
  }),
  [ROLES.PHARMACIST]: Object.freeze({
    table: 'pharmacy_profiles',
    fields: Object.freeze(['pharmacy_name', 'license_number', 'address', 'contact_number']),
  }),
});

// Allowed values that must match the ENUMs in database/schema.sql.
const GENDERS = Object.freeze(['male', 'female', 'other', 'prefer_not_to_say']);
const BLOOD_GROUPS = Object.freeze(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);

module.exports = { ROLES, ALL_ROLES, ROLE_PROFILES, GENDERS, BLOOD_GROUPS };
