'use strict';
const db = require('../db/database');
const getStaff = db.prepare(
  `SELECT st.id, st.username, st.full_name, st.service_id, s.name AS service_name
   FROM staff st LEFT JOIN services s ON s.id = st.service_id WHERE st.id = ? AND st.is_active = 1`);
const touch = db.prepare('UPDATE staff SET last_seen_at = ? WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at < ?)');

function requireStaff(req, res, next) {
  const id = req.session && req.session.staffId;
  const staff = id ? getStaff.get(id) : null;
  if (!staff) {
    if (req.session) { delete req.session.staffId; req.session.flash = { type: 'error', message: 'Please log in to continue.' }; }
    return res.redirect('/staff/login');
  }
  const now = new Date();
  touch.run(now.toISOString(), id, new Date(now - 30000).toISOString());   // "online" heartbeat
  req.staff = staff;
  res.locals.staff = staff;
  res.set('Cache-Control', 'no-store');
  next();
}
module.exports = { requireStaff, getStaff };
