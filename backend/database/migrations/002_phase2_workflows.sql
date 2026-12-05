-- =====================================================================
-- CareLink Healthcare Management System
-- Phase 2 Additive Database Migration
-- File: backend/database/migrations/002_phase2_workflows.sql
--
-- What this migration adds (without modifying or dropping Phase 1 tables):
--   1. appointments
--   2. prescriptions
--   3. prescription_items
--   4. medicines
--   5. pharmacy_inventory
--   6. medicine_orders
--   7. medicine_order_items
--
-- Safety:
--   * Uses CREATE TABLE IF NOT EXISTS everywhere.
--   * Contains NO DROP, TRUNCATE, ALTER DROP, or DELETE statements.
--   * Preserves all Phase 1 tables (users, doctor_profiles,
--     patient_profiles, pharmacy_profiles) and their existing data.
--   * Safe to re-run on an existing database.
--
-- Prerequisite: Run backend/database/schema.sql first.
-- =====================================================================

USE healthcare_management;

-- ---------------------------------------------------------------------
-- 1. appointments
-- Links a patient (patient_profiles.id) with a doctor (doctor_profiles.id).
-- Double-booking prevention:
--   `active_slot` is 1 while an appointment is pending/confirmed, and NULL
--   once completed/cancelled. Because MySQL allows multiple NULLs in a
--   UNIQUE index, two active appointments cannot share the same doctor and
--   appointment_datetime, while cancelled slots can be booked again.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS appointments (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id           INT UNSIGNED NOT NULL,
  doctor_id            INT UNSIGNED NOT NULL,
  appointment_datetime DATETIME     NOT NULL,
  status               ENUM('pending', 'confirmed', 'completed', 'cancelled')
                       NOT NULL DEFAULT 'pending',
  active_slot          TINYINT
                       GENERATED ALWAYS AS (IF(status IN ('pending', 'confirmed'), 1, NULL)) STORED,
  reason               VARCHAR(500) NULL,
  notes                TEXT         NULL,
  created_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_appointments_doctor_active_slot (doctor_id, appointment_datetime, active_slot),
  KEY idx_appointments_patient_dt (patient_id, appointment_datetime),
  KEY idx_appointments_doctor_dt (doctor_id, appointment_datetime),
  KEY idx_appointments_status (status),

  CONSTRAINT fk_appointments_patient
    FOREIGN KEY (patient_id) REFERENCES patient_profiles (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT fk_appointments_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctor_profiles (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- 2. prescriptions
-- Issued by a doctor for a patient in connection with an appointment.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS prescriptions (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  appointment_id INT UNSIGNED NOT NULL,
  doctor_id      INT UNSIGNED NOT NULL,
  patient_id     INT UNSIGNED NOT NULL,
  diagnosis      VARCHAR(255) NOT NULL,
  notes          TEXT         NULL,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_prescriptions_appointment (appointment_id),
  KEY idx_prescriptions_doctor (doctor_id),
  KEY idx_prescriptions_patient (patient_id),

  CONSTRAINT fk_prescriptions_appointment
    FOREIGN KEY (appointment_id) REFERENCES appointments (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT fk_prescriptions_doctor
    FOREIGN KEY (doctor_id) REFERENCES doctor_profiles (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT fk_prescriptions_patient
    FOREIGN KEY (patient_id) REFERENCES patient_profiles (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT chk_prescriptions_diagnosis_not_blank
    CHECK (CHAR_LENGTH(TRIM(diagnosis)) > 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- 3. prescription_items
-- Individual medicines prescribed under a prescription.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS prescription_items (
  id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  prescription_id     INT UNSIGNED NOT NULL,
  medicine_name       VARCHAR(150) NOT NULL,
  dosage_instructions VARCHAR(150) NOT NULL,
  frequency           VARCHAR(100) NOT NULL,
  duration            VARCHAR(100) NOT NULL,
  quantity            INT UNSIGNED NOT NULL,
  created_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_prescription_items_prescription (prescription_id),

  CONSTRAINT fk_prescription_items_prescription
    FOREIGN KEY (prescription_id) REFERENCES prescriptions (id)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  CONSTRAINT chk_prescription_items_qty_positive
    CHECK (quantity > 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- 4. medicines
-- Shared catalog of medicines referenced by pharmacy inventory & orders.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS medicines (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name                  VARCHAR(150) NOT NULL,
  generic_name          VARCHAR(150) NULL,
  category              VARCHAR(100) NULL,
  manufacturer          VARCHAR(150) NULL,
  dosage_form           VARCHAR(50)  NOT NULL DEFAULT 'tablet',
  strength              VARCHAR(50)  NOT NULL DEFAULT '',
  requires_prescription BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_medicines_identity (name, dosage_form, strength),
  KEY idx_medicines_name (name),
  KEY idx_medicines_category (category),

  CONSTRAINT chk_medicines_name_not_blank
    CHECK (CHAR_LENGTH(TRIM(name)) > 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- 5. pharmacy_inventory
-- Each pharmacy stocks medicines with its own stock count & unit price.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pharmacy_inventory (
  id             INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  pharmacy_id    INT UNSIGNED   NOT NULL,
  medicine_id    INT UNSIGNED   NOT NULL,
  stock_quantity INT UNSIGNED   NOT NULL DEFAULT 0,
  unit_price     DECIMAL(10, 2) NOT NULL,
  is_available   BOOLEAN        NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uq_pharmacy_inventory_pair (pharmacy_id, medicine_id),
  KEY idx_pharmacy_inventory_pharmacy (pharmacy_id),
  KEY idx_pharmacy_inventory_medicine (medicine_id),

  CONSTRAINT fk_pharmacy_inventory_pharmacy
    FOREIGN KEY (pharmacy_id) REFERENCES pharmacy_profiles (id)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  CONSTRAINT fk_pharmacy_inventory_medicine
    FOREIGN KEY (medicine_id) REFERENCES medicines (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT chk_pharmacy_inventory_price_non_negative
    CHECK (unit_price >= 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- 6. medicine_orders
-- Orders placed by patients with a specific pharmacy.
-- Optionally references a prescription owned by that patient.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS medicine_orders (
  id               INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  patient_id       INT UNSIGNED   NOT NULL,
  pharmacy_id      INT UNSIGNED   NOT NULL,
  prescription_id  INT UNSIGNED   NULL,
  status           ENUM('pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled')
                   NOT NULL DEFAULT 'pending',
  total_amount     DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  delivery_address VARCHAR(255)   NULL,
  notes            VARCHAR(500)   NULL,
  created_at       TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_medicine_orders_patient (patient_id, created_at),
  KEY idx_medicine_orders_pharmacy (pharmacy_id, created_at),
  KEY idx_medicine_orders_prescription (prescription_id),
  KEY idx_medicine_orders_status (status),

  CONSTRAINT fk_medicine_orders_patient
    FOREIGN KEY (patient_id) REFERENCES patient_profiles (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT fk_medicine_orders_pharmacy
    FOREIGN KEY (pharmacy_id) REFERENCES pharmacy_profiles (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT fk_medicine_orders_prescription
    FOREIGN KEY (prescription_id) REFERENCES prescriptions (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT chk_medicine_orders_total_non_negative
    CHECK (total_amount >= 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- 7. medicine_order_items
-- Line items inside a medicine order. Stores price/name snapshots so
-- later catalog or inventory price updates never corrupt order history.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS medicine_order_items (
  id                     INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  order_id               INT UNSIGNED   NOT NULL,
  inventory_id           INT UNSIGNED   NULL,
  medicine_id            INT UNSIGNED   NOT NULL,
  medicine_name_snapshot VARCHAR(150)   NOT NULL,
  quantity               INT UNSIGNED   NOT NULL,
  unit_price             DECIMAL(10, 2) NOT NULL,
  subtotal               DECIMAL(10, 2) NOT NULL,
  created_at             TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_medicine_order_items_order (order_id),
  KEY idx_medicine_order_items_inventory (inventory_id),
  KEY idx_medicine_order_items_medicine (medicine_id),

  CONSTRAINT fk_medicine_order_items_order
    FOREIGN KEY (order_id) REFERENCES medicine_orders (id)
    ON DELETE CASCADE
    ON UPDATE RESTRICT,
  CONSTRAINT fk_medicine_order_items_inventory
    FOREIGN KEY (inventory_id) REFERENCES pharmacy_inventory (id)
    ON DELETE SET NULL
    ON UPDATE RESTRICT,
  CONSTRAINT fk_medicine_order_items_medicine
    FOREIGN KEY (medicine_id) REFERENCES medicines (id)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT,
  CONSTRAINT chk_medicine_order_items_qty_positive
    CHECK (quantity > 0),
  CONSTRAINT chk_medicine_order_items_price_non_negative
    CHECK (unit_price >= 0 AND subtotal >= 0)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;
