'use strict';
const fs = require('fs');
const path = require('path');
const t = require('../utils/time');
const icon = require('../utils/icons');
const { getStaff } = require('./auth');

const imgDir = path.join(__dirname, '..', 'public', 'images');

module.exports = function locals(req, res, next) {
  let logo = '/images/logo-placeholder.svg';
  for (const f of ['logo.png', 'logo.jpg', 'logo.webp', 'logo.svg']) {
    if (fs.existsSync(path.join(imgDir, f))) { logo = '/images/' + f; break; }
  }
  res.locals.logoUrl = logo;
  res.locals.fmt = t;
  res.locals.icon = icon;
  res.locals.currentPath = req.path;
  res.locals.site = {
    address: process.env.CONTACT_ADDRESS || 'Nabua, Camarines Sur',
    phone: process.env.CONTACT_PHONE || '',
    email: process.env.CONTACT_EMAIL || '',
    hours: process.env.OFFICE_HOURS || ''
  };
  const sid = req.session && req.session.staffId;
  res.locals.staff = sid ? (getStaff.get(sid) || null) : null;
  res.locals.flash = null;
  if (req.session && req.session.flash) { res.locals.flash = req.session.flash; delete req.session.flash; }
  next();
};
