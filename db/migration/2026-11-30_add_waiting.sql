-- Waiting on you: cards, gates with their event log, sent batches and the tray.
-- Every instant is DATETIME(3) in UTC, written with UTC_TIMESTAMP(3). Do not run
-- this against a database where any waiting_* table already exists.

CREATE TABLE `waiting_settings` (
  `owner_id`  int unsigned NOT NULL,
  `time_zone` varchar(64) NOT NULL,
  PRIMARY KEY (`owner_id`),
  CONSTRAINT `fk_waiting_settings_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- A card is open until it is put in the tray, then sent with a batch.
CREATE TABLE `waiting_cards` (
  `id`            int unsigned NOT NULL AUTO_INCREMENT,
  `owner_id`      int unsigned NOT NULL,
  `external_id`   varchar(64) NOT NULL,
  `title`         varchar(150) NOT NULL,
  `body`          text DEFAULT NULL,
  `area`          varchar(60) DEFAULT NULL,
  `link`          varchar(500) DEFAULT NULL,
  `weight`        enum('urgent','week','whenever') NOT NULL,
  `status`        enum('open','tray','sent') NOT NULL,
  `snoozed_until` datetime(3) DEFAULT NULL,
  `created_at`    datetime(3) NOT NULL,
  `updated_at`    datetime(3) NOT NULL,
  `updated_by`    enum('justin','bourne','server') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_waiting_cards_owner_external` (`owner_id`, `external_id`),
  CONSTRAINT `fk_waiting_cards_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- A gate is open until closes_at passes or it gets an outcome.
CREATE TABLE `waiting_gates` (
  `id`               int unsigned NOT NULL AUTO_INCREMENT,
  `owner_id`         int unsigned NOT NULL,
  `external_id`      varchar(64) NOT NULL,
  `title`            varchar(150) NOT NULL,
  `area`             varchar(60) DEFAULT NULL,
  `kind`             enum('game_plan','plan','problem_phase','content') NOT NULL,
  `ahead`            text DEFAULT NULL,
  `if_nothing`       text DEFAULT NULL,
  `min_window_hours` smallint unsigned NOT NULL,
  `opened_at`        datetime(3) NOT NULL,
  `closes_at`        datetime(3) NOT NULL,
  `status`           enum('open','closed') NOT NULL,
  `outcome`          enum('green','held','rejected','assumed') DEFAULT NULL,
  `reason`           varchar(500) DEFAULT NULL,
  `outcome_at`       datetime(3) DEFAULT NULL,
  `warned_at`        datetime(3) DEFAULT NULL,
  `created_at`       datetime(3) NOT NULL,
  `updated_at`       datetime(3) NOT NULL,
  `updated_by`       enum('justin','bourne','server') NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_waiting_gates_owner_external` (`owner_id`, `external_id`),
  KEY `idx_waiting_gates_status_closes` (`status`, `closes_at`),
  CONSTRAINT `fk_waiting_gates_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE `waiting_gate_events` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `owner_id`   int unsigned NOT NULL,
  `gate_id`    int unsigned NOT NULL,
  `kind`       enum('opened','edited','green','held','rejected','warning','assumed','closed') NOT NULL,
  `reason`     varchar(500) DEFAULT NULL,
  `actor`      enum('justin','bourne','server') NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_waiting_gate_events_gate` (`gate_id`),
  CONSTRAINT `fk_waiting_gate_events_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_waiting_gate_events_gate`
    FOREIGN KEY (`gate_id`) REFERENCES `waiting_gates` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- received_at stays NULL until the batch is picked up.
CREATE TABLE `waiting_batches` (
  `id`          int unsigned NOT NULL AUTO_INCREMENT,
  `owner_id`    int unsigned NOT NULL,
  `text`        mediumtext NOT NULL,
  `sent_at`     datetime(3) NOT NULL,
  `sent_by`     enum('justin','auto') NOT NULL,
  `received_at` datetime(3) DEFAULT NULL,
  `created_at`  datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_waiting_batches_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- batch_id stays NULL until the line is sent.
CREATE TABLE `waiting_tray_lines` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `owner_id`   int unsigned NOT NULL,
  `card_id`    int unsigned NOT NULL,
  `kind`       enum('done','reply') NOT NULL,
  `line`       text NOT NULL,
  `reply_text` text DEFAULT NULL,
  `batch_id`   int unsigned DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_waiting_tray_lines_owner_batch` (`owner_id`, `batch_id`),
  KEY `idx_waiting_tray_lines_card` (`card_id`),
  KEY `idx_waiting_tray_lines_batch` (`batch_id`),
  CONSTRAINT `fk_waiting_tray_lines_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_waiting_tray_lines_card`
    FOREIGN KEY (`card_id`) REFERENCES `waiting_cards` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_waiting_tray_lines_batch`
    FOREIGN KEY (`batch_id`) REFERENCES `waiting_batches` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;
