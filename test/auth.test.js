const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
for (const name of ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE', 'SIAM_HOST', 'SIAM_USER', 'SIAM_PASSWORD']) process.env[name] ||= 'test';
const { hasAll } = require('../src/auth');

test('akses SIAM harus array yang berisi ALL persis', () => {
  assert.equal(hasAll('["ALL"]'), true);
  assert.equal(hasAll('["STAFF","ALL"]'), true);
  assert.equal(hasAll('["SMALL"]'), false);
  assert.equal(hasAll('ALL'), false);
});

test('bcrypt Laravel berprefiks 2y dapat diverifikasi', async () => {
  const hash = await bcrypt.hash('rahasia', 4);
  const laravelHash = hash.replace(/^\$2[ab]\$/, '$2y$');
  assert.equal(await bcrypt.compare('rahasia', laravelHash.replace(/^\$2y\$/, '$2b$')), true);
  assert.equal(await bcrypt.compare('salah', laravelHash.replace(/^\$2y\$/, '$2b$')), false);
});
