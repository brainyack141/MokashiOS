-- One row per encrypted record. The server never learns what `ct` contains.
CREATE TABLE IF NOT EXISTS records (
  space      TEXT    NOT NULL,
  id         TEXT    NOT NULL,
  store      TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,   -- client clock; decides which edit wins
  server_at  INTEGER NOT NULL,   -- our clock; drives the pull watermark
  deleted    INTEGER NOT NULL DEFAULT 0,
  iv         TEXT,
  ct         TEXT,
  PRIMARY KEY (space, id)
);

-- Pull is always "everything in my space since watermark", in order.
CREATE INDEX IF NOT EXISTS records_pull ON records (space, server_at);
