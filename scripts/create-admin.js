'use strict';
// Creates .env (with a random SESSION_SECRET) and creates / resets a staff account.
// Run with: npm run setup
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const bcrypt = require('bcryptjs');

const envPath = path.join(__dirname, '..', '.env');
const examplePath = path.join(__dirname, '..', '.env.example');

function ensureEnv() {
  if (fs.existsSync(envPath)) {
    let text = fs.readFileSync(envPath, 'utf8');
    if (!/^SESSION_SECRET=.{32,}/m.test(text)) {
      const secret = crypto.randomBytes(48).toString('hex');
      text = /^SESSION_SECRET=.*$/m.test(text)
        ? text.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`)
        : text + `\nSESSION_SECRET=${secret}\n`;
      fs.writeFileSync(envPath, text);
      console.log('Generated a new SESSION_SECRET in .env');
    }
    return;
  }
  const secret = crypto.randomBytes(48).toString('hex');
  const base = fs.readFileSync(examplePath, 'utf8').replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`);
  fs.writeFileSync(envPath, base);
  console.log('Created .env with a random SESSION_SECRET');
}

function ask(question, { hidden = false, fallback = '' } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.stdoutMuted = false;
    rl._writeToOutput = function (str) {
      if (rl.stdoutMuted && str !== '\r\n' && str !== '\n') rl.output.write('*');
      else rl.output.write(str);
    };
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim() || fallback); });
    rl.stdoutMuted = hidden;
  });
}

function checkPassword(pw) {
  if (pw.length < 10) return 'Password must be at least 10 characters.';
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return 'Password must contain letters and numbers.';
  return null;
}

(async () => {
  ensureEnv();
  require('dotenv').config({ path: envPath });
  const db = require('../db/database');

  let username = process.env.ADMIN_USERNAME;
  let fullName = process.env.ADMIN_FULLNAME;
  let password = process.env.ADMIN_PASSWORD;
  let deptCode = (process.env.ADMIN_DEPARTMENT || '').toUpperCase();

  if (!username || !password) {
    console.log('\nCreate (or reset) a staff account.\n');
    username = await ask('Username [admin]: ', { fallback: 'admin' });
    fullName = await ask('Full name [Queue Administrator]: ', { fallback: 'Queue Administrator' });
    const depts = db.prepare('SELECT code, name FROM services ORDER BY code').all();
    console.log('\nDepartments: ' + depts.map(d => `${d.code} = ${d.name}`).join(', '));
    deptCode = (await ask('Department code to assign (press Enter for none): ')).toUpperCase();
    for (;;) {
      password = await ask('Password (min 10 chars, letters + numbers): ', { hidden: true });
      const problem = checkPassword(password);
      if (problem) { console.log(problem); continue; }
      const again = await ask('Confirm password: ', { hidden: true });
      if (again !== password) { console.log('Passwords do not match.'); continue; }
      break;
    }
  } else if (checkPassword(password)) {
    console.error(checkPassword(password)); process.exit(1);
  }
  fullName = fullName || 'Queue Administrator';

  if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
    console.error('Username must be 3–32 characters: letters, numbers, dot, dash, underscore.');
    process.exit(1);
  }
  const dept = deptCode ? db.prepare('SELECT id FROM services WHERE code = ?').get(deptCode) : null;
  if (deptCode && !dept) { console.error(`Unknown department code "${deptCode}".`); process.exit(1); }
  const deptId = dept ? dept.id : null;
  const hash = bcrypt.hashSync(password, 12);
  const existing = db.prepare('SELECT id FROM staff WHERE username = ?').get(username);
  if (existing) {
    db.prepare('UPDATE staff SET password_hash = ?, full_name = ?, is_active = 1, service_id = ? WHERE id = ?').run(hash, fullName, deptId, existing.id);
    console.log(`\nPassword reset for existing account "${username}".`);
  } else {
    db.prepare('INSERT INTO staff (username, full_name, password_hash, service_id) VALUES (?, ?, ?, ?)').run(username, fullName, hash, deptId);
    console.log(`\nStaff account "${username}" created.`);
  }
  console.log('Next: run "npm start" and open http://localhost:3000/staff/login\n');
})();
