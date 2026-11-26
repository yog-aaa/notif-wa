const $ = id => document.getElementById(id);
let selectedJob = null;
let timer;
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers }, credentials: 'same-origin' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Permintaan gagal');
  return data;
}
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; setTimeout(() => $('toast').hidden = true, 4000); }
function td(text) { const el = document.createElement('td'); el.textContent = String(text ?? '—'); return el; }
function button(label, handler) { const el = document.createElement('button'); el.className = 'text-button'; el.textContent = label; el.onclick = handler; return el; }
function date(value) { return new Date(value).toLocaleString('id-ID'); }
function showPanel(email) { $('loginView').hidden = true; $('dashboard').hidden = false; $('identity').hidden = false; $('userEmail').textContent = email; refresh(); timer = setInterval(refresh, 10000); }
function showLogin() { clearInterval(timer); $('dashboard').hidden = true; $('identity').hidden = true; $('loginView').hidden = false; }
async function refresh() {
  try {
    const [status, jobs, apps] = await Promise.all([request('/panel/status'), request('/panel/jobs'), request('/panel/applications')]);
    const badge = $('connectionBadge'); badge.textContent = status.phase; badge.className = `badge ${status.ready ? 'ready' : status.phase === 'qr_required' ? 'warn' : 'danger'}`;
    $('connectionDetail').textContent = status.ready ? 'WhatsApp siap mengirim pesan.' : status.detail || 'WhatsApp belum siap. Periksa sesi dan QR.';
    $('qr').hidden = !status.qr; if (status.qr) $('qr').src = status.qr;
    $('jobCount').textContent = jobs.jobs.length; $('reviewCount').textContent = jobs.jobs.reduce((sum, job) => sum + Number(job.needs_review), 0);
    const body = $('jobsBody'); body.replaceChildren();
    if (!jobs.jobs.length) { const tr = document.createElement('tr'); const cell = td('Belum ada pekerjaan.'); cell.colSpan = 5; cell.className = 'empty'; tr.append(cell); body.append(tr); }
    for (const job of jobs.jobs) { const tr = document.createElement('tr'); tr.append(td(job.application), td(job.request_id), td(date(job.created_at)), td(`${job.sent}/${job.total} terkirim · ${job.failed} gagal · ${job.needs_review} periksa`)); const action = document.createElement('td'); action.append(button('Lihat', () => detail(job))); tr.append(action); body.append(tr); }
    const appBody = $('appsBody'); appBody.replaceChildren();
    for (const app of apps.applications) { const tr = document.createElement('tr'); tr.append(td(app.name), td(date(app.created_at)), td(app.revoked_at ? 'Dicabut' : 'Aktif')); const action = document.createElement('td'); if (!app.revoked_at) action.append(button('Cabut', () => revoke(app))); tr.append(action); appBody.append(tr); }
    if (selectedJob) await detail(selectedJob, true);
  } catch (error) { if (error.message === 'Silakan login' || error.message === 'Sesi berakhir') showLogin(); else toast(error.message); }
}
async function detail(job, quiet = false) {
  selectedJob = job; $('jobDetail').hidden = false; $('detailTitle').textContent = `Rincian ${job.request_id}`; $('detailSubtitle').textContent = `${job.application} · ${job.total} penerima`;
  try {
    const data = await request(`/panel/jobs/${job.id}/recipients`); const body = $('recipientsBody'); body.replaceChildren();
    for (const item of data.recipients) { const tr = document.createElement('tr'); tr.append(td(item.phone), td(item.status), td(item.attempts), td(item.reason_code ? `${item.reason_code}: ${item.reason_detail || ''}` : '—')); const action = document.createElement('td'); if (item.status === 'needs_review') { action.append(button('Sudah terkirim', () => resolve(item.id, 'mark_sent')), button('Kirim ulang', () => resolve(item.id, 'retry'))); } tr.append(action); body.append(tr); }
    if (!quiet) $('jobDetail').scrollIntoView({ behavior: 'smooth' });
  } catch (error) { toast(error.message); }
}
async function resolve(id, action) { if (!confirm(action === 'retry' ? 'Kirim ulang pesan ini? Pastikan pesan sebelumnya belum diterima.' : 'Tandai pesan ini sudah terkirim?')) return; try { await request(`/panel/recipients/${id}/resolve`, { method: 'POST', body: JSON.stringify({ action }) }); await refresh(); } catch (error) { toast(error.message); } }
async function revoke(app) { if (!confirm(`Cabut API key ${app.name}?`)) return; try { await request(`/panel/applications/${app.id}/revoke`, { method: 'POST' }); await refresh(); } catch (error) { toast(error.message); } }
$('loginForm').addEventListener('submit', async event => { event.preventDefault(); $('loginError').textContent = ''; const form = new FormData(event.target); try { const data = await request('/panel/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) }); event.target.reset(); showPanel(data.user.email); } catch (error) { $('loginError').textContent = error.message; } });
$('logout').onclick = async () => { try { await request('/panel/logout', { method: 'POST' }); } finally { showLogin(); } };
$('refresh').onclick = refresh;
$('closeDetail').onclick = () => { selectedJob = null; $('jobDetail').hidden = true; };
$('appForm').addEventListener('submit', async event => { event.preventDefault(); try { const data = await request('/panel/applications', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(event.target))) }); event.target.reset(); $('keyValue').textContent = data.api_key; $('newKey').hidden = false; await refresh(); } catch (error) { toast(error.message); } });
$('copyKey').onclick = () => navigator.clipboard.writeText($('keyValue').textContent).then(() => toast('API key disalin'));
request('/panel/me').then(data => showPanel(data.user.email)).catch(() => showLogin());
