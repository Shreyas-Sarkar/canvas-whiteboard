CREATE TABLE IF NOT EXISTS boards (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  title text NOT NULL,
  notes jsonb NOT NULL DEFAULT '[]',
  revision integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS boards_owner_updated ON boards(owner_id, updated_at DESC);
