-- Crews and plan votes can be reported directly (Apple 1.2 / Play user content, D-240).
ALTER TABLE reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_type_check
  CHECK (target_type IN ('user', 'event', 'message', 'lore_media', 'story', 'event_comment', 'crew', 'proposal'));
