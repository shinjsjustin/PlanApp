-- Project overview: a purpose statement, blockers, free notes and a change log
-- per project. Every instant is DATETIME(3) in UTC, written with
-- UTC_TIMESTAMP(3). Do not run this against a database where the project_overview,
-- project_blockers, project_notes or project_changes tables already exist.

CREATE TABLE `project_overview` (
  `project_id` int unsigned NOT NULL,
  `purpose`    text NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  `updated_by` enum('justin','bourne') NOT NULL,
  PRIMARY KEY (`project_id`),
  CONSTRAINT `fk_project_overview_project`
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- A blocker is open while cleared_at is NULL.
CREATE TABLE `project_blockers` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `project_id` int unsigned NOT NULL,
  `title`      varchar(80) NOT NULL,
  `detail`     text DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  `created_by` enum('justin','bourne') NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  `cleared_at` datetime(3) DEFAULT NULL,
  `cleared_by` enum('justin','bourne') DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_project_blockers_project_cleared` (`project_id`, `cleared_at`),
  CONSTRAINT `fk_project_blockers_project`
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE `project_notes` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `project_id` int unsigned NOT NULL,
  `text`       mediumtext NOT NULL,
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  `updated_by` enum('justin','bourne') NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_project_notes_project_updated` (`project_id`, `updated_at`),
  CONSTRAINT `fk_project_notes_project`
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE `project_changes` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,
  `project_id` int unsigned NOT NULL,
  `kind`       enum('todo_done','todo_added','blocker_added','blocker_cleared','note_saved','posted') NOT NULL,
  `text`       varchar(300) NOT NULL,
  `actor`      enum('justin','bourne') NOT NULL,
  `source`     varchar(40) NOT NULL DEFAULT 'planapp',
  `created_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_project_changes_project_created` (`project_id`, `created_at`),
  CONSTRAINT `fk_project_changes_project`
    FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;
