'use strict';
const crypto = require('crypto');
const db = require('../db/database');
const { todayStr, fmtTime, fmtWait } = require('../utils/time');

const nowIso = () => new Date().toISOString();
const STATUSES = ['waiting', 'serving', 'completed', 'skipped', 'cancelled'];
const MAX_REQUEUES = 2;
const DEFAULT_SERVICE_MIN = 5;

const q = {
  services: db.prepare('SELECT id, code, name, description FROM services WHERE is_active = 1 ORDER BY code'),
  types: db.prepare('SELECT id, service_id, name FROM service_types WHERE is_active = 1 ORDER BY id'),
  serviceById: db.prepare('SELECT id, code, name FROM services WHERE id = ? AND is_active = 1'),
  typeById: db.prepare('SELECT id, name FROM service_types WHERE id = ? AND service_id = ? AND is_active = 1'),
  typeCount: db.prepare('SELECT COUNT(*) AS n FROM service_types WHERE service_id = ? AND is_active = 1'),
  activeDup: db.prepare(
    `SELECT ticket_number FROM tickets
     WHERE queue_date = ? AND student_id = ? AND service_id = ? AND status IN ('waiting','serving')`),
  maxSeq: db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM tickets WHERE queue_date = ? AND service_id = ?'),
  insertTicket: db.prepare(
    `INSERT INTO tickets (public_token, queue_date, service_id, service_type_id, seq, ticket_number, student_name,
                          student_id, status, created_at, queued_at)
     VALUES (@public_token, @queue_date, @service_id, @service_type_id, @seq, @ticket_number, @student_name,
             @student_id, 'waiting', @now, @now)`),
  log: db.prepare(
    `INSERT INTO queue_history (ticket_id, ticket_number, service_id, queue_date, action, staff_id, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
  ticketById: db.prepare('SELECT * FROM tickets WHERE id = ?'),
  ticketByToken: db.prepare(
    `SELECT t.*, s.name AS service_name, s.code AS service_code, ty.name AS type_name
     FROM tickets t JOIN services s ON s.id = t.service_id
     LEFT JOIN service_types ty ON ty.id = t.service_type_id WHERE t.public_token = ?`),
  aheadCount: db.prepare(
    `SELECT COUNT(*) AS n FROM tickets
     WHERE queue_date = ? AND service_id = ? AND status = 'waiting'
       AND (queued_at < ? OR (queued_at = ? AND id < ?))`),
  nowServingFor: db.prepare(
    `SELECT ticket_number FROM tickets WHERE queue_date = ? AND service_id = ? AND status = 'serving'
     ORDER BY called_at DESC`),
  staffServing: db.prepare(
    `SELECT id, ticket_number FROM tickets WHERE queue_date = ? AND served_by = ? AND status = 'serving' LIMIT 1`),
  nextWaiting: db.prepare(
    `SELECT id FROM tickets WHERE queue_date = ? AND service_id = ? AND status = 'waiting'
     ORDER BY queued_at, id LIMIT 1`),
  markServing: db.prepare(
    `UPDATE tickets SET status = 'serving', called_at = ?, served_by = ?, skipped_at = NULL
     WHERE id = ? AND status IN ('waiting','skipped')`),
  markCompleted: db.prepare(`UPDATE tickets SET status = 'completed', completed_at = ? WHERE id = ? AND status = 'serving'`),
  markSkipped: db.prepare(`UPDATE tickets SET status = 'skipped', skipped_at = ? WHERE id = ? AND status = 'serving'`),
  markRequeued: db.prepare(
    `UPDATE tickets SET status = 'waiting', queued_at = ?, called_at = NULL, skipped_at = NULL,
            served_by = NULL, requeue_count = requeue_count + 1
     WHERE id = ? AND status = 'skipped' AND requeue_count < ${MAX_REQUEUES}`),
  stale: db.prepare(
    `SELECT id, ticket_number, service_id, queue_date FROM tickets
     WHERE queue_date < ? AND status IN ('waiting','serving')`),
  autoClose: db.prepare(`UPDATE tickets SET status = 'cancelled' WHERE id = ? AND status IN ('waiting','serving')`),
  avgService: db.prepare(
    `SELECT COUNT(*) AS n, AVG((julianday(completed_at) - julianday(called_at)) * 1440) AS m FROM tickets
     WHERE service_id = ? AND status = 'completed' AND called_at IS NOT NULL AND queue_date >= ?`),
  counters: db.prepare(
    `SELECT COUNT(*) AS n FROM (
       SELECT staff_id AS x FROM queue_history
        WHERE service_id = ? AND queue_date = ? AND staff_id IS NOT NULL AND created_at > ?
       UNION SELECT id FROM staff WHERE service_id = ? AND is_active = 1 AND last_seen_at > ?)`)
};

const fail = (message) => ({ ok: false, message });
function logAction(ticket, action, staffId, note = '') {
  q.log.run(ticket.id, ticket.ticket_number, ticket.service_id, ticket.queue_date, action, staffId || null, note, nowIso());
}

/* ---------- wait-time estimate ---------- */
function avgServiceMinutes(serviceId) {
  const cutoff = todayStr(new Date(Date.now() - 14 * 86400000));
  const r = q.avgService.get(serviceId, cutoff);
  if (!r || r.n < 3 || r.m == null) return DEFAULT_SERVICE_MIN;
  return Math.min(30, Math.max(2, r.m));
}
function activeCounters(serviceId) {
  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const fiveMin = new Date(Date.now() - 300000).toISOString();
  return Math.max(1, q.counters.get(serviceId, todayStr(), hourAgo, serviceId, fiveMin).n);
}
function estimateWait(serviceId, ahead) {
  if (ahead <= 0) return 0;
  return Math.max(1, Math.round((ahead * avgServiceMinutes(serviceId)) / activeCounters(serviceId)));
}
function waitLevel(min) {
  if (min <= 10) return { level: 'green', levelText: 'Smooth' };
  if (min <= 20) return { level: 'yellow', levelText: 'Busy' };
  return { level: 'red', levelText: 'Crowded' };
}

/* ---------- catalog ---------- */
function listServices() {
  const types = q.types.all();
  return q.services.all().map(s => ({ ...s, types: types.filter(t => t.service_id === s.id) }));
}

/* ---------- student side ---------- */
function createTicket({ studentName, studentId, serviceId, typeId }) {
  const service = q.serviceById.get(serviceId);
  if (!service) return fail('The selected department is not available.');
  let type = null;
  if (q.typeCount.get(serviceId).n > 0) {
    type = typeId ? q.typeById.get(typeId, serviceId) : null;
    if (!type) return fail('Select the specific service you need.');
  }
  const date = todayStr();

  const run = db.transaction(() => {
    const dup = q.activeDup.get(date, studentId, serviceId);
    if (dup) return { duplicate: dup.ticket_number };
    const seq = q.maxSeq.get(date, serviceId).m + 1;
    const ticket_number = `${service.code}-${String(seq).padStart(2, '0')}`;
    const public_token = crypto.randomBytes(12).toString('hex');
    const info = q.insertTicket.run({
      public_token, queue_date: date, service_id: serviceId, service_type_id: type ? type.id : null,
      seq, ticket_number, student_name: studentName, student_id: studentId, now: nowIso()
    });
    logAction({ id: info.lastInsertRowid, ticket_number, service_id: serviceId, queue_date: date }, 'created', null, type ? type.name : '');
    return { token: public_token };
  });

  try {
    const r = run.immediate();
    if (r.duplicate) {
      return fail(`You already have an active ticket (${r.duplicate}) for ${service.name} today. Wait for it to be served before requesting another.`);
    }
    return { ok: true, token: r.token };
  } catch (err) {
    if (err && String(err.code).startsWith('SQLITE_CONSTRAINT')) return fail('Your request conflicted with another one. Please try again.');
    throw err;
  }
}

const STATUS_TEXT = { waiting: 'Waiting', serving: 'Now serving', completed: 'Completed', skipped: 'Skipped', cancelled: 'Closed' };

function ticketView(token) {
  const t = q.ticketByToken.get(token);
  if (!t) return null;
  let position = null, ahead = null, estWait = null;
  if (t.status === 'waiting') {
    ahead = q.aheadCount.get(t.queue_date, t.service_id, t.queued_at, t.queued_at, t.id).n;
    position = ahead + 1;
    estWait = estimateWait(t.service_id, ahead);
  }
  const serving = q.nowServingFor.all(t.queue_date, t.service_id).map(r => r.ticket_number);
  const messages = {
    waiting: ahead === 0 ? 'You are next. Please stay near the counter.' : `${ahead} ${ahead === 1 ? 'person is' : 'people are'} ahead of you.`,
    serving: 'It is your turn. Please proceed to the counter now.',
    completed: 'Your transaction is complete. Thank you.',
    skipped: 'You were not present when called. Please see the staff at the counter to be re-queued.',
    cancelled: 'This ticket was closed at the end of its queue day.'
  };
  return {
    token: t.public_token, ticketNumber: t.ticket_number, serviceName: t.service_name, serviceCode: t.service_code,
    typeName: t.type_name || '', queueDate: t.queue_date, status: t.status, statusLabel: STATUS_TEXT[t.status],
    active: t.status === 'waiting' || t.status === 'serving',
    position, ahead, estWait, estLabel: estWait === null ? '—' : fmtWait(estWait),
    message: messages[t.status], nowServing: serving, createdAt: t.created_at,
    studentName: t.student_name, studentId: t.student_id
  };
}

function findTicketToken(ticketNumber, studentId) {
  const r = db.prepare('SELECT public_token FROM tickets WHERE queue_date = ? AND ticket_number = ? AND student_id = ?')
    .get(todayStr(), ticketNumber, studentId);
  return r ? r.public_token : null;
}

function publicQueue() {
  const date = todayStr();
  const services = q.services.all();
  const rows = db.prepare(
    `SELECT service_id, ticket_number, status FROM tickets
     WHERE queue_date = ? AND status IN ('waiting','serving')
     ORDER BY CASE status WHEN 'serving' THEN 0 ELSE 1 END, queued_at, id`).all(date);
  const done = db.prepare(`SELECT service_id, COUNT(*) AS n FROM tickets WHERE queue_date = ? AND status = 'completed' GROUP BY service_id`).all(date);
  const maxes = db.prepare('SELECT service_id, MAX(seq) AS m FROM tickets WHERE queue_date = ? GROUP BY service_id').all(date);
  const list = services.map(s => {
    const waiting = rows.filter(r => r.service_id === s.id && r.status === 'waiting').map(r => r.ticket_number);
    const est = estimateWait(s.id, waiting.length);
    const m = (maxes.find(x => x.service_id === s.id) || { m: 0 }).m;
    return {
      id: s.id, code: s.code, name: s.name,
      serving: rows.filter(r => r.service_id === s.id && r.status === 'serving').map(r => r.ticket_number),
      waiting, completed: (done.find(d => d.service_id === s.id) || { n: 0 }).n,
      nextNumber: `${s.code}-${String(m + 1).padStart(2, '0')}`,
      estWait: est, estLabel: fmtWait(est), ...waitLevel(est)
    };
  });
  return {
    date, updatedAt: nowIso(), services: list,
    upcoming: list.flatMap(s => s.waiting.slice(0, 3)),
    totals: {
      waiting: list.reduce((a, s) => a + s.waiting.length, 0),
      serving: list.reduce((a, s) => a + s.serving.length, 0),
      completed: list.reduce((a, s) => a + s.completed, 0)
    }
  };
}

/* ---------- staff actions (each is one atomic transaction) ---------- */
function callNext(staffId, serviceId) {
  const date = todayStr();
  if (!q.serviceById.get(serviceId)) return fail('Unknown department.');
  const tx = db.transaction(() => {
    const current = q.staffServing.get(date, staffId);
    if (current) return fail(`Finish or skip ${current.ticket_number} before calling the next ticket.`);
    const next = q.nextWaiting.get(date, serviceId);
    if (!next) return fail('No tickets are waiting for this department.');
    if (q.markServing.run(nowIso(), staffId, next.id).changes !== 1) return fail('That ticket was just updated. Try again.');
    const t = q.ticketById.get(next.id);
    logAction(t, 'called', staffId);
    return { ok: true, message: `Now serving ${t.ticket_number}.` };
  });
  return tx.immediate();
}
function transition(staffId, ticketId, { stmt, action, note, okMsg }) {
  const tx = db.transaction(() => {
    const t = q.ticketById.get(ticketId);
    if (!t) return fail('Ticket not found.');
    if (t.queue_date !== todayStr()) return fail('Only today’s tickets can be changed.');
    if (stmt.run(nowIso(), ticketId).changes !== 1) return fail(`${t.ticket_number} is no longer being served.`);
    logAction(t, action, staffId, note);
    return { ok: true, message: okMsg(t) };
  });
  return tx.immediate();
}
const complete = (staffId, id) => transition(staffId, id, { stmt: q.markCompleted, action: 'completed', note: '', okMsg: t => `${t.ticket_number} marked as completed.` });
const skip = (staffId, id) => transition(staffId, id, { stmt: q.markSkipped, action: 'skipped', note: 'Student not present', okMsg: t => `${t.ticket_number} skipped. Re-queue or recall it from the Skipped list.` });

function requeue(staffId, ticketId) {
  const tx = db.transaction(() => {
    const t = q.ticketById.get(ticketId);
    if (!t) return fail('Ticket not found.');
    if (t.queue_date !== todayStr()) return fail('Only today’s tickets can be changed.');
    if (t.status !== 'skipped') return fail(`${t.ticket_number} is not in the skipped list.`);
    if (t.requeue_count >= MAX_REQUEUES) return fail(`${t.ticket_number} has already been re-queued ${MAX_REQUEUES} times. The student must request a new ticket.`);
    if (q.markRequeued.run(nowIso(), ticketId).changes !== 1) return fail('That ticket was just updated. Try again.');
    logAction(t, 'requeued', staffId, 'Moved to the end of the waiting line');
    return { ok: true, message: `${t.ticket_number} moved to the end of the waiting line.` };
  });
  return tx.immediate();
}
function recall(staffId, ticketId) {
  const tx = db.transaction(() => {
    const t = q.ticketById.get(ticketId);
    if (!t) return fail('Ticket not found.');
    const date = todayStr();
    if (t.queue_date !== date) return fail('Only today’s tickets can be changed.');
    if (t.status !== 'skipped') return fail(`${t.ticket_number} is not in the skipped list.`);
    const current = q.staffServing.get(date, staffId);
    if (current) return fail(`Finish or skip ${current.ticket_number} before recalling another ticket.`);
    if (q.markServing.run(nowIso(), staffId, ticketId).changes !== 1) return fail('That ticket was just updated. Try again.');
    logAction(t, 'recalled', staffId, 'Student arrived after being skipped');
    return { ok: true, message: `Recalled ${t.ticket_number}. It is now being served.` };
  });
  return tx.immediate();
}
function closeStaleTickets() {
  const tx = db.transaction(() => {
    const rows = q.stale.all(todayStr());
    for (const r of rows) if (q.autoClose.run(r.id).changes === 1) logAction(r, 'auto_closed', null, 'Closed at end of queue day');
    return rows.length;
  });
  return tx.immediate();
}

/* ---------- staff reads ---------- */
function getQueue({ date, serviceId }) {
  const params = [date];
  let where = 't.queue_date = ?';
  if (serviceId) { where += ' AND t.service_id = ?'; params.push(serviceId); }
  const rows = db.prepare(
    `SELECT t.*, s.name AS service_name, s.code AS service_code, ty.name AS type_name, st.full_name AS staff_name
     FROM tickets t JOIN services s ON s.id = t.service_id
     LEFT JOIN service_types ty ON ty.id = t.service_type_id
     LEFT JOIN staff st ON st.id = t.served_by
     WHERE ${where} ORDER BY t.queued_at, t.id`).all(...params);
  const by = (s) => rows.filter(r => r.status === s);
  return {
    serving: by('serving'), waiting: by('waiting'), skipped: by('skipped'),
    completed: by('completed').sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || '')),
    cancelled: by('cancelled')
  };
}

function getStats({ from, to, serviceId }) {
  const params = [from, to];
  let where = 'queue_date BETWEEN ? AND ?';
  if (serviceId) { where += ' AND service_id = ?'; params.push(serviceId); }
  const totals = db.prepare(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(status='waiting'),0) AS waiting, COALESCE(SUM(status='serving'),0) AS serving,
            COALESCE(SUM(status='completed'),0) AS completed, COALESCE(SUM(status='skipped'),0) AS skipped,
            COALESCE(SUM(status='cancelled'),0) AS cancelled,
            AVG(CASE WHEN called_at IS NOT NULL THEN (julianday(called_at) - julianday(created_at)) * 1440 END) AS avg_wait,
            AVG(CASE WHEN status='completed' AND called_at IS NOT NULL
                     THEN (julianday(completed_at) - julianday(called_at)) * 1440 END) AS avg_service
     FROM tickets WHERE ${where}`).get(...params);
  const perService = db.prepare(
    `SELECT s.id, s.name, s.code, COUNT(t.id) AS total,
            COALESCE(SUM(t.status='waiting'),0) AS waiting, COALESCE(SUM(t.status='serving'),0) AS serving,
            COALESCE(SUM(t.status='completed'),0) AS completed, COALESCE(SUM(t.status='skipped'),0) AS skipped
     FROM services s LEFT JOIN tickets t ON t.service_id = s.id AND t.queue_date BETWEEN ? AND ?
     WHERE s.is_active = 1 ${serviceId ? 'AND s.id = ?' : ''}
     GROUP BY s.id ORDER BY s.code`).all(...(serviceId ? [from, to, serviceId] : [from, to]));
  return { totals, perService };
}

