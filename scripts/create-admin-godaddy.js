
'use strict';

const bcrypt = require('bcryptjs');
const db = require('../db/database');

const username = process.env.ADMIN_USERNAME;
const fullName = process.env.ADMIN_FULLNAME || 'Queue Administrator';
const password = process.env.ADMIN_INITIAL_PASSWORD;
const deptCode = (process.env.ADMIN_DEPARTMENT || '').toUpperCase();

if (!username || !password) {
  console.error('Missing ADMIN_USERNAME or ADMIN_PASSWORD environment variable.');
  process.exit(1);
}

if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
  console.error('Invalid admin username.');
  process.exit(1);
}

if (password.length < 10 || !/[a-z]/i.test(password) || !/\d/.test(password)) {
  console.error('Admin password must be at least 10 characters and contain letters and numbers.');
  process.exit(1);
}

const dept = deptCode
  ? db.prepare('SELECT id FROM services WHERE code = ?').get(deptCode)
  : null;

if (deptCode && !dept) {
  console.error('Invalid ADMIN_DEPARTMENT.');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 12);
const existing = db.prepare('SELECT id FROM staff WHERE username = ?').get(username);

if (existing) {
  db.prepare(`
    UPDATE staff
    SET password_hash = ?, full_name = ?, is_active = 1, service_id = ?
    WHERE id = ?
  `).run(hash, fullName, dept ? dept.id : null, existing.id);
  console.log('Admin account updated.');
} else {
  db.prepare(`
    INSERT INTO staff (username, full_name, password_hash, service_id)
    VALUES (?, ?, ?, ?)
  `).run(username, fullName, hash, dept ? dept.id : null);
  console.log('Admin account created.');
}

db.close();
