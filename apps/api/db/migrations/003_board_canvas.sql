ALTER TABLE boards ADD COLUMN IF NOT EXISTS elements jsonb;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS background text NOT NULL DEFAULT 'dots'
  CHECK (background IN ('dots', 'grid', 'plain'));