const escapeLike = (s) => s.replace(/[\\%_]/g, m => '\\' + m);

function getHistory({ from, to, serviceId, status, search, page, pageSize = 25 }) {
  const params = [from, to];
  let where = 't.queue_date BETWEEN ? AND ?';
  if (serviceId) { where += ' AND t.service_id = ?'; params.push(serviceId); }
  if (status && STATUSES.includes(status)) { where += ' AND t.status = ?'; params.push(status); }
  if (search) {
    where += " AND (t.ticket_number LIKE ? ESCAPE '\\' OR t.student_id LIKE ? ESCAPE '\\' OR t.student_name LIKE ? ESCAPE '\\')";
    const like = `%${escapeLike(search)}%`;
    params.push(like, like, like);
  }
  const total = db.prepare(`SELECT COUNT(*) AS n FROM tickets t WHERE ${where}`).get(...params).n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(page || 1, 1), pages);
  const rows = db.prepare(
    `SELECT t.*, s.name AS service_name, ty.name AS type_name, st.full_name AS staff_name
     FROM tickets t JOIN services s ON s.id = t.service_id
     LEFT JOIN service_types ty ON ty.id = t.service_type_id
     LEFT JOIN staff st ON st.id = t.served_by
     WHERE ${where} ORDER BY t.queue_date DESC, t.id DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (current - 1) * pageSize);
  return { rows, total, pages, page: current };
}

function getActivityLog({ from, to, serviceId, page, pageSize = 30 }) {
  const params = [from, to];
  let where = 'h.queue_date BETWEEN ? AND ?';
  if (serviceId) { where += ' AND h.service_id = ?'; params.push(serviceId); }
  const total = db.prepare(`SELECT COUNT(*) AS n FROM queue_history h WHERE ${where}`).get(...params).n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(page || 1, 1), pages);
  const rows = db.prepare(
    `SELECT h.*, s.name AS service_name, st.full_name AS staff_name
     FROM queue_history h JOIN services s ON s.id = h.service_id
     LEFT JOIN staff st ON st.id = h.staff_id
     WHERE ${where} ORDER BY h.id DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (current - 1) * pageSize);
  return { rows, total, pages, page: current };
}

