const { body, param, query } = require('express-validator');
const { APPOINTMENT_STATUSES } = require('../utils/statusTransitions');

function toMysqlDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

const createAppointmentValidation = [
  body('doctor_id')
    .isInt({ min: 1 })
    .withMessage('doctor_id must be a positive integer')
    .toInt(),

  body('appointment_datetime')
    .notEmpty()
    .withMessage('appointment_datetime is required')
    .isISO8601()
    .withMessage('appointment_datetime must be a valid ISO-8601 date-time string')
    .custom((value) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        throw new Error('appointment_datetime is invalid');
      }
      if (date.getTime() <= Date.now()) {
        throw new Error('appointment_datetime must be in the future');
      }
      return true;
    }),

  body('reason')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 })
    .withMessage('reason must not exceed 500 characters'),

  body('notes')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 1000 })
    .withMessage('notes must not exceed 1000 characters'),
];

const listAppointmentsValidation = [
  query('status')
    .optional()
    .isIn(APPOINTMENT_STATUSES)
    .withMessage(`status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`),
];

const appointmentIdParamValidation = [
  param('appointmentId')
    .isInt({ min: 1 })
    .withMessage('appointmentId must be a positive integer')
    .toInt(),
];

const updateAppointmentStatusValidation = [
  ...appointmentIdParamValidation,
  body('status')
    .trim()
    .notEmpty()
    .withMessage('status is required')
    .isIn(APPOINTMENT_STATUSES)
    .withMessage(`status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`),
  body('notes')
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 1000 })
    .withMessage('notes must not exceed 1000 characters'),
];

module.exports = {
  toMysqlDateTime,
  createAppointmentValidation,
  listAppointmentsValidation,
  appointmentIdParamValidation,
  updateAppointmentStatusValidation,
};
