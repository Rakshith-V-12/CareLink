-- =====================================================================
-- CareLink - Phase 1 DEVELOPMENT seed data
--
-- !! FOR LOCAL DEVELOPMENT AND TESTING ONLY. NEVER RUN IN PRODUCTION. !!
--
-- Creates three synthetic (fake) accounts, one per role. No real people
-- or real patient data are used.
--
-- Passwords are stored ONLY as bcrypt hashes (cost factor 12).
-- The matching plain-text test passwords are documented in README.md:
--   seed.doctor@example.com      (doctor)
--   seed.patient@example.com     (patient)
--   seed.pharmacist@example.com  (pharmacist)
--
-- Safe to re-run:
--   * ON DUPLICATE KEY UPDATE <col> = <col> is a no-op when the row already
--     exists, so existing rows are left unchanged and no duplicates appear.
--   * No DELETE / TRUNCATE / DROP statements.
--
-- Run schema.sql BEFORE this file.
-- =====================================================================

USE healthcare_management;

START TRANSACTION;

-- ---------------------------------------------------------------------
-- 1. Users
-- ---------------------------------------------------------------------
INSERT INTO users (full_name, email, phone, password_hash, role)
VALUES
  ('Dr. Seed Doctor',  'seed.doctor@example.com',     '+911111111101',
   '$2b$12$Ohp0Awldth/VEk6Fn9PT/O7w10EB0yInY5bcr6RgCTHYRvVfKp64W', 'doctor'),
  ('Seed Patient',     'seed.patient@example.com',    '+911111111102',
   '$2b$12$ChOJNY0fPbaYzJXtSXGTcu/ZumZwmj.T5IeWRsKBP03peIJUIXyPa', 'patient'),
  ('Seed Pharmacist',  'seed.pharmacist@example.com', '+911111111103',
   '$2b$12$FNRQ/8qLHrw2steO5K10/eTnv4q.BrjwvalJ2qeMWbYAwRADK9qTy', 'pharmacist')
ON DUPLICATE KEY UPDATE email = email;

-- ---------------------------------------------------------------------
-- 2. Role-specific profiles
-- The user id is looked up by email, so we never hard-code ids.
-- ---------------------------------------------------------------------
INSERT INTO doctor_profiles (user_id, specialization, qualification, experience_years, consultation_fee)
SELECT u.id, 'General Medicine', 'MBBS', 5, 300.00
FROM users AS u
WHERE u.email = 'seed.doctor@example.com'
ON DUPLICATE KEY UPDATE user_id = doctor_profiles.user_id;

INSERT INTO patient_profiles (user_id, date_of_birth, gender, blood_group, address, emergency_contact)
SELECT u.id, '1995-01-15', 'prefer_not_to_say', 'O+', '1 Test Street, Sample City', 'Test Contact +911111111199'
FROM users AS u
WHERE u.email = 'seed.patient@example.com'
ON DUPLICATE KEY UPDATE user_id = patient_profiles.user_id;

INSERT INTO pharmacy_profiles (user_id, pharmacy_name, license_number, address, contact_number)
SELECT u.id, 'Seed Test Pharmacy', 'TEST-LIC-0001', '2 Test Avenue, Sample City', '+911111111104'
FROM users AS u
WHERE u.email = 'seed.pharmacist@example.com'
ON DUPLICATE KEY UPDATE user_id = pharmacy_profiles.user_id;

COMMIT;

-- Quick check: should list 3 users, each with has_profile = 1
SELECT u.id, u.email, u.role, u.is_active,
       (dp.id IS NOT NULL OR pp.id IS NOT NULL OR ph.id IS NOT NULL) AS has_profile
FROM users AS u
LEFT JOIN doctor_profiles   AS dp ON dp.user_id = u.id
LEFT JOIN patient_profiles  AS pp ON pp.user_id = u.id
LEFT JOIN pharmacy_profiles AS ph ON ph.user_id = u.id
WHERE u.email LIKE 'seed.%@example.com'
ORDER BY u.id;
