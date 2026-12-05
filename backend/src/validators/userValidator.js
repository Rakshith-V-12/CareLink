const { body, param, query } = require('express-validator');
const { GENDERS, BLOOD_GROUPS, ROLE_PROFILES, ROLES } = require('../config/roles');

const PHONE_REGEX = /^\+?[0-9]{7,15}$/;
const FORBIDDEN_TOP_LEVEL_FIELDS = ['id', 'user_id', 'role', 'is_active', 'password', 'password_hash', 'email', 'created_at', 'updated_at'];

function makeProfileUpdateValidation(expectedRole = null) {
  return [
    body().custom((value, { req }) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('Request body must be a JSON object');
      }

      const role = expectedRole || (req.user && req.user.role);
      const forbidden = FORBIDDEN_TOP_LEVEL_FIELDS.filter((key) =>
        Object.prototype.hasOwnProperty.call(value, key)
      );
      if (forbidden.length > 0) {
        throw new Error(`You cannot modify restricted field(s): ${forbidden.join(', ')}`);
      }

      const allowedRoleFields = role && ROLE_PROFILES[role] ? ROLE_PROFILES[role].fields : [];
      const allowedTopLevel = new Set(['full_name', 'phone', 'profile', ...allowedRoleFields]);

      const unknownTop = Object.keys(value).filter((key) => !allowedTopLevel.has(key));
      if (unknownTop.length > 0) {
        throw new Error(`Unsupported or unauthorized field(s) for role "${role}": ${unknownTop.join(', ')}`);
      }

      if (value.profile !== undefined) {
        if (!value.profile || typeof value.profile !== 'object' || Array.isArray(value.profile)) {
          throw new Error('profile must be a JSON object');
        }
        const allowedProfileSet = new Set(allowedRoleFields);
        const unknownProfile = Object.keys(value.profile).filter((key) => !allowedProfileSet.has(key));
        if (unknownProfile.length > 0) {
          throw new Error(`Unsupported profile field(s) for role "${role}": ${unknownProfile.join(', ')}`);
        }
      }

      const hasAnyField =
        value.full_name !== undefined ||
        value.phone !== undefined ||
        allowedRoleFields.some((f) => value[f] !== undefined) ||
        (value.profile && Object.keys(value.profile).length > 0);

      if (!hasAnyField) {
        throw new Error('Provide at least one updatable field');
      }

      return true;
    }),

    body('full_name')
      .optional()
      .trim()
      .isLength({ min: 2, max: 100 })
      .withMessage('Full name must be between 2 and 100 characters'),

    body('phone')
      .optional({ nullable: true })
      .custom((val) => {
        if (val === null || val === '') return true;
        if (typeof val !== 'string' || !PHONE_REGEX.test(val.trim())) {
          throw new Error('Phone number must contain 7 to 15 digits (optional leading +)');
        }
        return true;
      }),

    // Doctor fields (accepted either at top level or nested under `profile`)
    ...[
      'specialization',
      'profile.specialization',
    ].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.DOCTOR)
        .optional()
        .trim()
        .notEmpty()
        .withMessage('Specialization cannot be empty')
        .isLength({ max: 100 })
        .withMessage('Specialization must not exceed 100 characters')
    ),
    ...[
      'qualification',
      'profile.qualification',
    ].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.DOCTOR)
        .optional()
        .trim()
        .notEmpty()
        .withMessage('Qualification cannot be empty')
        .isLength({ max: 150 })
        .withMessage('Qualification must not exceed 150 characters')
    ),
    ...[
      'experience_years',
      'profile.experience_years',
    ].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.DOCTOR)
        .optional()
        .isInt({ min: 0, max: 70 })
        .withMessage('Experience years must be an integer between 0 and 70')
        .toInt()
    ),
    ...[
      'consultation_fee',
      'profile.consultation_fee',
    ].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.DOCTOR)
        .optional()
        .isFloat({ min: 0, max: 99999999.99 })
        .withMessage('Consultation fee must be a non-negative number')
        .toFloat()
    ),

    // Patient fields
    ...['date_of_birth', 'profile.date_of_birth'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PATIENT)
        .optional({ nullable: true, checkFalsy: true })
        .isISO8601({ strict: true })
        .withMessage('Date of birth must be a valid YYYY-MM-DD date')
        .custom((val) => {
          const dob = new Date(val);
          if (dob > new Date()) throw new Error('Date of birth cannot be in the future');
          if (dob < new Date('1900-01-01')) throw new Error('Date of birth must be on or after 1900-01-01');
          return true;
        })
    ),
    ...['gender', 'profile.gender'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PATIENT)
        .optional({ nullable: true, checkFalsy: true })
        .isIn(GENDERS)
        .withMessage(`Gender must be one of: ${GENDERS.join(', ')}`)
    ),
    ...['blood_group', 'profile.blood_group'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PATIENT)
        .optional({ nullable: true, checkFalsy: true })
        .isIn(BLOOD_GROUPS)
        .withMessage(`Blood group must be one of: ${BLOOD_GROUPS.join(', ')}`)
    ),
    ...['address', 'profile.address'].map((path) =>
      body(path)
        .optional({ nullable: true })
        .custom((val) => {
          if (val === null || val === '') return true;
          if (typeof val !== 'string' || val.trim().length > 255) {
            throw new Error('Address must not exceed 255 characters');
          }
          return true;
        })
    ),
    ...['emergency_contact', 'profile.emergency_contact'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PATIENT)
        .optional({ nullable: true })
        .custom((val) => {
          if (val === null || val === '') return true;
          if (typeof val !== 'string' || val.trim().length > 150) {
            throw new Error('Emergency contact must not exceed 150 characters');
          }
          return true;
        })
    ),
    ...['allergies', 'profile.allergies'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PATIENT)
        .optional({ nullable: true })
        .custom((val) => {
          if (val === null || val === '') return true;
          if (typeof val !== 'string' || val.trim().length > 255) {
            throw new Error('Allergies must not exceed 255 characters');
          }
          return true;
        })
    ),

    // Pharmacy fields
    ...['pharmacy_name', 'profile.pharmacy_name'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PHARMACIST)
        .optional()
        .trim()
        .notEmpty()
        .withMessage('Pharmacy name cannot be empty')
        .isLength({ max: 150 })
        .withMessage('Pharmacy name must not exceed 150 characters')
    ),
    ...['license_number', 'profile.license_number'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PHARMACIST)
        .optional({ nullable: true })
        .custom((val) => {
          if (val === null || val === '') return true;
          if (typeof val !== 'string' || val.trim().length > 50) {
            throw new Error('License number must not exceed 50 characters');
          }
          return true;
        })
    ),
    ...['contact_number', 'profile.contact_number'].map((path) =>
      body(path)
        .if((_v, { req }) => (expectedRole || req.user?.role) === ROLES.PHARMACIST)
        .optional({ nullable: true })
        .custom((val) => {
          if (val === null || val === '') return true;
          if (typeof val !== 'string' || !PHONE_REGEX.test(val.trim())) {
            throw new Error('Contact number must contain 7 to 15 digits (optional leading +)');
          }
          return true;
        })
    ),
  ];
}

const doctorListValidation = [
  query('specialization').optional().trim().isLength({ max: 100 }),
  query('search').optional().trim().isLength({ max: 100 }),
];

const doctorIdParamValidation = [
  param('doctorId')
    .isInt({ min: 1 })
    .withMessage('doctorId must be a positive integer')
    .toInt(),
];

module.exports = {
  makeProfileUpdateValidation,
  doctorListValidation,
  doctorIdParamValidation,
};
