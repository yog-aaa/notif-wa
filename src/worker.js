const { db } = require('./db');
const { client, state } = require('./whatsapp');

const delays = [60, 300, 900];
let running = false;
let lockConnection;
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function record(id, attempt, outcome, detail) {
  await db.execute('INSERT INTO delivery_attempts (recipient_id, attempt_number, outcome, detail) VALUES (?, ?, ?, ?)', [id, attempt, outcome, String(detail || '').slice(0, 255)]);
}
async function processOne(row) {
  // Only lookup failures are safe to retry. sendMessage errors may be ambiguous.
  const attempt = row.attempts + 1;
  await db.execute("UPDATE recipients SET status = 'sending', attempts = ? WHERE id = ? AND status = 'queued'", [attempt, row.id]);
  let registered;
  try { registered = await client.isRegisteredUser(`${row.phone}@c.us`); }
  catch (error) {
    if (!state.ready) {
      await db.execute("UPDATE recipients SET status = 'queued', attempts = attempts - 1 WHERE id = ?", [row.id]);
      return;
    }
    const next = delays[attempt - 1];
    if (next) {
      await db.execute("UPDATE recipients SET status = 'queued', reason_code = 'lookup_error', reason_detail = ?, next_attempt_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND) WHERE id = ?", [error.message.slice(0, 255), next, row.id]);
    } else {
      await db.execute("UPDATE recipients SET status = 'failed', reason_code = 'lookup_error', reason_detail = ? WHERE id = ?", [error.message.slice(0, 255), row.id]);
    }
    await record(row.id, attempt, 'lookup_error', error.message);
    return;
  }
  if (!registered) {
    await db.execute("UPDATE recipients SET status = 'failed', reason_code = 'not_registered', reason_detail = 'Nomor tidak terdaftar di WhatsApp' WHERE id = ?", [row.id]);
    await record(row.id, attempt, 'not_registered');
    return;
  }
  if (!state.ready) {
    await db.execute("UPDATE recipients SET status = 'queued', attempts = attempts - 1 WHERE id = ?", [row.id]);
    return;
  }
  try {
    const sent = await client.sendMessage(`${row.phone}@c.us`, row.message);
    await db.execute("UPDATE recipients SET status = 'sent', reason_code = NULL, reason_detail = NULL, wa_message_id = ? WHERE id = ?", [sent.id?._serialized || null, row.id]);
    await record(row.id, attempt, 'sent');
  } catch (error) {
    await db.execute("UPDATE recipients SET status = 'needs_review', reason_code = 'send_uncertain', reason_detail = ? WHERE id = ?", [error.message.slice(0, 255), row.id]);
    await record(row.id, attempt, 'send_uncertain', error.message);
  }
  await sleep(1000);
}
async function startWorker() {
  // MySQL advisory lock remains held by this dedicated connection for the process lifetime.
  if (running) return;
  lockConnection = await db.getConnection();
  const [locks] = await lockConnection.query("SELECT GET_LOCK('wa-notifications-single-worker', 0) AS acquired");
  if (locks[0].acquired !== 1) { lockConnection.release(); throw new Error('Worker WhatsApp lain sudah aktif'); }
  running = true;
  await db.execute("UPDATE recipients SET status = 'needs_review', reason_code = 'interrupted_send', reason_detail = 'Proses berhenti saat pengiriman; hasil perlu diperiksa' WHERE status = 'sending'");
  void runLoop();
}
async function runLoop() {
  // One worker and one WhatsApp session preserve send order for this deployment.
  while (running) {
    try {
      if (!state.ready) { await sleep(2000); continue; }
      const [rows] = await db.execute("SELECT id, phone, message, attempts FROM recipients WHERE status = 'queued' AND (next_attempt_at IS NULL OR next_attempt_at <= UTC_TIMESTAMP()) ORDER BY id LIMIT 1");
      if (rows.length) await processOne(rows[0]); else await sleep(1500);
    } catch (error) { console.error('Worker error:', error); await sleep(3000); }
  }
}
module.exports = { startWorker };
