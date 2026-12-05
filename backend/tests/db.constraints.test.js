/**
 * Database constraint tests (Step 1 verification)
 * -----------------------------------------------
 * Proves that MySQL itself (not just our JavaScript) enforces the Phase 1
 * rules: valid roles, unique emails, bcrypt-only passwords, one profile per
 * user, and "profile must match the user's role".
 *
 * NON-DESTRUCTIVE: every test runs inside a transaction that is ROLLED BACK
 * at the end, so no test rows remain. (AUTO_INCREMENT counters may skip a
 * few numbers; that is normal and harmless.)
 *
 * Run with:  npm run test:db
 */
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { pool, closePool } = require('../src/config/db');

// Low cost factor is fine here: these hashes only exist inside rolled-back test transactions.
const HASH = bcrypt.hashSync('Test@1234', 4);

const uniqueEmail = () =>
  `dbtest.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.com`;

async function inRolledBackTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await work(conn);
  } finally {
    try {
      await conn.rollback();
    } finally {
      conn.release();
    }
  }
}

async function insertUser(conn, role, email = uniqueEmail()) {
  const [result] = await conn.execute(
    'INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    ['DB Test User', email, HASH, role]
  );
  return result.insertId;
}

async function expectDbError(promise, allowedCodes) {
  await assert.rejects(promise, (err) => {
    assert.ok(allowedCodes.includes(err.code), `expected one of ${allowedCodes.join(', ')} but got ${err.code}`);
    return true;
  });
}

after(async () => {
  await closePool();
});

test('all four Phase 1 tables exist and use InnoDB', async () => {
  const [rows] = await pool.query(
    `SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME IN ('users','doctor_profiles','patient_profiles','pharmacy_profiles')`
  );
  assert.equal(rows.length, 4);
  for (const row of rows) assert.equal(row.engine, 'InnoDB', `${row.name} should be InnoDB`);
});

test('app connections run in strict SQL mode', async () => {
  const [[{ mode }]] = await pool.query('SELECT @@SESSION.sql_mode AS mode');
  assert.match(mode, /STRICT_TRANS_TABLES/);
});

test('new users default to is_active = 1', async () => {
  await inRolledBackTransaction(async (conn) => {
    const id = await insertUser(conn, 'patient');
    const [[row]] = await conn.execute('SELECT is_active FROM users WHERE id = ?', [id]);
    assert.equal(row.is_active, 1);
  });
});

