'use strict';
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '..', 'data', 'queue.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

/* ---- One-time upgrade from the first version (REG-001 style codes, no sub-services) ----
   Staff accounts are kept. Old queue data is backed up to a .bak file next to the database. */
const legacy = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'services'").get();
if (legacy && /BETWEEN 2 AND 5/.test(legacy.sql)) {
  db.pragma('wal_checkpoint(TRUNCATE)');
  const backup = `${dbPath}.legacy-${Date.now()}.bak`;
  fs.copyFileSync(dbPath, backup);
  db.exec('DROP TABLE IF EXISTS queue_history; DROP TABLE IF EXISTS tickets; DROP TABLE IF EXISTS services;');
  console.log(`Upgraded database to the new queue layout. Old data saved to ${backup}`);
}

db.exec(`
CREATE TABLE IF NOT EXISTS services (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 1 AND 3),
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);

CREATE TABLE IF NOT EXISTS service_types (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL REFERENCES services(id),
  name       TEXT NOT NULL,
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  UNIQUE (service_id, name)
);

CREATE TABLE IF NOT EXISTS staff (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(username) BETWEEN 3 AND 32),
  full_name     TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  password_hash TEXT NOT NULL,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  service_id    INTEGER REFERENCES services(id),
  last_seen_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS tickets (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  public_token    TEXT NOT NULL UNIQUE,
  queue_date      TEXT NOT NULL CHECK (queue_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  service_id      INTEGER NOT NULL REFERENCES services(id),
  service_type_id INTEGER REFERENCES service_types(id),
  seq             INTEGER NOT NULL CHECK (seq > 0),
  ticket_number   TEXT NOT NULL,
  student_name    TEXT NOT NULL,
  student_id      TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'waiting'
                  CHECK (status IN ('waiting','serving','completed','skipped','cancelled')),
  created_at      TEXT NOT NULL,
  queued_at       TEXT NOT NULL,
  called_at       TEXT,
  completed_at    TEXT,
  skipped_at      TEXT,
  served_by       INTEGER REFERENCES staff(id),
  requeue_count   INTEGER NOT NULL DEFAULT 0 CHECK (requeue_count BETWEEN 0 AND 2),
  UNIQUE (queue_date, service_id, seq),
  UNIQUE (queue_date, ticket_number)
);
-- One active (waiting/serving) ticket per student per department per day.
CREATE UNIQUE INDEX IF NOT EXISTS ux_tickets_active_student
  ON tickets (queue_date, student_id, service_id) WHERE status IN ('waiting','serving');
CREATE INDEX IF NOT EXISTS ix_tickets_queue ON tickets (queue_date, service_id, status, queued_at);
CREATE INDEX IF NOT EXISTS ix_tickets_student ON tickets (student_id);

CREATE TABLE IF NOT EXISTS queue_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id     INTEGER NOT NULL REFERENCES tickets(id),
  ticket_number TEXT NOT NULL,
  service_id    INTEGER NOT NULL REFERENCES services(id),
  queue_date    TEXT NOT NULL,
  action        TEXT NOT NULL
                CHECK (action IN ('created','called','completed','skipped','requeued','recalled','auto_closed')),
  staff_id      INTEGER REFERENCES staff(id),
  note          TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_history_date ON queue_history (queue_date, service_id);

CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  body       TEXT NOT NULL CHECK (length(body) BETWEEN 3 AND 1000),
  created_by INTEGER REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  sid     TEXT PRIMARY KEY,
  sess    TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_sessions_expires ON sessions (expires);
`);

// Staff table from the first version lacks two columns.
const staffCols = db.prepare('PRAGMA table_info(staff)').all().map(c => c.name);
if (!staffCols.includes('service_id')) db.exec('ALTER TABLE staff ADD COLUMN service_id INTEGER REFERENCES services(id)');
if (!staffCols.includes('last_seen_at')) db.exec('ALTER TABLE staff ADD COLUMN last_seen_at TEXT');

/* ---- Default departments and their specific services (inserted only if missing) ---- */
const SEED = [
  ['A', 'Registrar', 'Enrollment, records, transcripts, and certifications',
    ['Enrollment', 'Transcript', 'Certification', 'Clearance']],
  ['B', 'Cashier', 'Tuition, fees, and other payments',
    ['Tuition Fee', 'Other Fees', 'Refund']],
  ['C', 'Accounting', 'Billing concerns and payment verification',
    ['Billing Inquiry', 'Payment Verification', 'Statement of Account']],
  ['D', 'Guidance', 'Counseling and student guidance services',
    ['Counseling', 'Good Moral Certificate', 'Career Guidance']]
];
const insService = db.prepare('INSERT OR IGNORE INTO services (code, name, description) VALUES (?, ?, ?)');
const insType = db.prepare(
  'INSERT OR IGNORE INTO service_types (service_id, name) SELECT id, ? FROM services WHERE code = ?');
db.transaction(() => {
  for (const [code, name, desc, types] of SEED) {
    insService.run(code, name, desc);
    for (const t of types) insType.run(t, code);
  }
})();

const adminSeed = process.env.ADMIN_PASSWORD || 'ADMINMOKO#123';
const hasAdmin = db.prepare('SELECT id FROM staff WHERE username = ?').get('admin');
if (!hasAdmin) {
  db.prepare(
    'INSERT INTO staff (username, full_name, password_hash, is_active) VALUES (?, ?, ?, 1)'
  ).run('admin', 'System Administrator', bcrypt.hashSync(adminSeed, 12));
}

module.exports = db;
