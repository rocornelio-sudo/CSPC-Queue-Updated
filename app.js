'use strict';
const path = require('path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');

const SQLiteStore = require('./db/sessionStore');
const csrf = require('./middleware/csrf');
const locals = require('./middleware/locals');
const publicRoutes = require('./routes/public');
const apiRoutes = require('./routes/api');
const staffRoutes = require('./routes/staff');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
      'img-src': ["'self'", 'data:'],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'upgrade-insecure-requests': null
    }
  },
  hsts: isProd && process.env.COOKIE_SECURE === 'true'
}));

app.use('/css', express.static(path.join(__dirname, 'public', 'css')));
app.use('/js', express.static(path.join(__dirname, 'public', 'js')));
app.use('/images', express.static(path.join(__dirname, 'public', 'images')));
app.use('/vendor/jquery', express.static(path.join(__dirname, 'node_modules', 'jquery', 'dist')));

app.use(express.urlencoded({ extended: false, limit: '10kb' }));

// Read-only JSON endpoints for live updates (no session, no student details).
app.use('/api', apiRoutes);

app.use(session({
  name: 'cspc.sid',
  secret: process.env.SESSION_SECRET,
  store: new SQLiteStore(),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: 8 * 60 * 60 * 1000
  }
}));
app.use(locals);
app.use(csrf);

app.use('/', publicRoutes);
app.use('/staff', staffRoutes);

app.use((req, res) => {
  res.status(404).render('error', { title: 'Page not found', code: 404, message: 'The page you requested does not exist.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  // Make sure the layout has everything it needs even if the error happened early.
  const d = res.locals;
  if (d.staff === undefined) d.staff = null;
  if (d.flash === undefined) d.flash = null;
  if (!d.csrfToken) d.csrfToken = '';
  if (!d.logoUrl) d.logoUrl = '/images/logo-placeholder.svg';
  if (!d.fmt) d.fmt = require('./utils/time');
  if (!d.icon) d.icon = require('./utils/icons');
  if (!d.site) d.site = { address: 'Nabua, Camarines Sur', phone: '', email: '', hours: '' };
  if (!d.currentPath) d.currentPath = req.path || '/';
  res.status(status).render('error', {
    title: 'Something went wrong',
    code: status,
    message: status >= 500 ? 'An unexpected error occurred. Please try again.' : err.message
  });
});

module.exports = app;