test('users.role rejects values outside doctor/patient/pharmacist', async () => {
  await inRolledBackTransaction(async (conn) => {
    await expectDbError(insertUser(conn, 'admin'), ['WARN_DATA_TRUNCATED', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD']);
  });
});

test('users.email must be unique (also case-insensitively)', async () => {
  await inRolledBackTransaction(async (conn) => {
    const email = uniqueEmail();
    await insertUser(conn, 'patient', email);
    await expectDbError(insertUser(conn, 'doctor', email), ['ER_DUP_ENTRY']);
    await expectDbError(insertUser(conn, 'doctor', email.toUpperCase()), ['ER_DUP_ENTRY']);
  });
});

test('users.password_hash rejects plain-text passwords', async () => {
  await inRolledBackTransaction(async (conn) => {
    await expectDbError(
      conn.execute(
        'INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        ['Plain Text', uniqueEmail(), 'Password123', 'patient']
      ),
      ['ER_CHECK_CONSTRAINT_VIOLATED']
    );
  });
});

test('a doctor profile can be created for a doctor user', async () => {
  await inRolledBackTransaction(async (conn) => {
    const id = await insertUser(conn, 'doctor');
    await conn.execute(
      'INSERT INTO doctor_profiles (user_id, specialization, qualification) VALUES (?, ?, ?)',
      [id, 'Cardiology', 'MBBS']
    );
    const [[row]] = await conn.execute('SELECT user_role, experience_years, consultation_fee FROM doctor_profiles WHERE user_id = ?', [id]);
    assert.equal(row.user_role, 'doctor');
    assert.equal(row.experience_years, 0);
    assert.equal(row.consultation_fee, 0);
  });
});

test('wrong-role profiles are rejected by the composite foreign key', async () => {
  await inRolledBackTransaction(async (conn) => {
    const patientId = await insertUser(conn, 'patient');
    const doctorId = await insertUser(conn, 'doctor');
    const pharmacistId = await insertUser(conn, 'pharmacist');

    // patient -> doctor profile
    await expectDbError(
      conn.execute('INSERT INTO doctor_profiles (user_id, specialization, qualification) VALUES (?, ?, ?)', [patientId, 'X', 'Y']),
      ['ER_NO_REFERENCED_ROW_2']
    );
    // doctor -> pharmacy profile
    await expectDbError(
      conn.execute('INSERT INTO pharmacy_profiles (user_id, pharmacy_name) VALUES (?, ?)', [doctorId, 'X']),
      ['ER_NO_REFERENCED_ROW_2']
    );
    // pharmacist -> patient profile
    await expectDbError(
      conn.execute('INSERT INTO patient_profiles (user_id) VALUES (?)', [pharmacistId]),
      ['ER_NO_REFERENCED_ROW_2']
    );
  });
});

test('profiles for non-existent users are rejected', async () => {
  await inRolledBackTransaction(async (conn) => {
    await expectDbError(
      conn.execute('INSERT INTO patient_profiles (user_id) VALUES (?)', [4294967000]),
      ['ER_NO_REFERENCED_ROW_2']
    );
  });
});

test('the generated user_role column cannot be overwritten', async () => {
  await inRolledBackTransaction(async (conn) => {
    const patientId = await insertUser(conn, 'patient');
    await expectDbError(
      conn.execute("INSERT INTO doctor_profiles (user_id, user_role, specialization, qualification) VALUES (?, 'patient', 'X', 'Y')", [patientId]),
      ['ER_NON_DEFAULT_VALUE_FOR_GENERATED_COLUMN']
    );
  });
});

test('a user can have only one profile (user_id is unique)', async () => {
  await inRolledBackTransaction(async (conn) => {
    const id = await insertUser(conn, 'patient');
    await conn.execute('INSERT INTO patient_profiles (user_id) VALUES (?)', [id]);
    await expectDbError(conn.execute('INSERT INTO patient_profiles (user_id) VALUES (?)', [id]), ['ER_DUP_ENTRY']);
  });
});

test('negative experience_years and consultation_fee are rejected', async () => {
  await inRolledBackTransaction(async (conn) => {
    const id = await insertUser(conn, 'doctor');
    await expectDbError(
      conn.execute('INSERT INTO doctor_profiles (user_id, specialization, qualification, experience_years) VALUES (?, ?, ?, ?)', [id, 'X', 'Y', -1]),
      ['ER_WARN_DATA_OUT_OF_RANGE']
    );
    await expectDbError(
      conn.execute('INSERT INTO doctor_profiles (user_id, specialization, qualification, consultation_fee) VALUES (?, ?, ?, ?)', [id, 'X', 'Y', -5]),
      ['ER_CHECK_CONSTRAINT_VIOLATED']
    );
  });
});

test('license_number is unique when provided, but many NULLs are allowed', async () => {
  await inRolledBackTransaction(async (conn) => {
    const a = await insertUser(conn, 'pharmacist');
    const b = await insertUser(conn, 'pharmacist');
    const c = await insertUser(conn, 'pharmacist');
    const d = await insertUser(conn, 'pharmacist');
    const license = `DBTEST-${Date.now()}`;

    await conn.execute('INSERT INTO pharmacy_profiles (user_id, pharmacy_name, license_number) VALUES (?, ?, ?)', [a, 'A', license]);
    await expectDbError(
      conn.execute('INSERT INTO pharmacy_profiles (user_id, pharmacy_name, license_number) VALUES (?, ?, ?)', [b, 'B', license]),
      ['ER_DUP_ENTRY']
    );
    await conn.execute('INSERT INTO pharmacy_profiles (user_id, pharmacy_name, license_number) VALUES (?, ?, NULL)', [c, 'C']);
    await conn.execute('INSERT INTO pharmacy_profiles (user_id, pharmacy_name, license_number) VALUES (?, ?, NULL)', [d, 'D']);
  });
});

test("a user's role cannot change while a profile of the old role exists", async () => {
  await inRolledBackTransaction(async (conn) => {
    const id = await insertUser(conn, 'doctor');
    await conn.execute('INSERT INTO doctor_profiles (user_id, specialization, qualification) VALUES (?, ?, ?)', [id, 'X', 'Y']);
    await expectDbError(conn.execute("UPDATE users SET role = 'patient' WHERE id = ?", [id]), ['ER_ROW_IS_REFERENCED_2']);
  });
});

test('deleting a user also deletes their profile (ON DELETE CASCADE)', async () => {
  await inRolledBackTransaction(async (conn) => {
    const id = await insertUser(conn, 'patient');
    await conn.execute('INSERT INTO patient_profiles (user_id) VALUES (?)', [id]);
    await conn.execute('DELETE FROM users WHERE id = ?', [id]);
    const [rows] = await conn.execute('SELECT id FROM patient_profiles WHERE user_id = ?', [id]);
    assert.equal(rows.length, 0);
  });
});

test('seed accounts exist with bcrypt hashes and matching profiles', async () => {
  const [rows] = await pool.query(
    `SELECT u.email, u.role, u.password_hash,
            (dp.id IS NOT NULL) AS has_doctor, (pp.id IS NOT NULL) AS has_patient, (ph.id IS NOT NULL) AS has_pharmacy
       FROM users u
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
       LEFT JOIN patient_profiles pp ON pp.user_id = u.id
       LEFT JOIN pharmacy_profiles ph ON ph.user_id = u.id
      WHERE u.email IN ('seed.doctor@example.com','seed.patient@example.com','seed.pharmacist@example.com')`
  );
  assert.equal(rows.length, 3, 'run database/seed.sql to create the 3 seed accounts');
  for (const row of rows) {
    assert.match(row.password_hash, /^\$2[aby]\$12\$/);
    assert.equal(row.has_doctor, row.role === 'doctor' ? 1 : 0);
    assert.equal(row.has_patient, row.role === 'patient' ? 1 : 0);
    assert.equal(row.has_pharmacy, row.role === 'pharmacist' ? 1 : 0);
  }
});
