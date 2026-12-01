-- ============================================================================
-- LOVE VALUES — SCHEMA 008: PROFILE PHOTO
--
-- A URL, never the bytes.
--
-- The image CANNOT live in this database and that is enforced, not just
-- preferred: scripts/db-check.mjs fails the privacy wall on any bytea column,
-- and db/001 holds that nothing here may be large enough to store a person's
-- own content. An image is the largest thing a member could put in.
--
-- It cannot live on the dyno either. Heroku's filesystem is ephemeral — every
-- restart and every deploy discards it, so a photo uploaded on Monday is a
-- broken image by Wednesday, silently.
--
-- So: an object store holds the file, and this column holds where it is.
-- 512 characters is a generous CDN URL and far too small for anything else.
-- ============================================================================

ALTER TABLE member_profiles
  ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512);
