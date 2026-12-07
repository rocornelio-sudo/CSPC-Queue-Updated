'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db/database');
const queue = require('../services/queueService');
const { requireStaff } = require('../middleware/auth');
const { clean, validDate, posInt } = require('../utils/validate');
const { todayStr } = require('../utils/time');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).render('staff/login', {
      title: 'Staff Login', error: 'Too many failed attempts. Please wait 15 minutes and try again.', username: ''
    });
  }
});

// A real bcrypt hash of a random string, used so unknown usernames take the same time as wrong passwords.
const DUMMY_HASH = bcrypt.hashSync(require('crypto').randomBytes(16).toString('hex'), 12);
const findStaff = db.prepare('SELECT * FROM staff WHERE username = ? AND is_active = 1');
const touchLogin = db.prepare("UPDATE staff SET last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?");

/* ---------- auth ---------- */
router.get('/login', (req, res) => {
  if (req.session.staffId) return res.redirect('/staff/dashboard');
  res.render('staff/login', { title: 'Staff Login', error: null, username: '' });
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const username = clean(req.body.username, 32);
    const password = typeof req.body.password === 'string' ? req.body.password.slice(0, 200) : '';
    const user = username ? findStaff.get(username) : null;
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) {
      return res.status(401).render('staff/login', { title: 'Staff Login', error: 'Incorrect username or password.', username });
    }
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.staffId = user.id;
      touchLogin.run(user.id);
      db.prepare('UPDATE staff SET last_seen_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
      req.session.flash = { type: 'success', message: `Welcome, ${user.full_name}.` };
      req.session.save((e) => (e ? next(e) : res.redirect('/staff/dashboard')));
    });
  } catch (e) { next(e); }
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('cspc.sid');
    res.redirect('/staff/login');
  });
});

/* ---------- everything below needs a logged-in staff member ---------- */
router.use(requireStaff);

router.get('/', (req, res) => res.redirect('/staff/dashboard'));

router.get('/dashboard', (req, res) => {
  res.render('staff/dashboard', {
    title: 'Dashboard', services: queue.listServices(), dash: queue.getDashboard(req.staff.id), today: todayStr()
  });
});

router.get('/api/dashboard', (req, res) => res.json(queue.getDashboard(req.staff.id)));

function queueUrl(body) {
  const params = new URLSearchParams();
  const sid = posInt(body.service);
  const date = validDate(body.date);
  if (sid) params.set('service', sid);
  if (date) params.set('date', date);
  const qs = params.toString();
  return '/staff/queue' + (qs ? `?${qs}` : '');
}

router.get('/queue', (req, res) => {
  const services = queue.listServices();
  const date = validDate(req.query.date) || todayStr();
  const serviceId = services.some(s => s.id === posInt(req.query.service)) ? posInt(req.query.service) : null;
  res.render('staff/queue', {
    title: 'Queue Management', services, date, serviceId, today: todayStr(),
    isToday: date === todayStr(),
    data: queue.getQueue({ date, serviceId }),
    stats: queue.getStats({ from: date, to: date, serviceId }),
    current: queue.getStaffCurrent(req.staff.id),
    maxRequeues: queue.MAX_REQUEUES
  });
});

function act(handler) {
  return (req, res) => {
    const id = posInt(req.params.id);
    const result = id ? handler(req.staff.id, id) : { ok: false, message: 'Invalid ticket.' };
    req.session.flash = { type: result.ok ? 'success' : 'error', message: result.message };
    res.redirect(303, req.body.return_to === 'dashboard' ? '/staff/dashboard' : queueUrl(req.body));
  };
}

router.post('/queue/call-next', (req, res) => {
  const serviceId = posInt(req.body.service_id);
  const result = serviceId ? queue.callNext(req.staff.id, serviceId) : { ok: false, message: 'Select a service.' };
  req.session.flash = { type: result.ok ? 'success' : 'error', message: result.message };
  res.redirect(303, req.body.return_to === 'dashboard' ? '/staff/dashboard' : queueUrl(req.body));
});
router.post('/queue/:id/complete', act(queue.complete));
router.post('/queue/:id/skip', act(queue.skip));
router.post('/queue/:id/requeue', act(queue.requeue));
router.post('/queue/:id/recall', act(queue.recall));

