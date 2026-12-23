CREATE TABLE IF NOT EXISTS devices (
  serial TEXT PRIMARY KEY,
  active INTEGER NOT NULL DEFAULT 1,
  last_seen_at TEXT,
  firmware TEXT,
  next_cmd_id INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS commands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  serial TEXT NOT NULL,
  cmd_id INTEGER NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  return_code INTEGER,
  cmd_name TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  finished_at TEXT,
  UNIQUE (serial, cmd_id)
);

CREATE INDEX IF NOT EXISTS commands_serial_status_idx
  ON commands (serial, status, cmd_id);
