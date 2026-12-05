/**
 * End-to-end Phase 1 + Phase 2 API integration tests
 * --------------------------------------------------
 * Runs against an ephemeral Express server connected to MySQL.
 *
 * NON-DESTRUCTIVE: creates uniquely tagged test users (`p2test.<ts>.*`)
 * and removes ONLY the rows created during this test run in `after()`.
 * Existing seed data and user data are never modified or wiped.
 *
 * Prerequisites:
 *  - backend/.env configured with valid MySQL credentials
 *  - database/schema.sql and database/migrations/002_phase2_workflows.sql applied
 *
 * Run with:  npm run test:api
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { pool, closePool } = require('../src/config/db');

let server;
let baseUrl;
const runId = `${Date.now()}${Math.floor(Math.random() * 1000)}`;

// IDs tracked purely for safe cleanup of this test run's records
const createdUserIds = [];
const createdOrderIds = [];
const createdPrescriptionIds = [];
const createdAppointmentIds = [];
const createdInventoryIds = [];
const createdMedicineNames = [];

async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function registerAndLogin(label, role, profile) {
  const email = `p2test.${runId}.${label}@example.com`;
  const password = 'TestPass123!';

  const reg = await api('POST', '/api/auth/register', {
    body: {
      full_name: `Test ${label}`,
      email,
      password,
      phone: '+919999000001',
      role,
      profile,
    },
  });
  assert.equal(reg.status, 201, `register ${label} failed: ${JSON.stringify(reg.json)}`);
  createdUserIds.push(reg.json.data.id);

  const login = await api('POST', '/api/auth/login', {
    body: { email, password },
  });
  assert.equal(login.status, 200, `login ${label} failed`);

  return {
    userId: reg.json.data.id,
    profileId: reg.json.data.profile_id,
    email,
    token: login.json.data.token,
  };
}

const actors = {};

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });

  actors.patientA = await registerAndLogin('patientA', 'patient', { blood_group: 'O+' });
  actors.patientB = await registerAndLogin('patientB', 'patient', { blood_group: 'A+' });
  actors.doctorA = await registerAndLogin('doctorA', 'doctor', {
    specialization: 'Cardiology',
    qualification: 'MBBS, MD',
    experience_years: 6,
    consultation_fee: 450,
  });
  actors.doctorB = await registerAndLogin('doctorB', 'doctor', {
    specialization: 'Dermatology',
    qualification: 'MBBS',
    experience_years: 3,
    consultation_fee: 300,
  });
  actors.pharmacyA = await registerAndLogin('pharmacyA', 'pharmacist', {
    pharmacy_name: `Alpha Test Pharmacy ${runId}`,
    license_number: `LIC-A-${runId}`,
  });
  actors.pharmacyB = await registerAndLogin('pharmacyB', 'pharmacist', {
    pharmacy_name: `Beta Test Pharmacy ${runId}`,
    license_number: `LIC-B-${runId}`,
  });
});

after(async () => {
  // Clean up only records created by this test run (in reverse FK order)
  try {
    if (createdOrderIds.length > 0) {
      const ph = createdOrderIds.map(() => '?').join(',');
      await pool.execute(`DELETE FROM medicine_orders WHERE id IN (${ph})`, createdOrderIds);
    }
    if (createdPrescriptionIds.length > 0) {
      const ph = createdPrescriptionIds.map(() => '?').join(',');
      await pool.execute(`DELETE FROM prescriptions WHERE id IN (${ph})`, createdPrescriptionIds);
    }
    if (createdAppointmentIds.length > 0) {
      const ph = createdAppointmentIds.map(() => '?').join(',');
      await pool.execute(`DELETE FROM appointments WHERE id IN (${ph})`, createdAppointmentIds);
    }
    if (createdInventoryIds.length > 0) {
      const ph = createdInventoryIds.map(() => '?').join(',');
      await pool.execute(`DELETE FROM pharmacy_inventory WHERE id IN (${ph})`, createdInventoryIds);
    }
    if (createdMedicineNames.length > 0) {
      const ph = createdMedicineNames.map(() => '?').join(',');
      await pool.execute(`DELETE FROM medicines WHERE name IN (${ph})`, createdMedicineNames);
    }
    if (createdUserIds.length > 0) {
      const ph = createdUserIds.map(() => '?').join(',');
      await pool.execute(`DELETE FROM users WHERE id IN (${ph})`, createdUserIds);
    }
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await closePool();
  }
});

test('auth/me and role-specific profiles enforce ownership and block restricted fields', async () => {
  const me = await api('GET', '/api/auth/me', { token: actors.patientA.token });
  assert.equal(me.status, 200);
  assert.equal(me.json.data.role, 'patient');
  assert.equal(me.json.data.password_hash, undefined);

  // Role mismatch on profile endpoint
  const wrongRole = await api('GET', '/api/doctor/profile', { token: actors.patientA.token });
  assert.equal(wrongRole.status, 403);

  // Valid update
  const upd = await api('PUT', '/api/patient/profile', {
    token: actors.patientA.token,
    body: { address: '42 Demo Road', emergency_contact: 'Demo Kin +919999000099' },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.json.data.profile.address, '42 Demo Road');

  // Restricted field update rejected
  const badUpd = await api('PUT', '/api/patient/profile', {
    token: actors.patientA.token,
    body: { role: 'doctor', is_active: false },
  });
  assert.equal(badUpd.status, 400);
});

test('doctor discovery returns active doctors and handles SQL injection-like search safely', async () => {
  const list = await api('GET', '/api/doctors?specialization=Cardiology', {
    token: actors.patientA.token,
  });
  assert.equal(list.status, 200);
  assert.ok(list.json.data.some((d) => d.doctor_id === actors.doctorA.profileId));

  // SQL injection-style input must be treated as plain text
  const sqli = await api(
    'GET',
    `/api/doctors?search=${encodeURIComponent("' OR '1'='1'; DROP TABLE users; --")}`,
    { token: actors.patientA.token }
  );
  assert.equal(sqli.status, 200);
  assert.deepEqual(sqli.json.data, []);

  const detail = await api('GET', `/api/doctors/${actors.doctorA.profileId}`, {
    token: actors.patientA.token,
  });
  assert.equal(detail.status, 200);
  assert.equal(detail.json.data.specialization, 'Cardiology');
});

test('appointments: booking, conflict detection, ownership isolation, status transitions, and prescriptions', async () => {
  const futureDate = new Date(Date.now() + 48 * 60 * 60 * 1000);
  futureDate.setUTCSeconds(0, 0);
  const slotIso = futureDate.toISOString();

  // Patient A books appointment with Doctor A (with SQLi-like reason treated as plain string)
  const book = await api('POST', '/api/appointments', {
    token: actors.patientA.token,
    body: {
      doctor_id: actors.doctorA.profileId,
      appointment_datetime: slotIso,
      reason: "Routine checkup'; DROP TABLE appointments; --",
    },
  });
  assert.equal(book.status, 201);
  const apptId = book.json.data.id;
  createdAppointmentIds.push(apptId);
  assert.equal(book.json.data.status, 'pending');

  // Duplicate / conflicting booking for same doctor & slot returns 409
  const conflict = await api('POST', '/api/appointments', {
    token: actors.patientB.token,
    body: { doctor_id: actors.doctorA.profileId, appointment_datetime: slotIso },
  });
  assert.equal(conflict.status, 409);

  // Ownership isolation: Patient B & Doctor B cannot read or modify Patient A's appointment
  assert.equal((await api('GET', `/api/appointments/${apptId}`, { token: actors.patientB.token })).status, 403);
  assert.equal((await api('GET', `/api/appointments/${apptId}`, { token: actors.doctorB.token })).status, 403);
  assert.equal(
    (await api('PATCH', `/api/appointments/${apptId}/status`, {
      token: actors.patientB.token,
      body: { status: 'cancelled' },
    })).status,
    403
  );

  // Invalid status transition: Patient A cannot confirm, Doctor A cannot jump pending -> completed
  assert.equal(
    (await api('PATCH', `/api/appointments/${apptId}/status`, {
      token: actors.patientA.token,
      body: { status: 'confirmed' },
    })).status,
    400
  );
  assert.equal(
    (await api('PATCH', `/api/appointments/${apptId}/status`, {
      token: actors.doctorA.token,
      body: { status: 'completed' },
    })).status,
    400
  );

  // Doctor A confirms appointment
  const confirm = await api('PATCH', `/api/appointments/${apptId}/status`, {
    token: actors.doctorA.token,
    body: { status: 'confirmed' },
  });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.json.data.status, 'confirmed');

  // Doctor B cannot create a prescription for Doctor A's appointment
  const wrongDocPresc = await api('POST', `/api/appointments/${apptId}/prescriptions`, {
    token: actors.doctorB.token,
    body: {
      diagnosis: 'Unauthorized',
      items: [
        {
          medicine_name: 'Demo Med',
          dosage_instructions: '1 tab',
          frequency: 'Once daily',
          duration: '5 days',
          quantity: 5,
        },
      ],
    },
  });
  assert.equal(wrongDocPresc.status, 403);

  // Doctor A creates prescription with items
  const presc = await api('POST', `/api/appointments/${apptId}/prescriptions`, {
    token: actors.doctorA.token,
    body: {
      diagnosis: 'Mild seasonal allergy',
      notes: 'Take after meals',
      items: [
        {
          medicine_name: 'Cetirizine 10mg',
          dosage_instructions: '1 tablet at night',
          frequency: 'Once daily',
          duration: '7 days',
          quantity: 7,
        },
      ],
    },
  });
  assert.equal(presc.status, 201);
  const prescId = presc.json.data.id;
  createdPrescriptionIds.push(prescId);
  assert.equal(presc.json.data.items.length, 1);

  // Patient A can view their prescription; Patient B & Pharmacy A (not linked yet) cannot
  assert.equal((await api('GET', `/api/prescriptions/${prescId}`, { token: actors.patientA.token })).status, 200);
  assert.equal((await api('GET', `/api/prescriptions/${prescId}`, { token: actors.patientB.token })).status, 403);
  assert.equal((await api('GET', `/api/prescriptions/${prescId}`, { token: actors.pharmacyA.token })).status, 403);

  actors.prescriptionId = prescId;
});

test('pharmacy inventory, transactional orders, stock limits, ownership, and cancellation stock restore', async () => {
  const med1Name = `TestMedOne-${runId}`;
  const med2Name = `TestMedTwo-${runId}`;
  createdMedicineNames.push(med1Name, med2Name);

  // Pharmacy A adds two medicines
  const add1 = await api('POST', '/api/pharmacy/inventory', {
    token: actors.pharmacyA.token,
    body: {
      name: med1Name,
      category: 'Analgesic',
      dosage_form: 'tablet',
      strength: '500mg',
      stock_quantity: 10,
      unit_price: 25.5,
    },
  });
  assert.equal(add1.status, 201);
  const inv1Id = add1.json.data.inventory_id;
  createdInventoryIds.push(inv1Id);

  const add2 = await api('POST', '/api/pharmacy/inventory', {
    token: actors.pharmacyA.token,
    body: {
      name: med2Name,
      category: 'Antibiotic',
      dosage_form: 'capsule',
      strength: '250mg',
      requires_prescription: true,
      stock_quantity: 3,
      unit_price: 50.0,
    },
  });
  assert.equal(add2.status, 201);
  const inv2Id = add2.json.data.inventory_id;
  createdInventoryIds.push(inv2Id);

  // Pharmacy B cannot modify or delete Pharmacy A's inventory
  assert.equal(
    (await api('PUT', `/api/pharmacy/inventory/${inv1Id}`, {
      token: actors.pharmacyB.token,
      body: { stock_quantity: 999 },
    })).status,
    403
  );
  assert.equal(
    (await api('DELETE', `/api/pharmacy/inventory/${inv1Id}`, { token: actors.pharmacyB.token })).status,
    403
  );

  // Transactional consistency: order 2 of inv1 (OK) + 5 of inv2 (exceeds stock 3) -> MUST fail with 409 AND leave inv1 stock at 10!
  const overOrder = await api('POST', '/api/orders', {
    token: actors.patientA.token,
    body: {
      pharmacy_id: actors.pharmacyA.profileId,
      prescription_id: actors.prescriptionId,
      items: [
        { inventory_id: inv1Id, quantity: 2 },
        { inventory_id: inv2Id, quantity: 5 },
      ],
    },
  });
  assert.equal(overOrder.status, 409);

  const invCheckAfterFail = await api('GET', '/api/pharmacy/inventory', { token: actors.pharmacyA.token });
  const inv1Row = invCheckAfterFail.json.data.find((i) => i.inventory_id === inv1Id);
  assert.equal(inv1Row.stock_quantity, 10, 'failed order must not deduct stock from earlier items');

  // Valid order with linked prescription succeeds and deducts stock
  const validOrder = await api('POST', '/api/orders', {
    token: actors.patientA.token,
    body: {
      pharmacy_id: actors.pharmacyA.profileId,
      prescription_id: actors.prescriptionId,
      delivery_address: '42 Demo Road',
      items: [
        { inventory_id: inv1Id, quantity: 2 },
        { inventory_id: inv2Id, quantity: 1 },
      ],
    },
  });
  assert.equal(validOrder.status, 201);
  const orderId = validOrder.json.data.id;
  createdOrderIds.push(orderId);
  assert.equal(Number(validOrder.json.data.total_amount), 101.0);
  assert.equal(validOrder.json.data.prescription.id, actors.prescriptionId);

  // Stock is now deducted (10->8 and 3->2)
  const invAfterOrder = await api('GET', '/api/pharmacy/inventory', { token: actors.pharmacyA.token });
  assert.equal(invAfterOrder.json.data.find((i) => i.inventory_id === inv1Id).stock_quantity, 8);
  assert.equal(invAfterOrder.json.data.find((i) => i.inventory_id === inv2Id).stock_quantity, 2);

  // Deleting inv1 while order is active must be blocked with 409
  assert.equal(
    (await api('DELETE', `/api/pharmacy/inventory/${inv1Id}`, { token: actors.pharmacyA.token })).status,
    409
  );

  // Pharmacy A can now view the linked prescription; Pharmacy B & Patient B cannot view the order
  assert.equal((await api('GET', `/api/prescriptions/${actors.prescriptionId}`, { token: actors.pharmacyA.token })).status, 200);
  assert.equal((await api('GET', `/api/orders/${orderId}`, { token: actors.pharmacyB.token })).status, 403);
  assert.equal((await api('GET', `/api/orders/${orderId}`, { token: actors.patientB.token })).status, 403);
  assert.equal(
    (await api('PATCH', `/api/pharmacy/orders/${orderId}/status`, {
      token: actors.pharmacyB.token,
      body: { status: 'confirmed' },
    })).status,
    403
  );

  // Pharmacy A invalid transition (pending -> completed) rejected with 400
  assert.equal(
    (await api('PATCH', `/api/pharmacy/orders/${orderId}/status`, {
      token: actors.pharmacyA.token,
      body: { status: 'completed' },
    })).status,
    400
  );

  // Pharmacy A cancels the order -> stock is restored (8->10, 2->3)
  const cancelOrder = await api('PATCH', `/api/pharmacy/orders/${orderId}/status`, {
    token: actors.pharmacyA.token,
    body: { status: 'cancelled' },
  });
  assert.equal(cancelOrder.status, 200);
  assert.equal(cancelOrder.json.data.status, 'cancelled');

  const invAfterCancel = await api('GET', '/api/pharmacy/inventory', { token: actors.pharmacyA.token });
  assert.equal(invAfterCancel.json.data.find((i) => i.inventory_id === inv1Id).stock_quantity, 10);
  assert.equal(invAfterCancel.json.data.find((i) => i.inventory_id === inv2Id).stock_quantity, 3);
});
