-- Reminder tags: a per-owner tag list and the links from reminders to tags.
-- Tag names are unique per owner ignoring case ('Work' and 'work' collide).
-- Do not run this against a database where either table already exists.

CREATE TABLE `reminder_tags` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `owner_id`   int unsigned NOT NULL,
  `name`       varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_reminder_tags_owner_name` (`owner_id`, `name`),
  CONSTRAINT `fk_reminder_tags_owner`
    FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE `reminder_tag_links` (
  `reminder_id` int unsigned NOT NULL,
  `tag_id`      int unsigned NOT NULL,
  PRIMARY KEY (`reminder_id`, `tag_id`),
  KEY `idx_reminder_tag_links_tag` (`tag_id`),
  CONSTRAINT `fk_reminder_tag_links_reminder`
    FOREIGN KEY (`reminder_id`) REFERENCES `reminders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reminder_tag_links_tag`
    FOREIGN KEY (`tag_id`) REFERENCES `reminder_tags` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;
