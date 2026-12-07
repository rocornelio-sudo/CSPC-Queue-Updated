'use strict';

function clean(value, max = 200) {
  if (typeof value !== 'string') return '';
  // strip control characters, collapse whitespace
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function validateTicketInput(body) {
  const errors = {};
  const name = clean(body.student_name, 80);
  const studentId = clean(body.student_id, 20).toUpperCase();
  const serviceId = Number.parseInt(body.service_id, 10);
  const typeId = Number.parseInt(body.type_id, 10);

  if (!/^\p{L}[\p{L}\p{M}.'’ -]{1,79}$/u.test(name)) {
    errors.student_name = 'Enter your full name (2–80 letters; spaces, periods, hyphens, and apostrophes are allowed).';
  }
  if (!/^[A-Z0-9][A-Z0-9-]{3,19}$/.test(studentId)) {
    errors.student_id = 'Enter a valid student ID (4–20 letters, numbers, or hyphens).';
  }
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    errors.service_id = 'Choose a department.';
  } else if (!Number.isInteger(typeId) || typeId <= 0) {
    errors.type_id = 'Select the specific service you need.';
  }
  return { errors, values: { student_name: name, student_id: studentId, service_id: serviceId || '', type_id: typeId || '' } };
}

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return s;
}

function posInt(v) {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function maskId(id) {
  if (!id) return '';
  return id.length <= 4 ? '*'.repeat(id.length) : '*'.repeat(id.length - 3) + id.slice(-3);
}

module.exports = { clean, validateTicketInput, validDate, posInt, maskId };
