// verify/busy-state-verify.mjs — 运行中状态验证（headless Chromium 截图）
// 跑法：server.py 已起在 4600 后，node verify/busy-state-verify.mjs
// 做法：用 Playwright 路由延迟把后端接口拖慢，在真实请求进行中检查
// 横幅、按钮置灰、文案和跑完恢复。只新建一个“验证-运行态”项目，不动其他项目。
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = 'http://127.0.0.1:4600/';
const OUT = new URL('.', import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const results = [];
function check(name, ok, extra = '') {
  results.push({ name, ok, extra });
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + extra : ''));
  if (!ok) throw new Error('check failed: ' + name);
}
// 把匹配到的请求拖慢 ms 后再放行
async function delayRoute(page, pattern, ms) {
  await page.route(pattern, async route => { await sleep(ms); await route.continue(); });
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message));

try {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });

  // 1) 新建项目：创建接口拖慢 4s，检查新建按钮运行态
  await delayRoute(page, '**/api/projects', 4000);
  await page.fill('#newProjectName', '验证-运行态');
  await page.click('#createProjectBtn');
  await sleep(1200);
  check('新建项目按钮置灰', await page.isDisabled('#createProjectBtn'));
  check('新建项目按钮文案', (await page.textContent('#createProjectBtn')) === '创建中…');
  await page.screenshot({ path: OUT + 'busy-08-create-project.png' });
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  await page.unroute('**/api/projects');
  check('新建项目后按钮恢复', !(await page.isDisabled('#createProjectBtn')));
  const pid = await page.evaluate(() => (location.hash.match(/project\/([^/]+)/) || [])[1]);
  console.log('project:', pid);

  // 2) 展示片模式 + 两段短脚本
  await page.click('#modeShowcase');
  await sleep(800);
  await page.fill('#narration', '本地规则就能解决问题。\n\n第二段讲讲画面怎么排。');
  await page.evaluate(() => document.querySelector('#narration').dispatchEvent(new Event('input', { bubbles: true })));
  await sleep(1200);

  // 3) 排分镜（本地规则）：接口拖慢 9s，检查顶部横幅 + 按钮置灰
  await page.evaluate(() => document.querySelector('#scenesEditor').scrollIntoView({ block: 'start' }));
  await sleep(500);
  await delayRoute(page, '**/api/plan-visuals', 9000);
  await page.evaluate(() => document.querySelector('#genScenesLocalBtn').click());
  await sleep(2000);
  check('排分镜横幅可见', await page.isVisible('#scenesRunning'));
  const runText = await page.textContent('#scenesRunningText');
  check('横幅文案', runText.includes('正在按本地规则排分镜，请稍候'), runText);
  const elapsed1 = await page.textContent('#scenesRunningElapsed');
  await sleep(1500);
  const elapsed2 = await page.textContent('#scenesRunningElapsed');
  check('已耗时在走', elapsed1 !== elapsed2, elapsed1 + ' -> ' + elapsed2);
  check('排分镜按钮置灰', await page.isDisabled('#genScenesBtn'));
  check('本地排分镜按钮置灰', await page.isDisabled('#genScenesLocalBtn'));
  check('排分镜按钮文案', (await page.textContent('#genScenesBtn')) === '排分镜中…');
  await page.screenshot({ path: OUT + 'busy-01-scenes-running.png' });
  await page.locator('#scenesRunning').screenshot({ path: OUT + 'busy-01b-banner.png' });
  // 横幅 sticky：往下滚一段，横幅应仍贴在顶部、且不被预览区盖住
  await page.evaluate(() => window.scrollBy(0, 600));
  await sleep(400);
  const bannerTop = await page.evaluate(() => Math.round(document.querySelector('#scenesRunning').getBoundingClientRect().top));
  check('滚动后横幅贴在顶部', bannerTop === 0, 'top=' + bannerTop);
  const elAt = await page.evaluate(() => {
    const b = document.querySelector('#scenesRunning').getBoundingClientRect();
    const el = document.elementFromPoint(Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2));
    return el ? (el.closest('#scenesRunning') ? 'banner' : (el.id || el.className || el.tagName)) : 'none';
  });
  check('滚动后横幅不被预览区盖住', elAt === 'banner', elAt);
  // 等接口放行、排完恢复
  await page.waitForFunction(() => document.querySelector('#scenesRunning').hidden, null, { timeout: 15000 });
  await page.unroute('**/api/plan-visuals');
  check('排完横幅收起', await page.evaluate(() => document.querySelector('#scenesRunning').hidden));
  check('排完按钮恢复', !(await page.isDisabled('#genScenesBtn')) && !(await page.isDisabled('#genScenesLocalBtn')));
  check('排完按钮文案恢复', (await page.textContent('#genScenesBtn')) === '让大模型排分镜');
  const sceneCount = await page.locator('.scene-card').count();
  check('本地规则排出了分镜', sceneCount === 2, 'cards=' + sceneCount);
  await page.evaluate(() => document.querySelector('#scenesEditor').scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.screenshot({ path: OUT + 'busy-02-scenes-done.png' });

  // 4) 模型设置：测试连接拖慢 5s
  await page.click('#globalModelSettingsBtn');
  await page.waitForSelector('#modelSettingsModal:not([hidden])', { timeout: 10000 });
  await delayRoute(page, '**/api/planner-test', 5000);
  await page.click('#testPlannerBtn');
  await sleep(1200);
  check('测试连接按钮置灰', await page.isDisabled('#testPlannerBtn'));
  check('测试连接按钮文案', (await page.textContent('#testPlannerBtn')) === '测试中…');
  await page.screenshot({ path: OUT + 'busy-04-test-connection.png' });
  await page.waitForFunction(() => !document.querySelector('#testPlannerBtn').disabled, null, { timeout: 15000 });
  await page.unroute('**/api/planner-test');
  check('测试连接后按钮恢复', !(await page.isDisabled('#testPlannerBtn')));
  // 5) 保存设置拖慢 4s（只点保存，不改任何 Key）
  await delayRoute(page, '**/api/planner-config', 4000);
  await page.click('#savePlannerBtn');
  await sleep(1200);
  check('保存设置按钮置灰', await page.isDisabled('#savePlannerBtn'));
  check('保存设置按钮文案', (await page.textContent('#savePlannerBtn')) === '保存中…');
  await page.screenshot({ path: OUT + 'busy-05-save-planner.png' });
  await page.waitForFunction(() => !document.querySelector('#savePlannerBtn').disabled, null, { timeout: 15000 });
  await page.unroute('**/api/planner-config');
  check('保存设置后按钮恢复', !(await page.isDisabled('#savePlannerBtn')));
  await page.click('#closeModelSettingsBtn');
  await sleep(500);

  // 6) 渲染按钮：一键渲本段（真实任务），运行中检查置灰 + 文案
  await page.evaluate(() => document.querySelector('.side-col').scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.evaluate(() => document.querySelector('#runStillsBtn').click());
  await sleep(2000);
  check('出静帧按钮置灰', await page.isDisabled('#runStillsBtn'));
  check('渲本段按钮置灰', await page.isDisabled('#runRenderBtn'));
  check('运行中按钮文案', (await page.textContent('#runStillsBtn')) === '运行中…');
  check('作业进度条可见', await page.isVisible('#jobProgress'));
  await page.screenshot({ path: OUT + 'busy-06-run-stills.png' });
  await page.waitForFunction(() => !document.querySelector('#runStillsBtn').disabled, null, { timeout: 180000 });
  check('静帧跑完按钮恢复', !(await page.isDisabled('#runStillsBtn')));
  check('静帧跑完文案恢复', (await page.textContent('#runStillsBtn')) === '先出 5 张静帧看看效果');

  // 7) 切口播模式：上传录音 + 切句 + 保存分段，接口拖慢检查运行态
  await page.evaluate(() => document.querySelector('#modeNarration').click());
  await sleep(800);
  await page.setInputFiles('#audioFile', '/tmp/test-tone.wav');
  await delayRoute(page, '**/api/upload', 5000);
  await page.evaluate(() => document.querySelector('#uploadAudioBtn').click());
  await sleep(1500);
  check('上传按钮置灰', await page.isDisabled('#uploadAudioBtn'));
  check('上传按钮文案', (await page.textContent('#uploadAudioBtn')) === '上传中…');
  await page.screenshot({ path: OUT + 'busy-03-upload.png' });
  await page.waitForFunction(() => !document.querySelector('#uploadAudioBtn').disabled, null, { timeout: 15000 });
  await page.unroute('**/api/upload');
  const audioStatus = await page.textContent('#audioStatus');
  check('上传完成', audioStatus.includes('已上传录音') || audioStatus.includes('录音已上传'), audioStatus);
  await delayRoute(page, '**/api/analyze', 5000);
  await page.evaluate(() => document.querySelector('#analyzeBtn').click());
  await sleep(1500);
  check('切句按钮置灰', await page.isDisabled('#analyzeBtn'));
  check('切句按钮文案', (await page.textContent('#analyzeBtn')) === '切句中…');
  await page.waitForFunction(() => !document.querySelector('#analyzeBtn').disabled, null, { timeout: 20000 });
  await page.unroute('**/api/analyze');
  check('切句后按钮恢复', !(await page.isDisabled('#analyzeBtn')));
  // 保存分段：项目保存接口拖慢 4s
  await delayRoute(page, '**/api/projects/**', 4000);
  await page.evaluate(() => document.querySelector('#saveSegBtn').click());
  await sleep(1200);
  check('保存分段按钮置灰', await page.isDisabled('#saveSegBtn'));
  check('保存分段按钮文案', (await page.textContent('#saveSegBtn')) === '保存中…');
  await page.waitForFunction(() => !document.querySelector('#saveSegBtn').disabled, null, { timeout: 15000 });
  await page.unroute('**/api/projects/**');
  check('保存分段后按钮恢复', !(await page.isDisabled('#saveSegBtn')));

  // 8) Fish 配音：建任务接口拖慢 6s，检查两个配音按钮同时置灰
  await page.fill('#narration', '试听配音验证文本。');
  await page.evaluate(() => document.querySelector('#narration').dispatchEvent(new Event('input', { bubbles: true })));
  await sleep(800);
  await delayRoute(page, '**/api/jobs', 6000);
  await page.evaluate(() => document.querySelector('#fishDraftBtn').click());
  await sleep(1500);
  check('试听按钮置灰', await page.isDisabled('#fishDraftBtn'));
  check('正式配音按钮同时置灰', await page.isDisabled('#fishPublishBtn'));
  check('试听按钮文案', (await page.textContent('#fishDraftBtn')) === '试听生成中…');
  await page.screenshot({ path: OUT + 'busy-07-fish-dub.png' });
  await page.unroute('**/api/jobs');
  // 任务创建后服务端会因未配 Fish Key 失败或排队：只等按钮恢复，不判配音成败
  await page.waitForFunction(() => !document.querySelector('#fishDraftBtn').disabled, null, { timeout: 120000 });
  check('配音结束后按钮恢复', !(await page.isDisabled('#fishDraftBtn')) && !(await page.isDisabled('#fishPublishBtn')));

  console.log('VERIFY PASSED (' + results.filter(r => r.ok).length + '/' + results.length + ')');
} catch (e) {
  console.error('VERIFY FAILED:', e.message);
  try { await page.screenshot({ path: OUT + 'busy-99-failure.png' }); } catch (_) {}
  process.exitCode = 1;
} finally {
  console.log('console/page errors:', errors.length ? errors : 'none');
  await browser.close();
}
