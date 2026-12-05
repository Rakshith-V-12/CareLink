const { body } = require('express-validator');
const { ALL_ROLES, GENDERS, BLOOD_GROUPS, ROLES } = require('../config/roles');

const PHONE_REGEX = /^\+?[0-9]{7,15}$/;
const FORBIDDEN_REGISTER_FIELDS = ['id', 'user_id', 'is_active', 'password_hash', 'created_at', 'updated_at'];

const registerValidation = [
  body().custom((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Request body must be a JSON object');
    }
    const forbidden = FORBIDDEN_REGISTER_FIELDS.filter((key) => Object.prototype.hasOwnProperty.call(value, key));
    if (forbidden.length > 0) {
      throw new Error(`Forbidden field(s) in registration payload: ${forbidden.join(', ')}`);
    }
    return true;
  }),

  body('full_name')
    .trim()
    .notEmpty()
    .withMessage('Full name is required')
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters'),

  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .isLength({ max: 255 })
    .withMessage('Email must not exceed 255 characters')
    .toLowerCase(),

  body('password')
    .isString()
    .withMessage('Password is required')
    .isLength({ min: 8, max: 72 })
    .withMessage('Password must be between 8 and 72 characters')
    .matches(/[A-Za-z]/)
    .withMessage('Password must contain at least one letter')
    .matches(/[0-9]/)
    .withMessage('Password must contain at least one number'),

  body('phone')
    .optional({ nullable: true, checkFalsy: true })
    .trim()
    .matches(PHONE_REGEX)
    .withMessage('Phone number must contain 7 to 15 digits (optional leading +)'),

  body('role')
    .trim()
    .notEmpty()
    .withMessage('Role is required')
    .isIn(ALL_ROLES)
    .withMessage(`Role must be one of: ${ALL_ROLES.join(', ')}`),

  body('profile')
    .optional()
    .isObject()
    .withMessage('Profile must be a JSON object'),

  // Doctor-specific validation
  body('profile.specialization')
    .if(body('role').equals(ROLES.DOCTOR))
    .trim()
    .notEmpty()
    .withMessage('Doctor specialization is required')
    .isLength({ max: 100 })
    .withMessage('Specialization must not exceed 100 characters'),

  body('profile.qualification')
    .if(body('role').equals(ROLES.DOCTOR))
    .trim()
    .notEmpty()
    .withMessage('Doctor qualification is required')
    .isLength({ max: 150 })
    .withMessage('Qualification must not exceed 150 characters'),

  body('profile.experience_years')
    .if(body('role').equals(ROLES.DOCTOR))
    .optional({ nullable: true })
    .isInt({ min: 0, max: 70 })
    .withMessage('Experience years must be an integer between 0 and 70')
    .toInt(),

  body('profile.consultation_fee')
    .if(body('role').equals(ROLES.DOCTOR))
    .optional({ nullable: true })
    .isFloat({ min: 0, max: 99999999.99 })
    .withMessage('Consultation fee must be a non-negative number')
    .toFloat(),

  // Patient-specific validation (all optional)
  body('profile.date_of_birth')
    .if(body('role').equals(ROLES.PATIENT))
    .optional({ nullable: true, checkFalsy: true })
    .isISO8601({ strict: true })
    .withMessage('Date of birth must be a valid YYYY-MM-DD date')
    .custom((val) => {
      const dob = new Date(val);
      const now = new Date();
      if (dob > now) throw new Error('Date of birth cannot be in the future');
      if (dob < new Date('1900-01-01')) throw new Error('Date of birth must be on or after 1900-01-01');
      return true;
    }),

  body('profile.gender')
    .if(body('role').equals(ROLES.PATIENT))
    .optional({ nullable: true, checkFalsy: true })
    .isIn(GENDERS)
    .withMessage(`Gender must be one of: ${GENDERS.join(', ')}`),

  body('profile.blood_group')
    .if(body('role').equals(ROLES.PATIENT))
    .optional({ nullable: true, checkFalsy: true })
    .isIn(BLOOD_GROUPS)
    .withMessage(`Blood group must be one of: ${BLOOD_GROUPS.join(', ')}`),

  body('profile.address')
    .if(body('role').equals(ROLES.PATIENT))
    .optional({ nullable: true, checkFalsy: true })
    .trim()
    .isLength({ max: 255 })
    .withMessage('Address must not exceed 255 characters'),

  body('profile.emergency_contact')
    .if(body('role').equals(ROLES.PATIENT))
    .optional({ nullable: true, checkFalsy: true })
    .trim()
    .isLength({ max: 150 })
    .withMessage('Emergency contact must not exceed 150 characters'),

  // Pharmacist-specific validation
  body('profile.pharmacy_name')
    .if(body('role').equals(ROLES.PHARMACIST))
    .trim()
    .notEmpty()
    .withMessage('Pharmacy name is required')
    .isLength({ max: 150 })
    .withMessage('Pharmacy name must not exceed 150 characters'),

  body('profile.license_number')
    .if(body('role').equals(ROLES.PHARMACIST))
    .optional({ nullable: true, checkFalsy: true })
    .trim()
    .isLength({ max: 50 })
    .withMessage('License number must not exceed 50 characters'),

  body('profile.address')
    .if(body('role').equals(ROLES.PHARMACIST))
    .optional({ nullable: true, checkFalsy: true })
    .trim()
    .isLength({ max: 255 })
    .withMessage('Pharmacy address must not exceed 255 characters'),

  body('profile.contact_number')
    .if(body('role').equals(ROLES.PHARMACIST))
    .optional({ nullable: true, checkFalsy: true })
    .trim()
    .matches(PHONE_REGEX)
    .withMessage('Contact number must contain 7 to 15 digits (optional leading +)'),
];

const loginValidation = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address')
    .toLowerCase(),

  body('password')
    .isString()
    .notEmpty()
    .withMessage('Password is required'),
];

module.exports = { registerValidation, loginValidation };
