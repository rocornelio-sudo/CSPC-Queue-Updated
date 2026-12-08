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


// Download a lightweight, self-contained PDF ticket (no external PDF package required).
router.get('/ticket/:token/download.pdf', (req, res, next) => {
  if (!TOKEN.test(req.params.token)) return next();
  const ticket = queue.ticketView(req.params.token);
  if (!ticket) return next();

  const cleanText = (value) => String(value == null ? '' : value)
    .normalize('NFKD').replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const rows = [
    ['CSPC STUDENT QUEUEING SYSTEM', 18, true],
    ['YOUR QUEUE TICKET', 12, true],
    ['Ticket Code: ' + ticket.ticketNumber, 16, true],
    ['Status: ' + ticket.statusLabel, 11, false],
    ['Service: ' + ticket.serviceName + (ticket.typeName ? ' - ' + ticket.typeName : ''), 11, false],
    ['Date: ' + ticket.queueDate, 11, false],
    ['Student: ' + ticket.studentName, 11, false],
    ['Student ID: ' + maskId(ticket.studentId), 11, false],
    ['Estimated Wait: ' + (ticket.status === 'waiting' ? ticket.estLabel : 'Not applicable'), 11, false],
    ['People Ahead: ' + (ticket.ahead == null ? '-' : ticket.ahead), 11, false],
    ['Now Serving: ' + (ticket.nowServing.length ? ticket.nowServing.join(', ') : 'None yet'), 11, false],
    ['', 10, false],
    [ticket.message, 10, false],
    ['Keep this ticket and present it when your number is called.', 9, false],
    ['Ticket page: ' + baseUrl(req) + '/ticket/' + ticket.token, 8, false]
  ];

  let y = 750;
  const commands = ['0.08 0.18 0.34 rg 40 790 515 3 re f', '0 0 0 rg'];
  rows.forEach(([value, size, bold], index) => {
    if (index === 2) {
      commands.push('0.92 0.96 1 rg 40 630 515 70 re f', '0 0 0 rg');
      y = 675;
    }
    const font = bold ? 'F2' : 'F1';
    commands.push('BT /' + font + ' ' + size + ' Tf 50 ' + y + ' Td (' + cleanText(value) + ') Tj ET');
    y -= index === 2 ? 30 : (index === 0 ? 34 : 27);
  });
  commands.push('0.08 0.18 0.34 RG 40 40 515 2 re S');
  const stream = commands.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Length ' + Buffer.byteLength(stream, 'latin1') + ' >>\nstream\n' + stream + '\nendstream'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n';
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  const filename = 'CSPC-' + ticket.ticketNumber.replace(/[^A-Za-z0-9_-]/g, '') + '-Ticket.pdf';
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="' + filename + '"',
    'Content-Length': Buffer.byteLength(pdf, 'latin1'),
    'Cache-Control': 'no-store'
  });
  res.send(Buffer.from(pdf, 'latin1'));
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
