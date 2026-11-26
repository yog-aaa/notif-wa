const { Client, LocalAuth } = require('whatsapp-web.js');
const config = require('./config');

const authStrategy = new LocalAuth({ dataPath: config.authPath });
const client = new Client({
  authStrategy,
  puppeteer: config.browserExecutablePath ? { executablePath: config.browserExecutablePath } : {},
  ...(config.webVersion ? { webVersion: config.webVersion } : {}),
});

const afterBrowserInitialized = authStrategy.afterBrowserInitialized.bind(authStrategy);
authStrategy.afterBrowserInitialized = async () => {
  await afterBrowserInitialized();
  const page = client.pupPage;
  if (!page) return;
  // Bypass Service Worker so pinned webVersion HTML stays active across restarts.
  if (config.webVersion && typeof page.setBypassServiceWorker === 'function') {
    await page.setBypassServiceWorker(true);
  }
  // Interval polling avoids Puppeteer's RAFPoller dying if WAWebSocketModel throws before load.
  if (!page.__nadiWaitPatched) {
    page.__nadiWaitPatched = true;
    const waitForFunction = page.waitForFunction.bind(page);
    page.waitForFunction = (fn, options = {}, ...args) =>
      waitForFunction(fn, { polling: 250, ...options }, ...args);
  }
};

const state = { ready: false, phase: 'starting', qr: null, detail: null };
// QR stays in memory and is exposed only by the guarded panel route.
client.on('qr', qr => { state.ready = false; state.phase = 'qr_required'; state.qr = qr; console.log('WhatsApp: QR tersedia di panel'); });
client.on('authenticated', () => { state.phase = 'authenticating'; state.qr = null; });
client.on('ready', () => { state.ready = true; state.phase = 'ready'; state.qr = null; state.detail = null; console.log('WhatsApp: siap'); });
client.on('auth_failure', message => { state.ready = false; state.phase = 'auth_failure'; state.detail = String(message).slice(0, 200); });
client.on('disconnected', reason => { state.ready = false; state.phase = 'disconnected'; state.detail = String(reason).slice(0, 200); console.warn('WhatsApp: terputus'); });
client.on('change_state', value => { if (!state.ready && state.phase !== 'qr_required') state.detail = String(value); });

function start() {
  client.initialize().catch(error => {
    state.ready = false; state.phase = 'initialization_failed'; state.detail = String(error?.message || error).slice(0, 200);
    console.error('WhatsApp initialization failed:', error);
  });
}

module.exports = { client, state, start };
