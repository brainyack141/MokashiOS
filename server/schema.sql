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

-- Which spaces are allowed to exist. Without this, a space id is self-issued:
-- anyone who can reach the worker invents a token, and the first write creates
-- a space to hold it. The bill for that storage is ours. A space now has to be
-- let in once, with the invite secret, before it can write anything.
CREATE TABLE IF NOT EXISTS spaces (
  space      TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

-- Grandfather the households that were already syncing before the gate went up,
-- so no existing device is locked out by the upgrade.
INSERT OR IGNORE INTO spaces (space, created_at)
  SELECT DISTINCT space, 0 FROM records;
