// SQLite setup. Timestamps are stored as UTC ISO-8601 strings; queue_date is the
// Asia/Manila calendar day (YYYY-MM-DD) so numbering resets at local midnight.
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
const db = new Database(path.join(__dirname, 'data', 'cspc.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS services(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, prefix TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '', requires_payment INTEGER DEFAULT 0,
  show_on_display INTEGER DEFAULT 1, active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','staff')), active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS staff_services(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY(user_id, service_id));
CREATE TABLE IF NOT EXISTS tickets(
  id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, number TEXT NOT NULL, seq INTEGER NOT NULL,
  student_id TEXT NOT NULL, student_name TEXT NOT NULL,
  service_id INTEGER NOT NULL REFERENCES services(id), queue_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','serving','completed','skipped','cancelled')),
  created_at TEXT NOT NULL, called_at TEXT, recall_at TEXT, completed_at TEXT,
  staff_id INTEGER REFERENCES users(id), or_number TEXT, amount REAL, remarks TEXT,
  UNIQUE(service_id, queue_date, seq));
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_serving ON tickets(service_id) WHERE status='serving';
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active ON tickets(student_id, service_id, queue_date) WHERE status IN ('waiting','serving');
CREATE UNIQUE INDEX IF NOT EXISTS idx_or ON tickets(or_number) WHERE or_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tk_lookup ON tickets(service_id, queue_date, status);
CREATE TABLE IF NOT EXISTS logs(id INTEGER PRIMARY KEY, at TEXT, user_id INTEGER, action TEXT, details TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
`);

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
const nowHM = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' });
const log = (uid, action, details = '') => db.prepare('INSERT INTO logs(at,user_id,action,details) VALUES(?,?,?,?)').run(new Date().toISOString(), uid, action, details);
const getSetting = (k, d) => { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(k); return r ? r.value : d; };
const setSetting = (k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));

// First-run seed: stations and login accounts only. No tickets are ever fabricated.
if (!db.prepare('SELECT COUNT(*) c FROM users').get().c) {
  const ins = db.prepare('INSERT INTO services(name,prefix,description,requires_payment,show_on_display,sort) VALUES(?,?,?,?,?,?)');
  ins.run('Receiving', 'REC', 'Submit documents and requests', 0, 1, 1);
  ins.run('Cashier', 'CSH', 'Payments and official receipts', 1, 0, 2);
  ins.run('Releasing', 'REL', 'Claim processed documents', 0, 1, 3);
  const u = db.prepare('INSERT INTO users(username,full_name,password_hash,role) VALUES(?,?,?,?)');
  const link = db.prepare('INSERT INTO staff_services VALUES(?,?)');
  u.run('admin', 'System Administrator', bcrypt.hashSync('Admin@12345', 10), 'admin');
  [['receiving1', 'Receiving Staff', 1], ['cashier1', 'Cashier Staff', 2], ['releasing1', 'Releasing Staff', 3]].forEach(([n, f, s]) => {
    const id = u.run(n, f, bcrypt.hashSync('Staff@12345', 10), 'staff').lastInsertRowid; link.run(id, s);
  });
  setSetting('open_time', '07:00'); setSetting('close_time', '17:00'); setSetting('enforce_hours', '0');
}
module.exports = { db, today, nowHM, log, getSetting, setSetting };
