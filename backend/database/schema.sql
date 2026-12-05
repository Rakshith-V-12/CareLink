-- =====================================================================
-- CareLink Healthcare Management System
-- Phase 1 database schema
--
-- What this file does:
--   * Creates the `healthcare_management` database (if it does not exist)
--   * Creates the users table and the three role-specific profile tables
--
-- Safety:
--   * Uses CREATE ... IF NOT EXISTS everywhere.
--   * Contains NO DROP / TRUNCATE / DELETE statements.
--   * Running it again on an existing database does not touch existing data.
--
-- Requires MySQL 8.0.16+ (CHECK constraints are enforced from that version).
-- =====================================================================

CREATE DATABASE IF NOT EXISTS healthcare_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE healthcare_management;

-- ---------------------------------------------------------------------
-- users
-- One row per account. Holds login data shared by every role.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  full_name     VARCHAR(100)  NOT NULL,
  -- utf8mb4_0900_ai_ci is case-insensitive, so 'A@x.com' and 'a@x.com'
  -- count as the same email for the UNIQUE key below. The backend also
  -- lower-cases emails before saving them.
  email         VARCHAR(255)  NOT NULL,
  phone         VARCHAR(20)   NULL,
  -- bcrypt hashes are always exactly 60 characters long.
  password_hash CHAR(60)      NOT NULL,
  -- ENUM: MySQL rejects any value outside this list (e.g. 'admin').
  role          ENUM('doctor', 'patient', 'pharmacist') NOT NULL,
  is_active     BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  -- (id, role) is unique because id alone is unique. It exists so that the
  -- profile tables can reference BOTH columns (see the composite foreign
  -- keys below). This is what stops a doctor from owning a patient profile.
  UNIQUE KEY uq_users_id_role (id, role),
  KEY idx_users_role (role),

  CONSTRAINT chk_users_full_name_not_blank CHECK (CHAR_LENGTH(TRIM(full_name)) > 0),
  -- Extra safety net: a plain-text password would almost never be exactly
  -- 60 characters starting with '$2', so direct inserts of raw passwords fail.
  CONSTRAINT chk_users_password_is_bcrypt CHECK (
    CHAR_LENGTH(password_hash) = 60 AND password_hash LIKE '$2%'
  )
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- How role-to-profile matching is enforced by the database
--
-- Each profile table has a column `user_role` that is GENERATED ALWAYS
-- with a fixed value ('doctor', 'patient' or 'pharmacist'). Nobody can
-- write a different value into it.
--
-- The foreign key is composite:  (user_id, user_role) -> users(id, role)
--
-- Example: inserting a doctor_profiles row with user_id = 7 requires a
-- users row with id = 7 AND role = 'doctor'. If user 7 is a patient,
-- MySQL rejects the insert with a foreign key error.
--
-- ON UPDATE RESTRICT (default) also blocks changing users.role while a
-- profile for the old role still exists.
--
-- ON DELETE CASCADE: a profile is meaningless without its user, so it is
-- removed together with the user. (Accounts are normally deactivated with
-- is_active = FALSE, not deleted.)
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- doctor_profiles
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS doctor_profiles (
  id               INT UNSIGNED       NOT NULL AUTO_INCREMENT,
  user_id          INT UNSIGNED       NOT NULL,
  user_role        ENUM('doctor', 'patient', 'pharmacist')
                   GENERATED ALWAYS AS ('doctor') STORED NOT NULL,
  specialization   VARCHAR(100)       NOT NULL,
  qualification    VARCHAR(150)       NOT NULL,
  -- UNSIGNED: negative values are rejected.
  experience_years SMALLINT UNSIGNED  NOT NULL DEFAULT 0,
  -- DECIMAL stores money exactly (FLOAT/DOUBLE would cause rounding errors).
  consultation_fee DECIMAL(10, 2)     NOT NULL DEFAULT 0.00,
  created_at       TIMESTAMP          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_doctor_profiles_user_id (user_id),
  KEY idx_doctor_profiles_specialization (specialization),

  CONSTRAINT fk_doctor_profiles_user
    FOREIGN KEY (user_id, user_role) REFERENCES users (id, role)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  CONSTRAINT chk_doctor_profiles_experience CHECK (experience_years <= 70),
  CONSTRAINT chk_doctor_profiles_fee_non_negative CHECK (consultation_fee >= 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- patient_profiles
-- All medical-adjacent fields are optional (NULL allowed). We only store
-- what Phase 1 needs: no government IDs, insurance numbers, etc.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS patient_profiles (
  id                INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  user_id           INT UNSIGNED  NOT NULL,
  user_role         ENUM('doctor', 'patient', 'pharmacist')
                    GENERATED ALWAYS AS ('patient') STORED NOT NULL,
  date_of_birth     DATE          NULL,
  gender            ENUM('male', 'female', 'other', 'prefer_not_to_say') NULL,
  blood_group       ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') NULL,
  address           VARCHAR(255)  NULL,
  emergency_contact VARCHAR(150)  NULL,
  created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_patient_profiles_user_id (user_id),

  CONSTRAINT fk_patient_profiles_user
    FOREIGN KEY (user_id, user_role) REFERENCES users (id, role)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  -- "Not in the future" cannot be checked here (CHECK cannot use CURDATE()),
  -- so the backend validator enforces that rule.
  CONSTRAINT chk_patient_profiles_dob_min CHECK (date_of_birth IS NULL OR date_of_birth >= '1900-01-01')
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- pharmacy_profiles
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pharmacy_profiles (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED  NOT NULL,
  user_role      ENUM('doctor', 'patient', 'pharmacist')
                 GENERATED ALWAYS AS ('pharmacist') STORED NOT NULL,
  pharmacy_name  VARCHAR(150)  NOT NULL,
  -- UNIQUE but NULL-able: MySQL allows many NULLs in a UNIQUE column,
  -- which gives "unique when provided".
  license_number VARCHAR(50)   NULL,
  address        VARCHAR(255)  NULL,
  contact_number VARCHAR(20)   NULL,
  created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_pharmacy_profiles_user_id (user_id),
  UNIQUE KEY uq_pharmacy_profiles_license_number (license_number),

  CONSTRAINT fk_pharmacy_profiles_user
    FOREIGN KEY (user_id, user_role) REFERENCES users (id, role)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  CONSTRAINT chk_pharmacy_profiles_name_not_blank CHECK (CHAR_LENGTH(TRIM(pharmacy_name)) > 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;
