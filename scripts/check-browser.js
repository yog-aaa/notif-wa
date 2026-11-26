// Local Puppeteer smoke test; it does not open WhatsApp or send any message.
const puppeteer = require('puppeteer');
const config = require('../src/config');

async function main() {
  const browser = await puppeteer.launch({
    executablePath: config.browserExecutablePath,
    headless: true,
    timeout: 15000,
  });
  try {
    const page = await browser.newPage();
    await page.goto('data:text/html,<title>NADI browser test</title>');
    if (await page.title() !== 'NADI browser test') throw new Error('Browser tidak membuka halaman uji');
    console.log('Chromium: berhasil membuka halaman lokal');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(`Chromium gagal (${error.name}: ${error.message})`); process.exitCode = 1; });
