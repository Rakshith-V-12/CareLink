/**
 * Unified non-destructive cloud/local MySQL setup script
 * ------------------------------------------------------
 * Applies all CareLink SQL schemas, additive migrations, and optional demo
 * seeds in order against whichever MySQL server is configured in env vars.
 * Supports cloud MySQL TLS via DB_SSL=true.
 *
 * Usage:
 *   cd backend
 *   node scripts/setupCloudDb.js
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env'), quiet: true });

async function main() {
  const dbName = process.env.DB_NAME || 'healthcare_management';
  const useSsl = String(process.env.DB_SSL || '').toLowerCase() === 'true';

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: dbName,
    multipleStatements: true,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  const baseDir = path.resolve(__dirname, '..', 'database');
  const sqlFiles = [
    'schema.sql',
    'seed.sql',
    'migrations/002_phase2_workflows.sql',
    'seed_phase2.sql',
    'migrations/003_phase3_enhancements.sql',
    'migrations/004_phase4_persistence.sql',
  ];

  try {
    for (const rel of sqlFiles) {
      let sql = fs.readFileSync(path.join(baseDir, rel), 'utf8');
      // On managed cloud MySQL (e.g. Aiven defaultdb or TiDB), replace hardcoded
      // `healthcare_management` with the configured DB_NAME and skip CREATE DATABASE
      if (dbName !== 'healthcare_management') {
        sql = sql
          .replace(/CREATE DATABASE IF NOT EXISTS healthcare_management[\s\S]*?;/gi, '')
          .replace(/USE healthcare_management;/gi, `USE \`${dbName}\`;`);
      }
      await conn.query(sql);
      console.log('APPLIED:', rel);
    }

    // Safely add Phase 3 & 4 additive columns if missing
    const [invCols] = await conn.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacy_inventory'"
    );
    const invSet = new Set(invCols.map((c) => c.COLUMN_NAME));
    if (!invSet.has('batch_number')) {
      await conn.query('ALTER TABLE pharmacy_inventory ADD COLUMN batch_number VARCHAR(60) NULL AFTER medicine_id');
      console.log('ADDED: pharmacy_inventory.batch_number');
    }
    if (!invSet.has('expiry_date')) {
      await conn.query('ALTER TABLE pharmacy_inventory ADD COLUMN expiry_date DATE NULL AFTER batch_number');
      console.log('ADDED: pharmacy_inventory.expiry_date');
    }

    const [patCols] = await conn.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'patient_profiles'"
    );
    const patSet = new Set(patCols.map((c) => c.COLUMN_NAME));
    if (!patSet.has('allergies')) {
      await conn.query('ALTER TABLE patient_profiles ADD COLUMN allergies VARCHAR(255) NULL AFTER emergency_contact');
      console.log('ADDED: patient_profiles.allergies');
    }

    await conn.query(
      "UPDATE pharmacy_inventory SET batch_number = CONCAT('CL-B', LPAD(id, 4, '0')), expiry_date = DATE_ADD(CURDATE(), INTERVAL 180 DAY) WHERE batch_number IS NULL"
    );

    console.log(`\nALL MIGRATIONS COMPLETE on ${process.env.DB_HOST}/${dbName}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('CLOUD DB SETUP FAILED:', err.code, err.sqlMessage || err.message);
  process.exit(1);
});
