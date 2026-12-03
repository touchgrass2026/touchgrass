-- Stock cover photos (D-231): a plan without an uploaded cover can name one of the licensed photos the web app
-- serves at /covers/<name>.webp (the names live in packages/shared/src/covers.ts and are checked by the API).
-- Null means "the category's own photo".
ALTER TABLE events ADD COLUMN cover_photo text;
