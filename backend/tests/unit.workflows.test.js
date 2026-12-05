/**
 * Unit & HTTP-layer tests (no live database connection required)
 * --------------------------------------------------------------
 * Verifies:
 *  - Appointment and order status transition rules
 *  - Role authorization & centralized error middleware
 *  - Health check, 404, malformed JSON, unauthenticated rejections,
 *    invalid JWT rejection, and request validation
 *
 * Run with:  npm run test:unit
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const config = require('../src/config/env');
const {
  canTransitionAppointment,
  canTransitionOrder,
} = require('../src/utils/statusTransitions');
const authorizeRoles = require('../src/middleware/roleMiddleware');
const { errorHandler } = require('../src/middleware/errorMiddleware');
const ApiError = require('../src/utils/ApiError');
const app = require('../src/app');

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ---- State machine unit tests ----

test('appointment transitions enforce role-specific rules', () => {
  // Patient can only cancel pending or confirmed
  assert.equal(canTransitionAppointment('patient', 'pending', 'cancelled'), true);
  assert.equal(canTransitionAppointment('patient', 'confirmed', 'cancelled'), true);
  assert.equal(canTransitionAppointment('patient', 'pending', 'confirmed'), false);
  assert.equal(canTransitionAppointment('patient', 'confirmed', 'completed'), false);
  assert.equal(canTransitionAppointment('patient', 'completed', 'cancelled'), false);
  assert.equal(canTransitionAppointment('patient', 'cancelled', 'pending'), false);

  // Doctor can confirm/cancel pending, complete/cancel confirmed, never reopen terminal
  assert.equal(canTransitionAppointment('doctor', 'pending', 'confirmed'), true);
  assert.equal(canTransitionAppointment('doctor', 'pending', 'cancelled'), true);
  assert.equal(canTransitionAppointment('doctor', 'pending', 'completed'), false);
  assert.equal(canTransitionAppointment('doctor', 'confirmed', 'completed'), true);
  assert.equal(canTransitionAppointment('doctor', 'confirmed', 'cancelled'), true);
  assert.equal(canTransitionAppointment('doctor', 'completed', 'cancelled'), false);
  assert.equal(canTransitionAppointment('doctor', 'cancelled', 'confirmed'), false);

  // Pharmacist cannot transition appointments
  assert.equal(canTransitionAppointment('pharmacist', 'pending', 'cancelled'), false);
});

test('order transitions enforce pharmacy workflow rules', () => {
  assert.equal(canTransitionOrder('pending', 'confirmed'), true);
  assert.equal(canTransitionOrder('pending', 'cancelled'), true);
  assert.equal(canTransitionOrder('pending', 'completed'), false);
  assert.equal(canTransitionOrder('confirmed', 'preparing'), true);
  assert.equal(canTransitionOrder('confirmed', 'cancelled'), true);
  assert.equal(canTransitionOrder('preparing', 'ready'), true);
  assert.equal(canTransitionOrder('preparing', 'cancelled'), true);
  assert.equal(canTransitionOrder('ready', 'completed'), true);
  assert.equal(canTransitionOrder('ready', 'cancelled'), false);
  assert.equal(canTransitionOrder('completed', 'cancelled'), false);
  assert.equal(canTransitionOrder('cancelled', 'confirmed'), false);
});

// ---- Middleware unit tests ----

test('roleMiddleware rejects missing user with 401 and wrong role with 403', () => {
  const guard = authorizeRoles('doctor');

  let captured;
  guard({}, {}, (err) => { captured = err; });
  assert.equal(captured.statusCode, 401);

  captured = null;
  guard({ user: { role: 'patient' } }, {}, (err) => { captured = err; });
  assert.equal(captured.statusCode, 403);

  captured = 'untouched';
  guard({ user: { role: 'doctor' } }, {}, (err) => { captured = err; });
  assert.equal(captured, undefined);
});

test('errorHandler maps errors safely without leaking stack traces or SQL', () => {
  function runErrorHandler(err) {
    let statusCode;
    let body;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
    };
    errorHandler(err, {}, res, () => {});
    return { statusCode, body };
  }

  const dup = runErrorHandler({ code: 'ER_DUP_ENTRY', sql: 'SELECT * FROM users' });
  assert.equal(dup.statusCode, 409);
  assert.equal(dup.body.success, false);
  assert.ok(!JSON.stringify(dup.body).includes('SELECT'));

  const expired = runErrorHandler({ name: 'TokenExpiredError' });
  assert.equal(expired.statusCode, 401);

  const custom = runErrorHandler(new ApiError(403, 'Forbidden action'));
  assert.equal(custom.statusCode, 403);
  assert.equal(custom.body.message, 'Forbidden action');

  const unexpected = runErrorHandler(new Error('secret db password=12345'));
  assert.equal(unexpected.statusCode, 500);
  assert.equal(unexpected.body.message, 'Internal server error');
  assert.ok(!JSON.stringify(unexpected.body).includes('12345'));
});

// ---- Express HTTP-layer tests ----

test('GET /api/health returns 200 with safe status payload', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.status, 'ok');
  assert.ok(!JSON.stringify(json).includes('password'));
});

test('unknown route returns 404 JSON', async () => {
  const res = await fetch(`${baseUrl}/api/does-not-exist`);
  const json = await res.json();
  assert.equal(res.status, 404);
  assert.equal(json.success, false);
});

test('malformed JSON payload returns 400 without crashing server', async () => {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email": "broken-json',
  });
  const json = await res.json();
  assert.equal(res.status, 400);
  assert.equal(json.success, false);
});

test('protected endpoints reject unauthenticated requests with 401', async () => {
  const endpoints = [
    ['GET', '/api/auth/me'],
    ['GET', '/api/patient/profile'],
    ['GET', '/api/doctor/profile'],
    ['GET', '/api/pharmacy/profile'],
    ['GET', '/api/doctors'],
    ['GET', '/api/appointments'],
    ['POST', '/api/appointments'],
    ['GET', '/api/prescriptions'],
    ['GET', '/api/medicines'],
    ['GET', '/api/pharmacy/inventory'],
    ['POST', '/api/orders'],
    ['GET', '/api/orders'],
  ];

  for (const [method, path] of endpoints) {
    const res = await fetch(`${baseUrl}${path}`, { method });
    assert.equal(res.status, 401, `${method} ${path} should return 401 without token`);
  }
});

test('protected endpoints reject invalid JWT with 401', async () => {
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: 'Bearer not.a.valid.jwt' },
  });
  const json = await res.json();
  assert.equal(res.status, 401);
  assert.equal(json.success, false);
});

test('protected endpoints reject expired JWT with 401', async () => {
  const expiredToken = jwt.sign({ sub: 1, role: 'patient' }, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: -10,
  });
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  const json = await res.json();
  assert.equal(res.status, 401);
  assert.equal(json.success, false);
  assert.match(json.message, /expired/i);
});

test('CORS allows configured frontend origins and blocks untrusted origins', async () => {
  const allowedOrigin = config.corsOrigins[0];
  const ok = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: allowedOrigin,
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(ok.headers.get('access-control-allow-origin'), allowedOrigin);

  const blocked = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://untrusted-origin.example',
      'Access-Control-Request-Method': 'POST',
    },
  });
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
});

test('POST /api/auth/register rejects invalid role, weak password, and forbidden fields', async () => {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: 'Test User',
      email: 'not-an-email',
      password: '123',
      role: 'admin',
      is_active: true,
    }),
  });
  const json = await res.json();
  assert.equal(res.status, 400);
  assert.equal(json.success, false);
  assert.ok(Array.isArray(json.errors) && json.errors.length >= 3);
});
