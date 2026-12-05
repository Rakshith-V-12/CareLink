-- =====================================================================
-- OPTIONAL (recommended): create a dedicated MySQL user for the backend
--
-- Why: the Node.js app should not connect as `root`. If the app's
-- credentials ever leak, this user can only touch healthcare_management,
-- and only with the permissions the app needs (no DROP, no GRANT).
--
-- How to use:
--   1. Run schema.sql first (so the database exists).
--   2. Replace CHANGE_ME_STRONG_PASSWORD below with your own password.
--   3. Run this file once while connected as root in MySQL Workbench.
--   4. Put the same username/password in backend/.env (DB_USER / DB_PASSWORD).
--
-- Safe to re-run: IF NOT EXISTS skips creation if the user already exists.
-- =====================================================================

CREATE USER IF NOT EXISTS 'carelink_app'@'localhost'
  IDENTIFIED BY 'CHANGE_ME_STRONG_PASSWORD';

-- Day-to-day data access only. Schema changes are done by you (root) via
-- the SQL files, not by the running application.
GRANT SELECT, INSERT, UPDATE, DELETE
  ON healthcare_management.*
  TO 'carelink_app'@'localhost';

FLUSH PRIVILEGES;
