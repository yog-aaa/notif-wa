// Diagnostics for WhatsApp Web loading; prints metadata only, never QR or page content.
const puppeteer = require('puppeteer');
const config = require('../src/config');

async function main() {
  const browser = await puppeteer.launch({ executablePath: config.browserExecutablePath, headless: true });
  try {
    for (const label of ['browser-default', 'wwebjs-user-agent']) {
      const page = await browser.newPage();
      if (label === 'wwebjs-user-agent') {
        await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/101.0.4951.67 Safari/537.36');
      }
      const response = await page.goto('https://web.whatsapp.com/', { waitUntil: 'load', timeout: 30000 });
      await new Promise(resolve => setTimeout(resolve, 8000));
      const state = await page.evaluate(() => ({
        title: document.title,
        version: window.Debug?.VERSION || null,
        hasRequire: typeof window.require === 'function',
        hasSocket: Boolean(window.require?.('WAWebSocketModel')?.Socket),
      }));
      console.log(`${label}: HTTP ${response?.status()} ${JSON.stringify(state)}`);
      await page.close();
    }
  } finally { await browser.close(); }
}

main().catch(error => { console.error(`WhatsApp Web diagnostic failed (${error.name}: ${error.message})`); process.exitCode = 1; });
