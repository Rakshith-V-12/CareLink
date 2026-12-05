/**
 * Database health check:  npm run db:check
 * ----------------------------------------
 * Uses the same settings as the server (backend/.env) to confirm that:
 *   1. MySQL is reachable and the credentials work
 *   2. The healthcare_management database exists
 *   3. All Phase 1 tables exist (and how many rows they hold)
 *   4. Strict SQL mode is active for app connections
 *
 * Read-only: it never changes any data.
 */
const PHASE1_TABLES = ['users', 'doctor_profiles', 'patient_profiles', 'pharmacy_profiles'];
const PHASE2_TABLES = [
  'appointments',
  'prescriptions',
  'prescription_items',
  'medicines',
  'pharmacy_inventory',
  'medicine_orders',
  'medicine_order_items',
];
const ALL_TABLES = [...PHASE1_TABLES, ...PHASE2_TABLES];

async function main() {
  let db;
  try {
    const config = require('../src/config/env');
    db = require('../src/config/db');

    console.log(`Connecting to MySQL as "${config.db.user}" at ${config.db.host}:${config.db.port} ...`);
    const info = await db.verifyConnection();
    console.log(`OK  Connected. Server version ${info.version}, database "${info.database_name}"`);

    const [tables] = await db.pool.query(
      `SELECT TABLE_NAME AS name, ENGINE AS engine
         FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE()`
    );
    const found = new Map(tables.map((t) => [t.name, t.engine]));

    let allPresent = true;
    for (const table of ALL_TABLES) {
      if (!found.has(table)) {
        allPresent = false;
        const hint = PHASE1_TABLES.includes(table)
          ? 'Run database/schema.sql'
          : 'Run database/migrations/002_phase2_workflows.sql';
        console.log(`MISSING  table "${table}". ${hint}`);
        continue;
      }
      // Table names come from the constant list above, never from user input.
      const [[{ total }]] = await db.pool.query(`SELECT COUNT(*) AS total FROM \`${table}\``);
      console.log(`OK  ${table.padEnd(22)} engine=${found.get(table)}  rows=${total}`);
    }

    const [[{ mode }]] = await db.pool.query('SELECT @@SESSION.sql_mode AS mode');
    console.log(`${mode.includes('STRICT_TRANS_TABLES') ? 'OK ' : 'WARN'} sql_mode = ${mode}`);

    process.exitCode = allPresent ? 0 : 1;
  } catch (error) {
    if (error.name === 'ConfigError') {
      console.error(`CONFIG ERROR: ${error.message}`);
    } else if (db) {
      console.error(`DB ERROR: ${db.describeDbError(error)}`);
    } else {
      console.error(`ERROR: ${error.message}`);
    }
    process.exitCode = 1;
  } finally {
    if (db) await db.closePool();
  }
}

main();
