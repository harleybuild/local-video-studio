import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:4691/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const state = await page.evaluate(() => ({
  homeVisible: !document.querySelector('#projectHome').hidden,
  guideButtons: document.querySelectorAll('.guide-card button, .guide-card a').length,
  guideSteps: document.querySelectorAll('.guide-card .guide-steps li').length,
}));
console.log(JSON.stringify(state));
await page.screenshot({ path: './verify/01-home.png' });
await browser.close();
