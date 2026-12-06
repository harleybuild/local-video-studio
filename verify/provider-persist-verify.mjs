import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text()); });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:4699/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const checked = () => page.evaluate(() => {
  const r = document.querySelector('input[name="plannerProvider"]:checked');
  return r ? r.value : '(none checked)';
});
const openModal = async () => {
  await page.click('#globalModelSettingsBtn');
  await page.waitForTimeout(1200); // wait for loadPlannerConfig fetch
};
// 1. initial state: file on disk says openai
await openModal();
console.log('1. reopen after load (disk = whatever was saved before):', await checked());
await page.click('#closeModelSettingsBtn');
// 2. select ADC, save, close, reopen
await openModal();
await page.check('input[name="plannerProvider"][value="adc"]');
await page.click('#savePlannerBtn');
await page.waitForTimeout(1200);
console.log('2. right after save ADC:', await checked());
await page.click('#closeModelSettingsBtn');
await page.waitForTimeout(300);
await openModal();
console.log('3. reopen modal, no reload (expect adc):', await checked());
await page.click('#closeModelSettingsBtn');
// 3. full reload, reopen
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await openModal();
console.log('4. after page reload, reopen (expect adc):', await checked());
// 4. select openai, save, reload, reopen
await page.check('input[name="plannerProvider"][value="openai"]');
await page.fill('#openaiModel', 'gpt-4o-mini');
await page.click('#savePlannerBtn');
await page.waitForTimeout(1200);
await page.click('#closeModelSettingsBtn');
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await openModal();
console.log('5. after save openai + reload (expect openai):', await checked());
console.log('disk:', await page.evaluate(async () => (await (await fetch('/api/planner-config')).json()).provider));
await browser.close();
