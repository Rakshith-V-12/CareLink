-- =====================================================================
-- CareLink Phase 4 Additive Migration:
--   1. medication_schedules (persistent patient medicine alarms)
--   2. family_members (persistent patient family circle)
--   (plus patient_profiles.allergies column added safely by script)
-- =====================================================================

USE healthcare_management;

CREATE TABLE IF NOT EXISTS medication_schedules (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id    INT UNSIGNED NOT NULL,
  medicine_name VARCHAR(150) NOT NULL,
  dosage_note   VARCHAR(200) NOT NULL DEFAULT '1 tablet · After meal',
  alarm_time    VARCHAR(20)  NOT NULL DEFAULT '9:00',
  period        ENUM('AM', 'PM') NOT NULL DEFAULT 'AM',
  is_taken      BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_med_schedules_patient (patient_id),

  CONSTRAINT fk_med_schedules_patient
    FOREIGN KEY (patient_id) REFERENCES patient_profiles (id)
    ON DELETE CASCADE
    ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS family_members (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  patient_id   INT UNSIGNED NOT NULL,
  member_name  VARCHAR(100) NOT NULL,
  relationship VARCHAR(50)  NOT NULL DEFAULT 'Family',
  blood_group  VARCHAR(10)  NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_family_members_patient (patient_id),

  CONSTRAINT fk_family_members_patient
    FOREIGN KEY (patient_id) REFERENCES patient_profiles (id)
    ON DELETE CASCADE
    ON UPDATE RESTRICT
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;
