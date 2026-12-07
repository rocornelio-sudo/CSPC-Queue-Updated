'use strict';
const TZ = process.env.TZ_NAME || 'Asia/Manila';

function todayStr(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(date);
}
function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-PH', {
    timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true
  });
}
function fmtDate(ymd) {
  if (!ymd) return '—';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-PH', {
    timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric'
  });
}
function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-PH', {
    timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true
  });
}
function fmtMinutes(n) {
  if (n === null || n === undefined) return '—';
  return n < 1 ? '< 1 min' : `${Math.round(n)} min`;
}
module.exports = { TZ, todayStr, fmtTime, fmtDate, fmtDateTime, fmtMinutes };

// Wait-time labels
function fmtWait(n) {
  if (n === null || n === undefined) return '—';
  return n <= 0 ? 'No wait' : `${n} min${n === 1 ? '' : 's'}`;
}
module.exports.fmtWait = fmtWait;
