-- Daily counts. "account" is a user ID, or '*' for model calls made by the whole app.
CREATE TABLE IF NOT EXISTS assistant_usage (
  day date NOT NULL,
  account text NOT NULL,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  PRIMARY KEY (day, account)
);
DELETE FROM assistant_usage WHERE day < current_date - 30;
