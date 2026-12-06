import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
// Seed a "last project" as the old behaviour would have stored, to prove it is ignored
await page.goto('http://127.0.0.1:4691/', { waitUntil: 'domcontentloaded' });
await page.evaluate(async () => {
  const r = await fetch('/api/projects'); const j = await r.json();
  if (j.projects?.length) localStorage.setItem('avt-project', j.projects[0].id);
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const homeVisible = await page.evaluate(() => !document.querySelector('#projectHome').hidden);
const bodyNoProject = await page.evaluate(() => document.body.classList.contains('no-project'));
const guideButtons = await page.evaluate(() => document.querySelectorAll('.guide-card button, .guide-card a').length);
const guideText = await page.evaluate(() => document.querySelector('.guide-card')?.innerText || '');
const projectName = await page.evaluate(() => document.querySelector('#projectNameText')?.textContent);
// Model settings from home: should open modal WITHOUT opening a project
await page.click('#globalModelSettingsBtn');
await page.waitForTimeout(500);
const modalOpen = await page.evaluate(() => !document.querySelector('#modelSettingsModal').hidden);
const stillHome = await page.evaluate(() => !document.querySelector('#projectHome').hidden && document.body.classList.contains('no-project'));
await page.screenshot({ path: './verify/01-home.png' });
await page.screenshot({ path: './verify/02-model-modal-from-home.png' });
console.log(JSON.stringify({ homeVisible, bodyNoProject, guideButtons, guideText: guideText.replace(/\n/g,' | '), projectName, modalOpen, stillHome, errors }, null, 2));
await browser.close();
