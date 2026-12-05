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
    const sqlPath = path.resolve(__dirname, '..', 'database', 'migrations', '003_phase3_enhancements.sql');
    await conn.query(fs.readFileSync(sqlPath, 'utf8'));
    console.log('APPLIED: 003_phase3_enhancements.sql');

    const [cols] = await conn.query(
      "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pharmacy_inventory'"
    );
    const colSet = new Set(cols.map((c) => c.COLUMN_NAME));
    if (!colSet.has('batch_number')) {
      await conn.query('ALTER TABLE pharmacy_inventory ADD COLUMN batch_number VARCHAR(60) NULL AFTER medicine_id');
      console.log('ADDED COLUMN: pharmacy_inventory.batch_number');
    }
    if (!colSet.has('expiry_date')) {
      await conn.query('ALTER TABLE pharmacy_inventory ADD COLUMN expiry_date DATE NULL AFTER batch_number');
      console.log('ADDED COLUMN: pharmacy_inventory.expiry_date');
    }

    await conn.query(
      "UPDATE pharmacy_inventory SET batch_number = CONCAT('CL-B', LPAD(id, 4, '0')), expiry_date = DATE_ADD(CURDATE(), INTERVAL 180 DAY) WHERE batch_number IS NULL"
    );

    const [admins] = await conn.query('SELECT id, full_name, email, is_active FROM admin_accounts ORDER BY id');
    console.log('ADMIN ACCOUNTS:', admins.map((a) => `${a.id}:${a.email}`).join(', '));
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('MIGRATION FAILED:', err.code, err.sqlMessage || err.message);
  process.exit(1);
});
