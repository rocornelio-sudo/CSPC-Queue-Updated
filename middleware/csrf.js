'use strict';
const crypto = require('crypto');

// Synchronizer-token CSRF protection tied to the server-side session.
module.exports = function csrf(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;

  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token') || '';
  const a = Buffer.from(String(sent));
  const b = Buffer.from(req.session.csrfToken);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();

  const err = new Error('Invalid or missing security token. Please go back, refresh the page, and try again.');
  err.status = 403;
  next(err);
};
