const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db, siam } = require('./db');
const config = require('./config');

// Session and API tokens are random; only their digests are persisted in MySQL.
const attempts = new Map();
function digest(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function token() { return crypto.randomBytes(32).toString('base64url'); }
function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => part.trim().split('=')).filter(parts => parts.length === 2));
}
function hasAll(value) {
  // SIAM stores access as JSON. A substring check would wrongly accept ["SMALL"].
  try { return Array.isArray(value) ? value.includes('ALL') : JSON.parse(value).includes('ALL'); }
  catch { return false; }
}
function secureCookie() { return config.publicOrigin.startsWith('https:') ? '; Secure' : ''; }
function cookie(value, age) { return `wa_panel=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secureCookie()}`; }
function fail(res, status, message) { return res.status(status).json({ success: false, message }); }

async function login(req, res) {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const key = `${req.ip || 'unknown'}:${email}`;
  const entry = attempts.get(key) || { count: 0, until: 0 };
  if (entry.count >= 5 && Date.now() < entry.until) return fail(res, 429, 'Terlalu banyak percobaan. Coba lagi nanti.');
  const password = String(req.body?.password || '');
  if (!email || !password || email.length > 255) return fail(res, 400, 'Email dan password wajib diisi');
  const [rows] = await siam.execute('SELECT id, email, password, akses FROM users WHERE email = ? LIMIT 1', [email]);
  const user = rows[0];
  // Laravel bcrypt can use $2y$; bcryptjs expects the equivalent $2b$ prefix.
  const hash = user?.password?.replace(/^\$2y\$/, '$2b$') || '$2b$12$012345678901234567890uUk5FsYX4kQZfJbnMeBfb4eZKc0GJrCW';
  const valid = await bcrypt.compare(password, hash);
  if (!user || !valid || !hasAll(user.akses)) {
    entry.count += 1; entry.until = Date.now() + 15 * 60_000; attempts.set(key, entry);
    return fail(res, 401, 'Email atau password tidak valid');
  }
  attempts.delete(key);
  const raw = token();
  await db.execute('INSERT INTO panel_sessions (token_hash, siam_user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 HOUR))', [digest(raw), user.id]);
  res.setHeader('Set-Cookie', cookie(raw, 8 * 3600));
  res.json({ success: true, user: { id: user.id, email: user.email } });
}

async function requirePanel(req, res, next) {
  try {
    const raw = parseCookies(req.headers.cookie).wa_panel;
    req.panelUser = await getPanelUser(raw);
    if (!req.panelUser) return fail(res, 401, 'Silakan login');
    next();
  } catch (error) { next(error); }
}

async function getPanelUser(raw) {
  // Re-read SIAM access for every request so revoking ALL invalidates an active session.
  if (!raw) return null;
  const [sessions] = await db.execute('SELECT siam_user_id FROM panel_sessions WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP() LIMIT 1', [digest(raw)]);
  if (!sessions.length) return null;
  const [users] = await siam.execute('SELECT id, email, akses FROM users WHERE id = ? LIMIT 1', [sessions[0].siam_user_id]);
  if (!users.length || !hasAll(users[0].akses)) return null;
  return { id: users[0].id, email: users[0].email };
}

async function logout(req, res) {
  const raw = parseCookies(req.headers.cookie).wa_panel;
  if (raw) await db.execute('DELETE FROM panel_sessions WHERE token_hash = ?', [digest(raw)]);
  res.setHeader('Set-Cookie', cookie('', 0));
  res.json({ success: true });
}

async function requireApp(req, res, next) {
  try {
    const raw = req.get('x-api-key');
    req.application = await getApplication(raw);
    if (!req.application) return fail(res, 401, 'API key tidak valid');
    next();
  } catch (error) { next(error); }
}

async function getApplication(raw) {
  if (!raw || raw.length > 256) return null;
  const [rows] = await db.execute('SELECT id, name FROM applications WHERE key_hash = ? AND revoked_at IS NULL LIMIT 1', [digest(raw)]);
  return rows[0] || null;
}

module.exports = { login, logout, requirePanel, requireApp, getPanelUser, getApplication, digest, token, fail, hasAll, parseCookies };
