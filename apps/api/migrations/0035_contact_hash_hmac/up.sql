-- C2 (Apple 5.1.2(iv), DPDP): uploaded contacts were stored as the client's unsalted SHA-256 of the E.164 number,
-- which a database leak could brute-force back into phone numbers. The server now stores
-- HMAC-SHA256(CONTACT_HASH_SECRET, client hash) instead. The secret never reaches SQL, so the old rows cannot be
-- re-keyed here: they are dropped, and each member's next contact sync uploads them again (keyed).
DELETE FROM contact_hashes;

-- The member a contact resolved to (at upload, or when that person later joins), so "people you know" no longer
-- needs the plain hash. Rows expire 180 days after the upload (created_at, reset by every sync).
ALTER TABLE contact_hashes ADD COLUMN matched_user_id uuid REFERENCES users (id) ON DELETE CASCADE;
CREATE INDEX contact_hashes_matched_user_idx ON contact_hashes (matched_user_id)
  WHERE matched_user_id IS NOT NULL;
CREATE INDEX contact_hashes_created_at_idx ON contact_hashes (created_at);
