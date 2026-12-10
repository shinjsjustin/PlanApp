-- Each project gets one built-in Frontier sequence, and a to-do can be linked into it.
-- Additive only. Do not run this against a database that already has sequences.is_frontier.
-- is_frontier is 1 or NULL, never 0, so the unique key allows one Frontier per project and any number of NULLs.

ALTER TABLE `sequences`
  ADD COLUMN `is_frontier` tinyint(1) DEFAULT NULL AFTER `is_collapsed`,
  ADD UNIQUE KEY `uq_sequences_project_frontier` (`project_id`, `is_frontier`);

ALTER TABLE `todos`
  ADD COLUMN `frontier_position` int DEFAULT NULL AFTER `position`;
