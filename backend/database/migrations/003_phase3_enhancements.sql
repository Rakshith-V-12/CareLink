-- =====================================================================
-- CareLink Healthcare Management System
-- Phase 3 Additive Migration:
--   1. admin_accounts (isolated table, 2 seeded demo admin accounts only)
--   2. record_access_requests (real Doctor <-> Patient medical history consent)
--   3. batch_number & expiry_date columns on pharmacy_inventory
--
-- Safety:
--   * Strictly additive; never drops or modifies Phase 1/2 user tables or data.
--   * Safe to re-run (idempotent).
-- =====================================================================

USE healthcare_management;

-- ---------------------------------------------------------------------
-- 1. admin_accounts (strictly isolated from public `users` registration)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_accounts (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL,
  password_hash CHAR(60)     NOT NULL,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_accounts_email (email),
  CONSTRAINT chk_admin_password_is_bcrypt CHECK (
    CHAR_LENGTH(password_hash) = 60 AND password_hash LIKE '$2%'
  )
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- Seed exactly 2 fictional hackathon admin accounts (bcrypt cost 12 hashes only)
INSERT INTO admin_accounts (full_name, email, password_hash)
VALUES
  ('CareLink Admin One', 'admin1@carelink.local', '$2b$12$IwwhJq3iUfejZh2Erq.4x.MAhrKx6wMZ2VKcSEywv0hm6weZNEJwa'),
  ('CareLink Admin Two', 'admin2@carelink.local', '$2b$12$myCNXCprXk2Z2pp4FrjJMu.M8PHaUIWHgEwn.6PXeTrE9mizDmOhq')
ON DUPLICATE KEY UPDATE email = email;

-- ---------------------------------------------------------------------
-- 2. record_access_requests (Doctor <-> Patient consent workflow)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS record_access_requests (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  doctor_id      INT UNSIGNED NOT NULL,
  patient_id     INT UNSIGNED NOT NULL,
  appointment_id INT UNSIGNED NULL,
  reason         VARCHAR(500) NOT NULL,
  status         ENUM('pending', 'approved', 'denied') NOT NULL DEFAULT 'pending',
  expires_at     DATETIME     NULL,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_consent_doctor (doctor_id, created_at),
  KEY idx_consent_patient (patient_id, status, created_at),

  CONSTRAINT fk_consent_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctor_profiles (id)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  CONSTRAINT fk_consent_patient
    FOREIGN KEY (patient_id) REFERENCES patient_profiles (id)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  CONSTRAINT fk_consent_appointment
    FOREIGN KEY (appointment_id) REFERENCES appointments (id)
    ON DELETE SET NULL
    ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;
