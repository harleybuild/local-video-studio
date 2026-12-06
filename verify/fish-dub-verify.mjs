// verify/fish-dub-verify.mjs — 口播「配音」面板验证（隔离副本或本机都可跑）：
//   AVT_BASE=http://127.0.0.1:4600/ AVT_OUT=verify/ node verify/fish-dub-verify.mjs
// 步骤：新建“配音验证”项目 → 切口播模式 → 按脚本自动分段 → 截图配音面板
//      → 点“试听配音（免费）”走 UI 全流程（免费模型，短文本）→ 截图结果
//      → 点“按时间戳对齐分段”核分段总时长 ≈ 配音总长
// 注意：正式配音按钮不在自动验证里（付费，点之前要弹确认框，人工点）。
import { chromium } from 'playwright';
const BASE = process.env.AVT_BASE || 'http://127.0.0.1:4600/';
const OUT = (process.env.AVT_OUT || new URL('.', import.meta.url).pathname).replace(/\/$/, '') + '/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
try {
  // 新建验证项目（默认脚本就是一段讲 RAG 的文字，不用再填）
  const created = await (await fetch(BASE + 'api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '配音验证' }) })).json();
  if (!created.id) throw new Error('新建项目失败：' + JSON.stringify(created));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await sleep(500);
  await page.evaluate((name) => {
    [...document.querySelectorAll('.project-card, .recent-item')].find(el => el.textContent.includes(name))?.click();
  }, '配音验证');
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  await sleep(800);
  // 切口播模式
  await page.click('#modeNarration');
  await sleep(800);
  const mode = await page.evaluate(() => ({
    bodyClass: document.body.className,
    fishVisible: !!document.querySelector('#fishPanel') && getComputedStyle(document.querySelector('#fishPanel')).display !== 'none',
    voiceVal: document.querySelector('#fishVoiceId')?.value,
    configState: document.querySelector('#fishConfigState')?.textContent,
    keyState: document.querySelector('#fishKeyState')?.textContent,
  }));
  console.log('narration mode:', JSON.stringify(mode));
  if (!mode.fishVisible) throw new Error('配音面板在口播模式下不可见');
  if (!mode.voiceVal) throw new Error('音色输入框是空的，应默认填 18 技术教程男声');
  // 按脚本自动分段（分段表有文字，配音按分段走）
  await page.click('#genSegBtn');
  await sleep(500);
  const segs = await page.evaluate(() => document.querySelectorAll('#segBody tr').length);
  console.log('segments in table:', segs);
  if (!segs) throw new Error('按脚本自动分段后分段表还是空的');
  await page.evaluate(() => document.querySelector('#fishPanel').scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.screenshot({ path: OUT + '01-fish-panel.png' });
  // 点“试听配音（免费）”，走 UI 全流程（免费模型，短文本）
  // 用 DOM click：页面滚动后悬浮预览/状态栏会挡住 Playwright 的命中测试，和功能无关
  await page.evaluate(() => document.querySelector('#fishDraftBtn').click());
  await page.waitForFunction(() => {
    const t = document.querySelector('#fishStatus')?.textContent || '';
    return t.includes('配音好了') || t.includes('配音失败');
  }, null, { timeout: 180000 });
  await sleep(500);
  const result = await page.evaluate(() => ({
    status: document.querySelector('#fishStatus')?.textContent,
    resultText: document.querySelector('#fishResultText')?.textContent,
    audioSrc: document.querySelector('#fishAudioPlayer')?.getAttribute('src'),
  }));
  console.log('dub result:', JSON.stringify(result));
  if (!result.status.includes('配音好了')) throw new Error('试听配音没成功：' + result.status);
  if (!result.audioSrc || !result.audioSrc.endsWith('narration.mp3')) throw new Error('试听后音频播放器没有指向 narration.mp3');
  await page.evaluate(() => document.querySelector('#fishPanel').scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.screenshot({ path: OUT + '02-fish-panel-done.png' });
  // 按时间戳对齐分段：记下对齐前后的第一段时长
  const before = await page.evaluate(() => [...document.querySelectorAll('#segBody tr')].map(tr => tr.querySelector('.seg-dur').value));
  await page.evaluate(() => document.querySelector('#fishAlignBtn').click());
  await sleep(800);
  const after = await page.evaluate(() => ({
    status: document.querySelector('#fishStatus')?.textContent,
    durs: [...document.querySelectorAll('#segBody tr')].map(tr => tr.querySelector('.seg-dur').value),
    starts: [...document.querySelectorAll('#segBody tr')].map(tr => tr.querySelector('.seg-start').value),
    audioStatus: document.querySelector('#audioStatus')?.textContent,
  }));
  console.log('durations before:', JSON.stringify(before));
  console.log('durations after:', JSON.stringify(after));
  const sumAfter = after.durs.reduce((a, x) => a + parseFloat(x), 0);
  console.log('sum after align:', sumAfter.toFixed(2));
  const total = parseFloat(result.resultText.match(/总长 ([\d.]+)s/)?.[1] || '0');
  if (Math.abs(sumAfter - total) > 1.0) throw new Error('对齐后分段总时长和配音总长对不上');
  if (errors.length) throw new Error('页面报错：' + errors.join(' | '));
  console.log('VERIFY PASSED');
} catch (e) {
  console.log('VERIFY FAILED:', e.message);
  console.log('page errors:', JSON.stringify(errors));
  await page.screenshot({ path: OUT + '99-fish-failure.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
