'use strict';
const express = require('express');
const queue = require('../services/queueService');
const router = express.Router();

router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/queue', (req, res) => res.json(queue.publicQueue()));

router.get('/ticket/:token', (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.token)) return res.status(404).json({ error: 'Not found' });
  const v = queue.ticketView(req.params.token);
  if (!v) return res.status(404).json({ error: 'Not found' });
  const { studentName, studentId, ...safe } = v;   // never expose student details here
  res.json(safe);
});

module.exports = router;
