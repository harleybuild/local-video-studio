// verify/topbar-verify.mjs — 顶栏重构验证：顶栏只放全局入口，模式切换在项目内、按项目保存
// 跑法：AVT_PORT=4649 python3 server.py 起服务后，node verify/topbar-verify.mjs
import { chromium } from 'playwright';
const BASE = 'http://127.0.0.1:4649/';
const OUT = new URL('.', import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
try {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  // 主页：顶栏有主页+模型设置，无模式切换；项目内模式条隐藏
  const topHasMode = await page.evaluate(() => !!document.querySelector('.topbar .mode-switch'));
  const topHasHome = await page.isVisible('#globalHomeBtn');
  const topHasModel = await page.isVisible('#globalModelSettingsBtn');
  const modeBarOnHome = await page.isVisible('#projectModeBar');
  console.log('home: topbar has mode-switch:', topHasMode, '| home btn:', topHasHome, '| model btn:', topHasModel, '| project mode bar visible:', modeBarOnHome);
  if (topHasMode) throw new Error('顶栏里还有模式切换');
  if (!topHasHome || !topHasModel) throw new Error('顶栏缺全局入口');
  if (modeBarOnHome) throw new Error('主页不应显示项目模式条');
  await page.screenshot({ path: OUT + '01-topbar-home.png' });

  // 建项目 A，切口播模式；再建项目 B，默认展示片；回 A 仍是口播
  await page.fill('#newProjectName', '验证-顶栏A');
  await page.click('#createProjectBtn');
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  // 当前项目 id 不再存 localStorage（2026-12-06 起默认进主页不存 avt-project）：从地址栏路由取
  const pidA = await page.evaluate(() => decodeURIComponent(location.hash.replace(/^#\/project\//, '').split('/')[0]));
  const modeBarInProject = await page.isVisible('#projectModeBar');
  console.log('project A:', pidA, '| mode bar visible:', modeBarInProject);
  if (!modeBarInProject) throw new Error('项目内没有模式条');
  await page.click('#modeNarration');
  await sleep(1200);
  const modeA = await page.evaluate(() => document.body.className);
  console.log('A after switch to narration, body class:', modeA);
  if (!modeA.includes('mode-narration')) throw new Error('A 切口播失败');
  await page.screenshot({ path: OUT + '02-project-mode-narration.png' });

  await page.click('#globalHomeBtn');
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await page.fill('#newProjectName', '验证-顶栏B');
  await page.click('#createProjectBtn');
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  const pidB = await page.evaluate(() => decodeURIComponent(location.hash.replace(/^#\/project\//, '').split('/')[0]));
  // 新项目服务端默认是口播模式（旧有行为）；把 B 切到展示片，再验证两项目模式各自保持
  await page.click('#modeShowcase');
  await sleep(1200);
  const modeB = await page.evaluate(() => document.body.className);
  console.log('project B:', pidB, '| body class after switch to showcase:', modeB);
  if (!modeB.includes('mode-showcase')) throw new Error('B 切展示片失败');
  await page.screenshot({ path: OUT + '03-project-mode-showcase.png' });

  // 回到 A：模式应仍是口播（按项目保存）
  await page.click('#globalHomeBtn');
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await page.evaluate((id) => { document.querySelector(`.project-card[data-id="${id}"]`).click(); }, pidA);
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  await sleep(800);
  const modeA2 = await page.evaluate(() => document.body.className);
  console.log('back to A, body class (expect narration):', modeA2);
  if (!modeA2.includes('mode-narration')) throw new Error('回到 A 后模式没恢复成口播');
  // 再回 B：应仍是展示片
  await page.click('#globalHomeBtn');
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await page.evaluate((id) => { document.querySelector(`.project-card[data-id="${id}"]`).click(); }, pidB);
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  await sleep(800);
  const modeB2 = await page.evaluate(() => document.body.className);
  console.log('back to B, body class (expect showcase):', modeB2);
  if (!modeB2.includes('mode-showcase')) throw new Error('回到 B 后模式没恢复成展示片');
  // 顶栏模型设置弹窗仍能从项目内打开
  await page.click('#globalModelSettingsBtn');
  await page.waitForSelector('#modelSettingsModal:not([hidden])', { timeout: 10000 });
  console.log('model settings modal opens from project: ok');
  console.log('VERIFY PASSED');
} catch (e) {
  console.error('VERIFY FAILED:', e.message);
  try { await page.screenshot({ path: OUT + '99-topbar-failure.png' }); } catch (_) {}
  process.exitCode = 1;
} finally {
  console.log('console/page errors:', errors.length ? errors : 'none');
  await browser.close();
}
