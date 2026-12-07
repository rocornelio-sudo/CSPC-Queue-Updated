'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const queue = require('../services/queueService');
const { validateTicketInput, maskId, clean } = require('../utils/validate');
const { qrInline, ticketSvg } = require('../utils/qr');

const router = express.Router();

const limiter = (max, message) => rateLimit({
  windowMs: 10 * 60 * 1000, limit: max, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).render('error', { title: 'Too many requests', code: 429, message })
});
const ticketLimiter = limiter(40, 'Too many ticket requests from this connection. Please wait a few minutes and try again.');
const lookupLimiter = limiter(30, 'Too many lookups from this connection. Please wait a few minutes and try again.');

const TOKEN = /^[a-f0-9]{24}$/;
const baseUrl = (req) => `${req.protocol}://${req.get('host')}`;

router.get('/', (req, res) => {
  res.render('home', { title: 'Home', services: queue.listServices(), snapshot: queue.publicQueue(), announcements: queue.listAnnouncements(3) });
});

router.get('/services', (req, res) => {
  res.render('services', { title: 'Services', services: queue.listServices(), snapshot: queue.publicQueue() });
});

function formPage(req, res, extra = {}) {
  const services = queue.listServices();
  const wanted = Number.parseInt(req.query.service, 10);
  const wantedType = Number.parseInt(req.query.type, 10);
  res.render('get-ticket', {
    title: 'Get a Ticket', services, snapshot: queue.publicQueue(), errors: {}, formError: null,
    values: { student_name: '', student_id: '', service_id: wanted || services[0].id, type_id: wantedType || '' },
    ...extra
  });
}
router.get('/ticket/new', (req, res) => formPage(req, res));

router.post('/ticket', ticketLimiter, (req, res) => {
  const { errors, values } = validateTicketInput(req.body);
  if (Object.keys(errors).length) { res.status(400); return formPage(req, res, { errors, values }); }
  const result = queue.createTicket({
    studentName: values.student_name, studentId: values.student_id, serviceId: values.service_id, typeId: values.type_id
  });
  if (!result.ok) { res.status(409); return formPage(req, res, { values, formError: result.message }); }
  res.redirect(303, `/ticket/${result.token}`);
});

router.get('/ticket/:token', (req, res, next) => {
  if (!TOKEN.test(req.params.token)) return next();
  const ticket = queue.ticketView(req.params.token);
  if (!ticket) return next();
  res.set('Cache-Control', 'no-store');
  res.render('ticket', {
    title: `Ticket ${ticket.ticketNumber}`, ticket, maskedId: maskId(ticket.studentId),
    qr: qrInline(`${baseUrl(req)}/ticket/${ticket.token}`)
  });
});

router.get('/ticket/:token/qr.svg', (req, res, next) => {
  if (!TOKEN.test(req.params.token)) return next();
  const ticket = queue.ticketView(req.params.token);
  if (!ticket) return next();
  const svg = ticketSvg(ticket, `${baseUrl(req)}/ticket/${ticket.token}`);
  if (!svg) return res.status(503).type('text').send('QR support is not installed. Run "npm install".');
  res.set('Content-Type', 'image/svg+xml; charset=utf-8').set('Cache-Control', 'no-store').send(svg);
});

router.get('/queue', (req, res) => res.render('live-queue', { title: 'Live Queue', snapshot: queue.publicQueue() }));

// Full-screen board for a TV / monitor in the waiting area.
router.get('/display', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.render('display', {
    title: 'Queue Display', snapshot: queue.publicQueue(), announcements: queue.listAnnouncements(1),
    ticketUrl: `${baseUrl(req)}/ticket/new`, qr: qrInline(`${baseUrl(req)}/ticket/new`, 'QR code to get a ticket')
  });
});

router.get('/status', (req, res) => res.render('status', { title: 'My Status', error: null, values: { ticket_number: '', student_id: '' } }));
router.post('/status', lookupLimiter, (req, res) => {
  const ticketNumber = clean(req.body.ticket_number, 10).toUpperCase();
  const studentId = clean(req.body.student_id, 20).toUpperCase();
  const values = { ticket_number: ticketNumber, student_id: studentId };
  const token = /^[A-Z]{1,3}-\d{2,5}$/.test(ticketNumber) && studentId ? queue.findTicketToken(ticketNumber, studentId) : null;
  if (!token) {
    return res.status(404).render('status', { title: 'My Status', values, error: 'No ticket from today matches that ticket code and student ID.' });
  }
  res.redirect(303, `/ticket/${token}`);
});

router.get('/faq', (req, res) => res.render('faq', { title: 'FAQ' }));
router.get('/contact', (req, res) => res.render('contact', { title: 'Contact' }));

module.exports = router;
