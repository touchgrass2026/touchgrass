DELETE FROM reports WHERE target_type IN ('crew', 'proposal');
ALTER TABLE reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_type_check
  CHECK (target_type IN ('user', 'event', 'message', 'lore_media', 'story', 'event_comment'));
