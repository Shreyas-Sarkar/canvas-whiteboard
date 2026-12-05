-- Remembers deleted boards until their stored files are removed. The delay outlasts signed upload URLs.
CREATE TABLE IF NOT EXISTS deleted_boards (
  id uuid PRIMARY KEY,
  cleanup_after timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '5 minutes')
);
