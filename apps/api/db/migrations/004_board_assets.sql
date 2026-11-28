CREATE TABLE IF NOT EXISTS board_assets (
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 0 AND 7),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 2097152),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  width integer,
  height integer,
  PRIMARY KEY (board_id, id),
  UNIQUE (board_id, slot),
  CHECK ((width IS NULL AND height IS NULL) OR
    (width IS NOT NULL AND height IS NOT NULL AND width > 0 AND height > 0
      AND width::bigint * height <= 16000000))
);
