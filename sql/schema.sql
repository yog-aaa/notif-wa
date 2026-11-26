-- One key per internal application; only SHA-256 of the random key is stored.
CREATE TABLE IF NOT EXISTS applications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  key_hash CHAR(64) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL
);
-- Panel users live in siam.users; this table stores only revocable session tokens.
CREATE TABLE IF NOT EXISTS panel_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  siam_user_id BIGINT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX (expires_at)
);
-- app_request is the database backstop for idempotent HTTP retries.
CREATE TABLE IF NOT EXISTS jobs (
  id CHAR(36) PRIMARY KEY,
  application_id BIGINT UNSIGNED NOT NULL,
  request_id VARCHAR(120) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  total INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY app_request (application_id, request_id),
  INDEX (created_at),
  FOREIGN KEY (application_id) REFERENCES applications(id)
);
-- One row per WhatsApp send; the worker polls queue_idx in ID order.
CREATE TABLE IF NOT EXISTS recipients (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id CHAR(36) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('queued','sending','sent','failed','needs_review') NOT NULL DEFAULT 'queued',
  reason_code VARCHAR(60) NULL,
  reason_detail VARCHAR(255) NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at DATETIME NULL,
  wa_message_id VARCHAR(255) NULL,
  ack TINYINT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX queue_idx (status, next_attempt_at, id),
  INDEX job_idx (job_id, id),
  FOREIGN KEY (job_id) REFERENCES jobs(id)
);
-- Diagnostic history and operator decisions, without copying SIAM credentials.
CREATE TABLE IF NOT EXISTS delivery_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  recipient_id BIGINT UNSIGNED NOT NULL,
  attempt_number TINYINT UNSIGNED NOT NULL,
  outcome VARCHAR(60) NOT NULL,
  detail VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (recipient_id) REFERENCES recipients(id)
);