function getStaffCurrent(staffId) {
  return db.prepare(
    `SELECT t.*, s.name AS service_name, ty.name AS type_name FROM tickets t
     JOIN services s ON s.id = t.service_id LEFT JOIN service_types ty ON ty.id = t.service_type_id
     WHERE t.queue_date = ? AND t.served_by = ? AND t.status = 'serving' LIMIT 1`).get(todayStr(), staffId);
}

const VERB = { created: 'issued', called: 'called', completed: 'completed', skipped: 'skipped', requeued: 're-queued', recalled: 'recalled', auto_closed: 'closed' };

/* Everything the staff dashboard shows; also served as JSON for live refresh. */
function getDashboard(staffId) {
  const date = todayStr();
  const fiveMin = new Date(Date.now() - 300000).toISOString();
  const waiting = db.prepare(`SELECT service_id, COUNT(*) AS n FROM tickets WHERE queue_date = ? AND status = 'waiting' GROUP BY service_id`).all(date);
  const done = db.prepare(`SELECT service_id, COUNT(*) AS n FROM tickets WHERE queue_date = ? AND status = 'completed' GROUP BY service_id`).all(date);
  const avg = db.prepare(
    `SELECT AVG((julianday(called_at) - julianday(created_at)) * 1440) AS m FROM tickets
     WHERE queue_date = ? AND called_at IS NOT NULL`).get(date).m;
  const online = db.prepare('SELECT COUNT(*) AS n FROM staff WHERE is_active = 1 AND last_seen_at > ?').get(fiveMin).n;
  const services = q.services.all().map(s => {
    const w = (waiting.find(x => x.service_id === s.id) || { n: 0 }).n;
    const est = estimateWait(s.id, w);
    return { id: s.id, code: s.code, name: s.name, waiting: w,
      completed: (done.find(x => x.service_id === s.id) || { n: 0 }).n, estWait: est, ...waitLevel(est) };
  });
  const feed = db.prepare(
    `SELECT h.ticket_number, h.action, h.created_at, s.name AS service_name, st.full_name AS staff_name
     FROM queue_history h JOIN services s ON s.id = h.service_id LEFT JOIN staff st ON st.id = h.staff_id
     WHERE h.queue_date = ? ORDER BY h.id DESC LIMIT 8`).all(date)
    .map(r => ({ title: `${r.ticket_number} ${VERB[r.action]}`, by: r.staff_name || '', service: r.service_name, time: fmtTime(r.created_at) }));
  const cur = getStaffCurrent(staffId);
  return {
    current: cur ? {
      id: cur.id, ticketNumber: cur.ticket_number, studentName: cur.student_name, studentId: cur.student_id,
      service: cur.service_name, type: cur.type_name || '', calledAt: Date.parse(cur.called_at)
    } : null,
    summary: { totalWaiting: waiting.reduce((a, b) => a + b.n, 0), avgWait: avg == null ? null : Math.round(avg), online },
    services, feed
  };
}

/* ---------- announcements ---------- */
const listAnnouncements = (limit = 5) => db.prepare('SELECT id, title, body, created_at FROM announcements ORDER BY id DESC LIMIT ?').all(limit);
function addAnnouncement(staffId, title, body) {
  db.prepare('INSERT INTO announcements (title, body, created_by) VALUES (?, ?, ?)').run(title, body, staffId);
}
const deleteAnnouncement = (id) => db.prepare('DELETE FROM announcements WHERE id = ?').run(id).changes === 1;

module.exports = {
  MAX_REQUEUES, STATUSES, listServices, createTicket, ticketView, findTicketToken, publicQueue,
  callNext, complete, skip, requeue, recall, closeStaleTickets,
  getQueue, getStats, getHistory, getActivityLog, getStaffCurrent, getDashboard,
  listAnnouncements, addAnnouncement, deleteAnnouncement
};
