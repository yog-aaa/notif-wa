const test = require('node:test');
const assert = require('node:assert/strict');
for (const name of ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE', 'SIAM_HOST', 'SIAM_USER', 'SIAM_PASSWORD']) process.env[name] ||= 'test';
const { prepare } = require('../src/jobs');

test('batch 100 penerima mengisi nama dan data bersama', () => {
  const recipients = Array.from({ length: 100 }, (_, index) => ({ phone: `0812345${String(index).padStart(5, '0')}`, nama: `Pegawai ${index}` }));
  const batch = prepare({ request_id: 'aisnet-gaji-2026-10', template: 'Halo {{nama}}, gaji {{periode}} sudah cair.', data: { periode: 'Oktober' }, recipients }, false);
  assert.equal(batch.rows.length, 100);
  assert.equal(batch.rows[0].phone, '6281234500000');
  assert.equal(batch.rows[99].message, 'Halo Pegawai 99, gaji Oktober sudah cair.');
});

test('placeholder kosong dan nomor duplikat ditolak', () => {
  assert.throws(() => prepare({ request_id: 'x', template: 'Halo {{nama}}', recipients: [{ phone: '081234567890' }] }, false), /Placeholder/);
  assert.throws(() => prepare({ request_id: 'x', template: 'Halo', recipients: [{ phone: '081234567890' }, { phone: '6281234567890' }] }, false), /duplikat/);
});

test('isi identik menghasilkan hash identik untuk idempotensi', () => {
  const payload = { request_id: 'abc', template: 'Halo {{nama}}', recipients: [{ phone: '081234567890', nama: 'Ilham' }] };
  assert.equal(prepare(payload, false).hash, prepare(payload, false).hash);
  assert.notEqual(prepare(payload, false).hash, prepare({ ...payload, recipients: [{ phone: '081234567890', nama: 'Budi' }] }, false).hash);
});
