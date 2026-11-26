const test = require('node:test');
const assert = require('node:assert/strict');
for (const name of ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE', 'SIAM_HOST', 'SIAM_USER', 'SIAM_PASSWORD']) process.env[name] ||= 'test';
process.env.WWEBJS_WEB_VERSION ||= '2.3000.1052354830';
const { client } = require('../src/whatsapp');

test('afterBrowserInitialized membypass Service Worker dan memakai interval polling', async () => {
  const calls = [];
  const fakePage = {
    async setBypassServiceWorker(flag) { calls.push(['bypass', flag]); },
    async waitForFunction(fn, options, ...args) { calls.push(['wait', options, args]); return 'ok'; },
  };
  const previousPage = client.pupPage;
  client.pupPage = fakePage;
  try {
    await client.authStrategy.afterBrowserInitialized();
    await client.authStrategy.afterBrowserInitialized();
    await fakePage.waitForFunction('1', { timeout: 1000 }, 'arg');
    await fakePage.waitForFunction('2', { polling: 'mutation' });
  } finally {
    client.pupPage = previousPage;
  }
  assert.deepEqual(calls.filter(c => c[0] === 'bypass'), [['bypass', true], ['bypass', true]]);
  assert.deepEqual(calls.filter(c => c[0] === 'wait'), [
    ['wait', { polling: 250, timeout: 1000 }, ['arg']],
    ['wait', { polling: 'mutation' }, []],
  ]);
});