router.get('/history', (req, res) => {
  const services = queue.listServices();
  const today = todayStr();
  let from = validDate(req.query.from) || today;
  let to = validDate(req.query.to) || today;
  if (from > to) [from, to] = [to, from];
  const serviceId = services.some(s => s.id === posInt(req.query.service)) ? posInt(req.query.service) : null;
  const status = queue.STATUSES.includes(req.query.status) ? req.query.status : '';
  const search = clean(req.query.q || '', 40);
  const view = req.query.view === 'log' ? 'log' : 'tickets';
  const page = posInt(req.query.page) || 1;

  const filters = { from, to, serviceId, status, search };
  res.render('staff/history', {
    title: 'Queue History', services, filters, view,
    stats: queue.getStats({ from, to, serviceId }),
    result: view === 'log'
      ? queue.getActivityLog({ from, to, serviceId, page })
      : queue.getHistory({ ...filters, page })
  });
});

/* ---------- settings: password, department, announcements ---------- */
const getHash = db.prepare('SELECT password_hash FROM staff WHERE id = ?');
const setHash = db.prepare('UPDATE staff SET password_hash = ? WHERE id = ?');

router.get('/settings', (req, res) => {
  res.render('staff/settings', {
    title: 'Settings', services: queue.listServices(), announcements: queue.listAnnouncements(20),
    errors: {}, values: {}
  });
});

router.post('/settings/password', async (req, res, next) => {
  try {
    const cur = typeof req.body.current_password === 'string' ? req.body.current_password.slice(0, 200) : '';
    const next1 = typeof req.body.new_password === 'string' ? req.body.new_password.slice(0, 200) : '';
    const next2 = typeof req.body.confirm_password === 'string' ? req.body.confirm_password.slice(0, 200) : '';
    let error = null;
    if (!(await bcrypt.compare(cur, getHash.get(req.staff.id).password_hash))) error = 'Your current password is incorrect.';
    else if (next1.length < 10 || !/[a-z]/i.test(next1) || !/\d/.test(next1)) error = 'The new password needs at least 10 characters with letters and numbers.';
    else if (next1 !== next2) error = 'The new passwords do not match.';
    if (error) req.session.flash = { type: 'error', message: error };
    else {
      setHash.run(await bcrypt.hash(next1, 12), req.staff.id);
      req.session.flash = { type: 'success', message: 'Password updated.' };
    }
    res.redirect(303, '/staff/settings');
  } catch (e) { next(e); }
});

router.post('/settings/department', (req, res) => {
  const id = posInt(req.body.service_id);
  const valid = id && queue.listServices().some(s => s.id === id);
  db.prepare('UPDATE staff SET service_id = ? WHERE id = ?').run(valid ? id : null, req.staff.id);
  req.session.flash = { type: 'success', message: valid ? 'Your counter assignment was updated.' : 'You are now set to handle any department.' };
  res.redirect(303, '/staff/settings');
});

router.post('/settings/announcements', (req, res) => {
  const title = clean(req.body.title, 120);
  const body = clean(req.body.body, 1000);
  if (title.length < 3 || body.length < 3) {
    req.session.flash = { type: 'error', message: 'Enter a title (3+ characters) and a message (3+ characters).' };
  } else {
    queue.addAnnouncement(req.staff.id, title, body);
    req.session.flash = { type: 'success', message: 'Announcement posted on the Home page.' };
  }
  res.redirect(303, '/staff/settings');
});

router.post('/settings/announcements/:id/delete', (req, res) => {
  const id = posInt(req.params.id);
  const ok = id && queue.deleteAnnouncement(id);
  req.session.flash = { type: ok ? 'success' : 'error', message: ok ? 'Announcement removed.' : 'Announcement not found.' };
  res.redirect(303, '/staff/settings');
});

module.exports = router;
