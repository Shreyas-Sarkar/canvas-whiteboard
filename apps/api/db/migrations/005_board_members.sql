CREATE TABLE IF NOT EXISTS board_members (
  board_id uuid NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  role text NOT NULL CHECK (role IN ('editor', 'viewer')),
  PRIMARY KEY (board_id, email)
);
CREATE INDEX IF NOT EXISTS board_members_email ON board_members(email, board_id);
