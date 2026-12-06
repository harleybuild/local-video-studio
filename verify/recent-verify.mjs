// verify/recent-verify.mjs — 顶栏「最近项目」验证：下拉列最近 5 个（按更新倒序）、点一下打开、空项目状态
// 跑法（测的是 /tmp 里的隔离副本，不动真实 projects/）：
//   AVT_BASE=http://127.0.0.1:4651/ AVT_OUT=./verify-out/ node verify/recent-verify.mjs
//   AVT_BASE=http://127.0.0.1:4652/ AVT_OUT=... AVT_MODE=empty node verify/recent-verify.mjs
import { chromium } from 'playwright';
const BASE = process.env.AVT_BASE || 'http://127.0.0.1:4651/';
const OUT = (process.env.AVT_OUT || new URL('.', import.meta.url).pathname).replace(/\/$/, '') + '/';
const MODE = process.env.AVT_MODE || 'full';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
try {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await sleep(500);
  // 顶栏：主页 + 最近项目 + 模型设置，模式切换不在顶栏
  const top = await page.evaluate(() => ({
    home: !!document.querySelector('#globalHomeBtn'),
    recent: !!document.querySelector('#recentProjectsBtn'),
    model: !!document.querySelector('#globalModelSettingsBtn'),
    modeInTop: !!document.querySelector('.topbar .mode-switch'),
    modeBarVisible: !!document.querySelector('#projectModeBar') && getComputedStyle(document.querySelector('#projectModeBar')).display !== 'none',
  }));
  console.log('topbar:', JSON.stringify(top));
  if (!top.home || !top.recent || !top.model) throw new Error('顶栏缺全局入口');
  if (top.modeInTop) throw new Error('顶栏里还有模式切换');

  await page.click('#recentProjectsBtn');
  await page.waitForSelector('#recentMenu:not([hidden])', { timeout: 10000 });
  await sleep(800); // 等点开时那次 /api/projects 刷新回来

  if (MODE === 'empty') {
    const emptyText = await page.evaluate(() => document.querySelector('#recentList')?.textContent || '');
    console.log('empty menu text:', JSON.stringify(emptyText));
    if (!emptyText.includes('暂无项目，先新建一个')) throw new Error('空状态文案不对');
    const emptyCount = await page.evaluate(() => document.querySelectorAll('.recent-item').length);
    if (emptyCount) throw new Error('空状态不应有项目');
    await page.screenshot({ path: OUT + '03-recent-empty.png' });
    console.log('VERIFY PASSED (empty)');
  } else {
    const items = await page.evaluate(() => [...document.querySelectorAll('.recent-item')].map(el => ({
      name: el.querySelector('.recent-item-name')?.textContent,
      meta: el.querySelector('.recent-item-meta')?.textContent,
    })));
    console.log('recent items:', JSON.stringify(items, null, 1));
    if (items.length !== 5) throw new Error('最近项目应正好 5 个，实际 ' + items.length);
    if (items[0].name !== '老项目新改') throw new Error('第一项应是更新时间最新的「老项目新改」，实际是 ' + items[0].name);
    if (!items[0].meta.includes('更新于')) throw new Error('第一项应显示更新时间');
    if (items.some(i => i.name === '最旧项目')) throw new Error('第 6 个项目不应出现在下拉里');
    if (items.some(i => !i.meta.includes('展示片') && !i.meta.includes('口播片'))) throw new Error('每项都应显示模式');
    await page.screenshot({ path: OUT + '01-recent-dropdown.png' });

    // 点第 2 个（展示片模式的项目），应直接打开该项目
    const target = items[1].name;
    await page.evaluate((name) => {
      [...document.querySelectorAll('.recent-item')].find(el => el.querySelector('.recent-item-name')?.textContent === name).click();
    }, target);
    await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
    await sleep(800);
    const opened = await page.evaluate(() => ({
      name: document.querySelector('#projectNameText')?.textContent,
      menuHidden: document.querySelector('#recentMenu').hidden,
      bodyClass: document.body.className,
    }));
    console.log('opened:', JSON.stringify(opened));
    if (opened.name !== target) throw new Error('打开的项目名不对：' + opened.name);
    if (!opened.menuHidden) throw new Error('打开项目后下拉应关闭');
    await page.screenshot({ path: OUT + '02-recent-opened.png' });

    // 再点开下拉：当前项目应标“当前项目”
    await page.click('#recentProjectsBtn');
    await page.waitForSelector('#recentMenu:not([hidden])', { timeout: 10000 });
    await sleep(500);
    const currentMark = await page.evaluate(() => {
      const cur = document.querySelector('.recent-item.current .recent-item-name')?.textContent;
      return cur;
    });
    console.log('current marked in menu:', currentMark);
    if (currentMark !== target) throw new Error('下拉里没标出当前项目');
    // Esc 关闭
    await page.keyboard.press('Escape');
    await sleep(300);
    const closed = await page.evaluate(() => document.querySelector('#recentMenu').hidden);
    if (!closed) throw new Error('Esc 应关闭下拉');
    console.log('VERIFY PASSED (full)');
  }
} catch (e) {
  console.error('VERIFY FAILED:', e.message);
  try { await page.screenshot({ path: OUT + '99-recent-failure.png' }); } catch (_) {}
  process.exitCode = 1;
} finally {
  console.log('console/page errors:', errors.length ? errors : 'none');
  await browser.close();
}
