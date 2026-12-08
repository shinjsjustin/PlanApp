-- Waiting cards gain an owner, a date, a place trigger and tags.
-- Additive only. Do not run this against a database that already has waiting_cards.card_owner.

ALTER TABLE `waiting_cards`
  MODIFY `title` varchar(500) NOT NULL,
  MODIFY `status` enum('open','tray','sent','done') NOT NULL,
  ADD COLUMN `card_owner` enum('justin','bourne') NOT NULL DEFAULT 'bourne',
  ADD COLUMN `due_date` date DEFAULT NULL,
  ADD COLUMN `due_time` time DEFAULT NULL,
  ADD COLUMN `time_zone` varchar(64) DEFAULT NULL,
  ADD COLUMN `alert_at` datetime(3) DEFAULT NULL,
  ADD COLUMN `place_id` int unsigned DEFAULT NULL,
  ADD COLUMN `location_trigger` enum('none','arrive','leave') NOT NULL DEFAULT 'none',
  ADD COLUMN `closed_at` datetime(3) DEFAULT NULL,
  ADD COLUMN `source_reminder_id` int unsigned DEFAULT NULL,
  ADD UNIQUE KEY `uq_waiting_cards_source_reminder` (`source_reminder_id`),
  ADD KEY `idx_waiting_cards_place` (`place_id`),
  ADD CONSTRAINT `fk_waiting_cards_place`
    FOREIGN KEY (`place_id`) REFERENCES `places` (`id`) ON DELETE SET NULL;

CREATE TABLE `waiting_card_tags` (
  `card_id` int unsigned NOT NULL,
  `tag_id`  int unsigned NOT NULL,
  PRIMARY KEY (`card_id`, `tag_id`),
  KEY `idx_waiting_card_tags_tag` (`tag_id`),
  CONSTRAINT `fk_waiting_card_tags_card`
    FOREIGN KEY (`card_id`) REFERENCES `waiting_cards` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_waiting_card_tags_tag`
    FOREIGN KEY (`tag_id`) REFERENCES `reminder_tags` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE `waiting_push_sends` (
  `id`      int unsigned NOT NULL AUTO_INCREMENT,
  `card_id` int unsigned NOT NULL,
  `kind`    enum('time','snooze') NOT NULL,
  `due_at`  datetime NOT NULL,
  `sent_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_waiting_push_sends_card_kind_due` (`card_id`, `kind`, `due_at`),
  CONSTRAINT `fk_waiting_push_sends_card`
    FOREIGN KEY (`card_id`) REFERENCES `waiting_cards` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;
