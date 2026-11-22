ALTER TABLE boards ADD COLUMN IF NOT EXISTS image_sha256 text;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS image_updated_at timestamptz;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS image_slot smallint NOT NULL DEFAULT 0 CHECK (image_slot IN (0, 1));
