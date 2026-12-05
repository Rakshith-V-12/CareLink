-- =====================================================================
-- CareLink - Phase 2 DEVELOPMENT demo seed data
--
-- !! FOR LOCAL DEVELOPMENT AND TESTING ONLY. NEVER RUN IN PRODUCTION. !!
--
-- Adds fictional demo medicines and links them to the Phase 1 seed
-- pharmacy (`seed.pharmacist@example.com`). Uses fictional names only.
--
-- Prerequisites:
--   1. backend/database/schema.sql
--   2. backend/database/seed.sql
--   3. backend/database/migrations/002_phase2_workflows.sql
--
-- Safe to re-run (idempotent, no DELETE/DROP/TRUNCATE).
-- =====================================================================

USE healthcare_management;

START TRANSACTION;

INSERT INTO medicines (name, generic_name, category, manufacturer, dosage_form, strength, requires_prescription)
VALUES
  ('Demo Paracetamol', 'Acetaminophen', 'Analgesic', 'Sample Pharma Labs', 'tablet', '500mg', FALSE),
  ('Demo Amoxicillin', 'Amoxicillin', 'Antibiotic', 'Sample Pharma Labs', 'capsule', '250mg', TRUE),
  ('Demo Vitamin D3',  'Cholecalciferol', 'Supplement', 'Sample Wellness Co', 'tablet', '1000IU', FALSE)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, stock_quantity, unit_price, is_available)
SELECT ph.id, m.id, 50, 25.00, TRUE
  FROM pharmacy_profiles AS ph
  JOIN users AS u ON u.id = ph.user_id AND u.email = 'seed.pharmacist@example.com'
  JOIN medicines AS m ON m.name = 'Demo Paracetamol' AND m.dosage_form = 'tablet' AND m.strength = '500mg'
ON DUPLICATE KEY UPDATE pharmacy_id = pharmacy_inventory.pharmacy_id;

INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, stock_quantity, unit_price, is_available)
SELECT ph.id, m.id, 30, 85.50, TRUE
  FROM pharmacy_profiles AS ph
  JOIN users AS u ON u.id = ph.user_id AND u.email = 'seed.pharmacist@example.com'
  JOIN medicines AS m ON m.name = 'Demo Amoxicillin' AND m.dosage_form = 'capsule' AND m.strength = '250mg'
ON DUPLICATE KEY UPDATE pharmacy_id = pharmacy_inventory.pharmacy_id;

INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, stock_quantity, unit_price, is_available)
SELECT ph.id, m.id, 100, 120.00, TRUE
  FROM pharmacy_profiles AS ph
  JOIN users AS u ON u.id = ph.user_id AND u.email = 'seed.pharmacist@example.com'
  JOIN medicines AS m ON m.name = 'Demo Vitamin D3' AND m.dosage_form = 'tablet' AND m.strength = '1000IU'
ON DUPLICATE KEY UPDATE pharmacy_id = pharmacy_inventory.pharmacy_id;

COMMIT;
