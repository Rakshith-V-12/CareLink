/**
 * Pure state-machine transition rules for appointments and medicine orders.
 * Kept in a standalone utility so both services and unit tests share one
 * source of truth.
 */
const { ROLES } = require('../config/roles');

const APPOINTMENT_STATUSES = Object.freeze(['pending', 'confirmed', 'completed', 'cancelled']);

const APPOINTMENT_TRANSITIONS = Object.freeze({
  [ROLES.PATIENT]: Object.freeze({
    pending: Object.freeze(['cancelled']),
    confirmed: Object.freeze(['cancelled']),
    completed: Object.freeze([]),
    cancelled: Object.freeze([]),
  }),
  [ROLES.DOCTOR]: Object.freeze({
    pending: Object.freeze(['confirmed', 'cancelled']),
    confirmed: Object.freeze(['completed', 'cancelled']),
    completed: Object.freeze([]),
    cancelled: Object.freeze([]),
  }),
});

const ORDER_STATUSES = Object.freeze([
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'completed',
  'cancelled',
]);

const PHARMACY_ORDER_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['confirmed', 'cancelled']),
  confirmed: Object.freeze(['preparing', 'cancelled']),
  preparing: Object.freeze(['ready', 'cancelled']),
  ready: Object.freeze(['completed']),
  completed: Object.freeze([]),
  cancelled: Object.freeze([]),
});

function getAllowedAppointmentTransitions(role, currentStatus) {
  const byRole = APPOINTMENT_TRANSITIONS[role];
  if (!byRole) return [];
  return byRole[currentStatus] || [];
}

function canTransitionAppointment(role, currentStatus, nextStatus) {
  return getAllowedAppointmentTransitions(role, currentStatus).includes(nextStatus);
}

function getAllowedOrderTransitions(currentStatus) {
  return PHARMACY_ORDER_TRANSITIONS[currentStatus] || [];
}

function canTransitionOrder(currentStatus, nextStatus) {
  return getAllowedOrderTransitions(currentStatus).includes(nextStatus);
}

module.exports = {
  APPOINTMENT_STATUSES,
  ORDER_STATUSES,
  getAllowedAppointmentTransitions,
  canTransitionAppointment,
  getAllowedOrderTransitions,
  canTransitionOrder,
};
