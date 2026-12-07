'use strict';
// QR code + printable/downloadable ticket as SVG. Uses the "qrcode" package for the QR matrix.
let QR = null;
try { QR = require('qrcode'); } catch (e) { QR = null; }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function matrix(text) {
  if (!QR) return null;
  const qr = QR.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size, d = qr.modules.data;
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (d[r * n + c]) path += `M${c} ${r}h1v1h-1z`;
  return { n, path };
}

function qrInline(text, label = 'QR code for your ticket') {
  const m = matrix(text);
  if (!m) return '';
  return `<svg class="qr" viewBox="-2 -2 ${m.n + 4} ${m.n + 4}" shape-rendering="crispEdges" role="img" aria-label="${esc(label)}"><rect x="-2" y="-2" width="${m.n + 4}" height="${m.n + 4}" fill="#fff"/><path d="${m.path}" fill="#0f2547"/></svg>`;
}

function ticketSvg(t, url) {
  const m = matrix(url);
  if (!m) return null;
  const size = 240, scale = size / (m.n + 4);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="360" height="520" viewBox="0 0 360 520" font-family="Segoe UI, Arial, sans-serif">
<rect width="360" height="520" fill="#ffffff"/>
<rect x="0" y="0" width="360" height="12" fill="#0b2a5b"/>
<text x="180" y="52" text-anchor="middle" font-size="15" font-weight="700" fill="#0b2a5b">Camarines Sur Polytechnic Colleges</text>
<text x="180" y="72" text-anchor="middle" font-size="12" fill="#52627d">Student Queueing System</text>
<text x="180" y="150" text-anchor="middle" font-size="64" font-weight="800" fill="#0b2a5b">${esc(t.ticketNumber)}</text>
<text x="180" y="182" text-anchor="middle" font-size="16" font-weight="600" fill="#0f1f3d">${esc(t.serviceName)}${t.typeName ? ' - ' + esc(t.typeName) : ''}</text>
<text x="180" y="204" text-anchor="middle" font-size="12" fill="#52627d">${esc(t.queueDate)}</text>
<line x1="24" y1="224" x2="336" y2="224" stroke="#8e9bb5" stroke-dasharray="6 5"/>
<g transform="translate(60 244) scale(${scale})"><rect width="${m.n + 4}" height="${m.n + 4}" fill="#fff"/><path transform="translate(2 2)" d="${m.path}" fill="#0f2547"/></g>
<text x="180" y="508" text-anchor="middle" font-size="12" fill="#52627d">Scan to check your queue status</text>
</svg>`;
}
module.exports = { qrInline, ticketSvg };
