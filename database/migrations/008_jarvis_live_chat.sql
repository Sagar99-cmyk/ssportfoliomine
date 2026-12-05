-- Jarvis live chat: visitor sessions shared in real time with the admin console.
-- Additive only. Existing portfolio and AI platform tables remain untouched.

CREATE TABLE IF NOT EXISTS `jarvis_sessions` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `session_key` VARCHAR(120) NOT NULL UNIQUE,
  `visitor_label` VARCHAR(160) NOT NULL DEFAULT 'Visitor',
  `ip_hash` CHAR(64) NULL,
  `user_agent` VARCHAR(400) NULL,
  `language_code` VARCHAR(16) NOT NULL DEFAULT 'en-IN',
  `mode` VARCHAR(24) NOT NULL DEFAULT 'ai',
  `message_count` INT NOT NULL DEFAULT 0,
  `admin_unread` INT NOT NULL DEFAULT 0,
  `last_message_at` TIMESTAMP NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_jarvis_sessions_last` (`last_message_at`),
  INDEX `idx_jarvis_sessions_unread` (`admin_unread`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `jarvis_messages` (
  `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
  `session_key` VARCHAR(120) NOT NULL,
  `role` ENUM('user','assistant','admin','system') NOT NULL,
  `content` MEDIUMTEXT NOT NULL,
  `sources` JSON NULL,
  `provider` VARCHAR(64) NULL,
  `model` VARCHAR(200) NULL,
  `meta` JSON NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_jarvis_messages_session` (`session_key`, `id`),
  INDEX `idx_jarvis_messages_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
