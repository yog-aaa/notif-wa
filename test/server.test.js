const test = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { join } = require('node:path');
for (const name of ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE', 'SIAM_HOST', 'SIAM_USER', 'SIAM_PASSWORD']) process.env[name] ||= 'test';
const { AppModule } = require('../dist/app.module');

test('NestJS melindungi status panel tanpa sesi', async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    app.useStaticAssets(join(process.cwd(), 'public'));
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Masuk ke panel/);
    const status = await fetch(`${base}/panel/status`);
    assert.equal(status.status, 401);
  } finally { await app.close(); }
});
