// verify/model-settings-test-verify.mjs — 全局模型设置弹窗分开的测试连接（2026-12-06）
//   分镜模型测试连接 -> POST /api/planner-test（复用已有接口）
//   Fish 配音测试连接 -> POST /api/fish-test（新增：很短的试配音，不保存音频）
//   两个按钮各自独立的运行态（置灰禁用 + “测试中…”）和结果提示，互不干扰；
//   结果文案写清测的是哪一个；未配 Key 时给人话报错。
// 跑法：先起两个服务——
//   python3 server.py                                              （正常：本机已登记 Fish 连接，分镜未配）
//   FISH_TTS_HELPER=/nonexistent AVT_PORT=4601 python3 server.py    （无 Fish 连接、无 Key：看“未配”）
// 再跑：node verify/model-settings-test-verify.mjs
import { chromium } from 'playwright';
const BASE = process.env.AVT_BASE || 'http://127.0.0.1:4600/';
const NOKEY_BASE = process.env.AVT_NOKEY_BASE || 'http://127.0.0.1:4601/';
const OUT = new URL('.', import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error') {
  // 两个“未配”分支本来就会返回 400，浏览器会记一条 Failed to load resource，
  // 这是预期的失败路径，不是页面错误
  if (/Failed to load resource.*400/.test(m.text())) return;
  errors.push('[console] ' + m.text());
} });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
const check = (cond, msg) => { console.log((cond ? 'PASS' : 'FAIL') + ' ' + msg); if (!cond) throw new Error(msg); };
async function openModal(base) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await page.click('#globalModelSettingsBtn');
  await page.waitForSelector('#modelSettingsModal:not([hidden])', { timeout: 5000 });
  await sleep(1200); // 等 loadPlannerConfig / fish-config 加载完
}
const state = () => page.evaluate(() => ({
  plannerBtn: document.querySelector('#testPlannerBtn')?.textContent,
  plannerDisabled: document.querySelector('#testPlannerBtn')?.disabled,
  plannerStatus: document.querySelector('#plannerConfigStatus')?.textContent,
  fishBtn: document.querySelector('#testFishBtn')?.textContent,
  fishDisabled: document.querySelector('#testFishBtn')?.disabled,
  fishStatus: document.querySelector('#fishTestStatus')?.textContent,
}));

// 点测试按钮后轮询观察：运行态可能很短（未配时接口立刻 400），
// 所以每 50ms 采样一次，记录“是否曾经出现过置灰 + 测试中…”。
async function observeTest(btnSel, statusSel, needle) {
  let sawBusy = false;
  await page.click(btnSel);
  const t0 = Date.now();
  while (Date.now() - t0 < 130000) {
    const cur = await page.evaluate(([b, s]) => ({
      disabled: document.querySelector(b)?.disabled,
      label: document.querySelector(b)?.textContent,
      status: document.querySelector(s)?.textContent,
    }), [btnSel, statusSel]);
    if (cur.disabled && cur.label.includes('中…')) sawBusy = true;
    if (cur.status && cur.status.includes(needle)) return { sawBusy, status: cur.status };
    await sleep(50);
  }
  throw new Error('超时：' + statusSel + ' 一直没出现“' + needle + '”');
}

// ---- 正常服务：分镜未配、Fish 走本地连接 ----
await openModal(BASE);
let s = await state();
check(s.plannerBtn === '测试分镜模型连接', '分镜按钮文案是“测试分镜模型连接”：' + s.plannerBtn);
check(s.fishBtn === '测试 Fish 配音连接', 'Fish 按钮文案是“测试 Fish 配音连接”：' + s.fishBtn);
check(!s.plannerDisabled && !s.fishDisabled, '初始两个按钮都可用');

// 点分镜测试：运行态只锁分镜按钮，Fish 按钮不受影响；结果写清是分镜模型
// 未配时接口立刻 400，运行态一闪而过看不见，所以把响应人为拖慢 800ms 再观察
await page.route('**/api/planner-test', route => setTimeout(() => route.continue(), 800));
let r = await observeTest('#testPlannerBtn', '#plannerConfigStatus', '分镜模型接通');
await page.unroute('**/api/planner-test');
check(r.sawBusy, '分镜测试中出现过：按钮置灰禁用 + “测试分镜模型连接中…”');
check(r.status.includes('分镜模型接通失败'), '分镜测试结果写清是分镜模型（VM 未配，应失败）: ' + r.status);
s = await state();
check(!s.plannerDisabled && s.plannerBtn === '测试分镜模型连接', '分镜测试结束：按钮恢复');
check(!s.fishDisabled && s.fishBtn === '测试 Fish 配音连接', '分镜测试期间 Fish 按钮未被锁');
check(s.fishStatus === '', '分镜测试没动 Fish 的结果区');

// 点 Fish 测试：运行态只锁 Fish 按钮，分镜按钮不受影响；结果写清是 Fish 配音
r = await observeTest('#testFishBtn', '#fishTestStatus', 'Fish 配音接通');
check(r.sawBusy, 'Fish 测试中出现过：按钮置灰禁用 + “测试 Fish 配音连接中…”');
check(r.status.includes('Fish 配音接通成功'), 'Fish 测试结果写清是 Fish 配音: ' + r.status);
s = await state();
check(!s.fishDisabled && s.fishBtn === '测试 Fish 配音连接', 'Fish 测试结束：按钮恢复');
check(!s.plannerDisabled && s.plannerBtn === '测试分镜模型连接', 'Fish 测试期间分镜按钮未被锁');
check(s.plannerStatus.includes('分镜模型接通失败'), 'Fish 测试没动分镜的结果区');
await page.locator('#modelSettingsModal .modal').screenshot({ path: OUT + 'model-settings-test-01-modal.png' });
console.log('截图：verify/model-settings-test-01-modal.png');

// ---- 无 Fish 连接服务：Fish 测试应给人话报错 ----
await openModal(NOKEY_BASE);
await page.click('#testFishBtn');
await page.waitForFunction(() => document.querySelector('#fishTestStatus').textContent.includes('Fish 配音'), null, { timeout: 30000 });
s = await state();
check(s.fishStatus.includes('Fish 配音接通失败') && s.fishStatus.includes('还没配 Fish 配音'),
  '未配 Key 时 Fish 测试给人话报错: ' + s.fishStatus);
check(!s.fishStatus.includes('fish-') && !/sk-[A-Za-z0-9]/.test(s.fishStatus), '报错里没有回显 Key');
await browser.close();
check(errors.length === 0, '无 console/page 错误：' + errors.join(' | '));
console.log('ALL PASS');
