'use strict';
require('dotenv').config();

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('\nSESSION_SECRET is missing or too short (needs 32+ characters).');
  console.error('Run "npm run setup" to generate .env and create the first staff account.\n');
  process.exit(1);
}

const app = require('./app');
const queue = require('./services/queueService');

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';

queue.closeStaleTickets();
setInterval(() => {
  try { queue.closeStaleTickets(); } catch (e) { console.error('Cleanup failed:', e.message); }
}, 60 * 1000).unref();

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

app.listen(PORT, HOST, () => {
  console.log(`CSPC Queue System running at http://${HOST}:${PORT}`);
});
