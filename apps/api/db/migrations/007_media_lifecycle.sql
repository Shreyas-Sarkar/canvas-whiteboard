ALTER TABLE board_assets ADD COLUMN IF NOT EXISTS ever_placed boolean NOT NULL DEFAULT true;
ALTER TABLE board_assets ALTER COLUMN ever_placed SET DEFAULT false;

CREATE TABLE IF NOT EXISTS board_image_versions (
  board_id uuid NOT NULL,
  version uuid NOT NULL,
  cleanup_after timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '15 minutes'),
  PRIMARY KEY (board_id, version)
);
CREATE INDEX IF NOT EXISTS board_image_versions_cleanup ON board_image_versions(cleanup_after);

INSERT INTO board_image_versions (board_id, version)
SELECT id, image_version FROM boards WHERE image_version IS NOT NULL
ON CONFLICT DO NOTHING;
