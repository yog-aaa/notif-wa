const crypto = require('crypto');
const { db, transaction } = require('./db');

function bad(message) { const error = new Error(message); error.status = 400; return error; }
/** Normalize Indonesian local numbers while rejecting unexpected characters. */
function normalizePhone(value) {
  if (typeof value !== 'string' || !/^\+?[0-9\s().-]+$/.test(value)) throw bad('Format nomor tidak valid');
  let phone = value.replace(/\D/g, '');
  if (phone.startsWith('0')) phone = '62' + phone.slice(1);
  if (!/^\d{10,15}$/.test(phone)) throw bad('Format nomor tidak valid');
  return phone;
}
function render(template, shared, recipient) {
  // Application owns the template; recipient fields override shared fields.
  const values = { ...shared, ...recipient };
  const output = template.replace(/{{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*}}/g, (_, key) => {
    if (typeof values[key] !== 'string' && typeof values[key] !== 'number') throw bad(`Placeholder ${key} tidak tersedia`);
    return String(values[key]);
  });
  if (output.includes('{{') || output.includes('}}')) throw bad('Format placeholder tidak valid');
  if (!output.trim() || output.length > 4096) throw bad('Panjang pesan tidak valid');
  return output;
}
function prepare(body, single) {
  // Validate the whole batch before the transaction; partial acceptance is not allowed.
  const requestId = String(body?.request_id || '');
  if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(requestId)) throw bad('request_id wajib diisi');
  const template = single ? body.message : body.template;
  const recipients = single ? [{ phone: body.phone }] : body.recipients;
  if (typeof template !== 'string' || !template.trim() || template.length > 4096) throw bad('Pesan atau template tidak valid');
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > 200) throw bad('Jumlah penerima harus 1 sampai 200');
  const shared = single ? {} : body.data || {};
  if (shared === null || typeof shared !== 'object' || Array.isArray(shared)) throw bad('data tidak valid');
  const rows = recipients.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw bad('Data penerima tidak valid');
    return { phone: normalizePhone(item.phone), message: render(template, shared, item) };
  });
  const phones = rows.map(row => row.phone);
  if (new Set(phones).size !== phones.length) throw bad('Nomor duplikat dalam batch');
  return { requestId, rows, hash: crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex') };
}
async function createJob(application, input) {
  // Unique (application_id, request_id) makes retrying an HTTP request idempotent.
  const { requestId, rows, hash } = input;
  const id = crypto.randomUUID();
  try {
    await transaction(async conn => {
      await conn.execute('INSERT INTO jobs (id, application_id, request_id, payload_hash, total) VALUES (?, ?, ?, ?, ?)', [id, application.id, requestId, hash, rows.length]);
      for (const row of rows) await conn.execute('INSERT INTO recipients (job_id, phone, message) VALUES (?, ?, ?)', [id, row.phone, row.message]);
    });
    return { id, status: 'queued', total: rows.length, existing: false };
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    const [found] = await db.execute('SELECT id, payload_hash, total FROM jobs WHERE application_id = ? AND request_id = ? LIMIT 1', [application.id, requestId]);
    if (!found.length) throw error;
    if (found[0].payload_hash !== hash) { const conflict = new Error('request_id sudah dipakai untuk isi berbeda'); conflict.status = 409; throw conflict; }
    return { id: found[0].id, status: 'existing', total: found[0].total, existing: true };
  }
}
async function jobSummary(id, applicationId) {
  const args = [id];
  let filter = '';
  if (applicationId) { filter = ' AND j.application_id = ?'; args.push(applicationId); }
  const [rows] = await db.execute(`SELECT j.id, j.request_id, j.total, j.created_at, a.name AS application,
    SUM(r.status = 'queued') AS queued, SUM(r.status = 'sending') AS sending,
    SUM(r.status = 'sent') AS sent, SUM(r.status = 'failed') AS failed,
    SUM(r.status = 'needs_review') AS needs_review
    FROM jobs j JOIN applications a ON a.id = j.application_id JOIN recipients r ON r.job_id = j.id
    WHERE j.id = ?${filter} GROUP BY j.id`, args);
  return rows[0] || null;
}
module.exports = { prepare, createJob, jobSummary };
