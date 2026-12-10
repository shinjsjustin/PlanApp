-- A Track entry is a justin Waiting card tied to a Frontier to-do; its due_date is the deadline.
-- Additive only. Do not run this against a database that already has waiting_cards.source_todo_id.
-- Deleting the to-do deletes its card.

ALTER TABLE `waiting_cards`
  ADD COLUMN `source_todo_id` int unsigned DEFAULT NULL AFTER `source_reminder_id`,
  ADD COLUMN `tracked_at` datetime(3) DEFAULT NULL AFTER `source_todo_id`,
  ADD KEY `idx_waiting_cards_source_todo` (`source_todo_id`),
  ADD CONSTRAINT `fk_waiting_cards_source_todo`
    FOREIGN KEY (`source_todo_id`) REFERENCES `todos` (`id`) ON DELETE CASCADE;
