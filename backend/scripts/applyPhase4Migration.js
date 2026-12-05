const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env'), quiet: true });

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true,
  });

  try {
    const sqlPath = path.resolve(__dirname, '..', 'database', 'migrations', '004_phase4_persistence.sql');
    await conn.query(fs.readFileSync(sqlPath, 'utf8'));
    console.log('APPLIED: 004_phase4_persistence.sql');

    const [cols] = await conn.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'patient_profiles'"
    );
    const colSet = new Set(cols.map((c) => c.COLUMN_NAME));
    if (!colSet.has('allergies')) {
      await conn.query('ALTER TABLE patient_profiles ADD COLUMN allergies VARCHAR(255) NULL AFTER emergency_contact');
      console.log('ADDED COLUMN: patient_profiles.allergies');
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('MIGRATION FAILED:', err.code, err.sqlMessage || err.message);
  process.exit(1);
});
