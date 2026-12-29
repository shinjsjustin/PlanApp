-- Body: exercise cards, the muscle areas each card works, and logged entries.
-- Additive only. Do not run this against a database where body_cards already exists.

CREATE TABLE `body_cards` (
  `id`          int unsigned NOT NULL AUTO_INCREMENT,
  `owner_id`    int unsigned NOT NULL,
  `starter_key` varchar(40) DEFAULT NULL,
  `name`        varchar(100) NOT NULL,
  `measure`     enum('reps','feet','steps','seconds') NOT NULL,
  `archived_at` timestamp NULL DEFAULT NULL,
  `created_at`  timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_body_cards_owner_name` (`owner_id`, `name`),
  UNIQUE KEY `uq_body_cards_owner_starter` (`owner_id`, `starter_key`),
  CONSTRAINT `fk_body_cards_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE `body_card_muscles` (
  `card_id` int unsigned NOT NULL,
  `area`    varchar(30) NOT NULL,
  `role`    enum('main','secondary') NOT NULL,
  PRIMARY KEY (`card_id`, `area`),
  CONSTRAINT `fk_body_card_muscles_card`
    FOREIGN KEY (`card_id`) REFERENCES `body_cards` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- `measure` is stored per entry so it keeps the measure it was logged with.
CREATE TABLE `body_entries` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `card_id`    int unsigned NOT NULL,
  `done_on`    date NOT NULL,
  `sets`       int unsigned NOT NULL,
  `amount`     int unsigned NOT NULL,
  `measure`    enum('reps','feet','steps','seconds') NOT NULL,
  `pounds`     decimal(6,2) DEFAULT NULL,
  `actor`      enum('bourne','justin') NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_body_entries_card_done` (`card_id`, `done_on`),
  CONSTRAINT `chk_body_entries_sets` CHECK (`sets` > 0),
  CONSTRAINT `chk_body_entries_amount` CHECK (`amount` > 0),
  CONSTRAINT `fk_body_entries_card`
    FOREIGN KEY (`card_id`) REFERENCES `body_cards` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;
