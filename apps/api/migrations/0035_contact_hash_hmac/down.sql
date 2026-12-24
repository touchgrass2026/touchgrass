-- Rollback of 0035: the keyed rows stay (they are not plain hashes any more; members re-sync after a rollback).
DROP INDEX IF EXISTS contact_hashes_created_at_idx;
DROP INDEX IF EXISTS contact_hashes_matched_user_idx;
ALTER TABLE contact_hashes DROP COLUMN IF EXISTS matched_user_id;
