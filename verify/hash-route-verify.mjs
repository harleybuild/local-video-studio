import { chromium } from 'playwright';
// 跑法：server.py 已起在 4600 后，node verify/hash-route-verify.mjs
// 覆盖：无 hash 进主页 → 点卡片进项目（hash #/project/<id>）→ 侧栏签页/分步按钮走子路径
// → 刷新仍在同一项目页 → 前进/后退 → 顶栏回主页 → 直达 #/project/<id>/render
// → 无效 id 回主页并提示 → 最近项目走路由。只读现有项目，不新建、不渲染。
const BASE = 'http://127.0.0.1:4600/';
const SHOT = (n) => `verify/hash-route-${n}.png`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const known404s = [];
page.on('pageerror', e => errors.push('pageerror: ' + String(e)));
// “Failed to load resource” 的 console 文本里不带 URL，用 response 事件按 URL 精确区分：
// 已知的、无关本次改动的 404：/api/fish-config 在服务端没实现（改动前就有，配音配置加载失败不影响路由）；
// 步骤 13 故意访问不存在的项目 id，404 是预期行为。
page.on('response', r => {
  if (r.status() < 400) return;
  const u = r.url();
  if (u.includes('/api/fish-config') || u.includes('this-project-does-not-exist-123')) { known404s.push(r.status() + ' ' + u); return; }
  errors.push('http ' + r.status() + ' ' + u);
});
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push('console: ' + m.text()); });
const state = async () => page.evaluate(() => ({
  hash: location.hash,
  home: !document.querySelector('#projectHome').hidden,
  noProject: document.body.classList.contains('no-project'),
  name: document.querySelector('#projectNameText')?.textContent,
  scriptLen: (document.querySelector('#narration')?.value || '').length,
  mode: document.querySelector('#modeShowcase.active') ? 'showcase' : document.querySelector('#modeNarration.active') ? 'narration' : '?',
  renderPane: !document.querySelector('.side-pane[data-pane="render"]').hidden,
  toast: !document.querySelector('#routeToast').hidden ? document.querySelector('#routeToast').textContent : '',
  homeBtnActive: document.querySelector('#globalHomeBtn').classList.contains('active'),
}));
const results = {};
const check = (key, cond, extra = {}) => { results[key] = { pass: !!cond, ...extra }; };

// 1. 无 hash：默认进主页，不自动跳项目
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
let s = await state();
const firstCard = await page.evaluate(() => document.querySelector('.project-card')?.dataset.id || '');
check('01-no-hash-home', s.home && s.noProject && s.hash === '', { hash: s.hash, firstCard });
await page.screenshot({ path: SHOT('01-home') });

// 2. 点项目卡片：进项目，hash 是 #/project/<id>，脚本/模式按项目恢复
await page.click('.project-card');
await page.waitForFunction(() => !document.body.classList.contains('no-project'), null, { timeout: 5000 });
await page.waitForTimeout(500);
s = await state();
check('02-card-opens-project', !s.home && !s.noProject && s.hash.startsWith('#/project/') && s.scriptLen > 0,
  { hash: s.hash, name: s.name, mode: s.mode, scriptLen: s.scriptLen });
const projectId = firstCard;
const projectName = s.name;
await page.screenshot({ path: SHOT('02-project') });

// 3. 侧栏切“渲染”签页：hash 变子路径，渲染面板可见
await page.click('.side-tabs .tab[data-side-tab="render"]');
await page.waitForTimeout(600);
s = await state();
check('03-side-tab-render-route', s.hash === '#/project/' + encodeURIComponent(projectId) + '/render' && s.renderPane, { hash: s.hash });
await page.screenshot({ path: SHOT('03-render-tab') });

// 4. 分步按钮“去调分镜表”：hash 变 #/project/<id>/scenes
await page.click('#stepwiseScenesBtn');
await page.waitForTimeout(600);
s = await state();
check('04-stepwise-scenes-route', s.hash === '#/project/' + encodeURIComponent(projectId) + '/scenes', { hash: s.hash });
await page.screenshot({ path: SHOT('04-scenes') });

// 5. 刷新：仍在同一项目页（同一 id、同一面板、脚本还在）
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
s = await state();
check('05-reload-same-project', !s.noProject && s.hash === '#/project/' + encodeURIComponent(projectId) + '/scenes' && s.name === projectName && s.scriptLen > 0,
  { hash: s.hash, name: s.name, scriptLen: s.scriptLen });
await page.screenshot({ path: SHOT('05-after-reload') });

const goBackHash = async (want) => {
  // 纯 hash 前进/后退不产生文档导航，Playwright 的 goBack 会等超时；直接调 history 再等 hash 变过来
  await page.evaluate(() => history.back());
  await page.waitForFunction((w) => location.hash === w, want, { timeout: 5000 });
  await page.waitForTimeout(500);
};
const goForwardHash = async (want) => {
  await page.evaluate(() => history.forward());
  await page.waitForFunction((w) => location.hash === w, want, { timeout: 5000 });
  await page.waitForTimeout(500);
};
const renderHash = '#/project/' + encodeURIComponent(projectId) + '/render';
const scenesHash = '#/project/' + encodeURIComponent(projectId) + '/scenes';

// 6. 后退：回到 render 子路径；再后退：回到项目根路径
await goBackHash(renderHash);
s = await state();
check('06-back-to-render', s.hash === renderHash && s.renderPane && !s.noProject, { hash: s.hash });
await goBackHash('#/project/' + encodeURIComponent(projectId));
s = await state();
check('07-back-to-project-root', s.hash === '#/project/' + encodeURIComponent(projectId) && !s.noProject, { hash: s.hash });

// 7. 前进：回到 render，再前进：回到 scenes
await goForwardHash(renderHash);
s = await state();
check('08-forward-to-render', s.hash.endsWith('/render') && s.renderPane, { hash: s.hash });
await goForwardHash(scenesHash);
s = await state();
check('09-forward-to-scenes', s.hash.endsWith('/scenes') && !s.noProject, { hash: s.hash });
await page.screenshot({ path: SHOT('06-forward-scenes') });

// 8. 顶栏主页：回主页，hash #/home；后退：回到项目页
await page.click('#globalHomeBtn');
await page.waitForTimeout(800);
s = await state();
check('10-topbar-home', s.home && s.noProject && s.hash === '#/home' && s.homeBtnActive, { hash: s.hash });
await page.screenshot({ path: SHOT('07-home-after-back') });
await goBackHash(scenesHash);
s = await state();
check('11-back-from-home-to-project', !s.noProject && s.hash.endsWith('/scenes'), { hash: s.hash });

// 9. 直达子路径：新加载 #/project/<id>/render，直接进项目且渲染面板可见
await page.goto(BASE + '#/project/' + encodeURIComponent(projectId) + '/render', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
s = await state();
check('12-direct-render-url', !s.noProject && s.renderPane && s.name === projectName, { hash: s.hash, name: s.name });
await page.screenshot({ path: SHOT('08-direct-render') });

// 10. 无效项目 ID：回主页并给提示
await page.goto(BASE + '#/project/this-project-does-not-exist-123', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
s = await state();
check('13-invalid-id-home-with-toast', s.home && s.noProject && s.hash === '#/home' && s.toast.includes('不存在'), { hash: s.hash, toast: s.toast });
await page.screenshot({ path: SHOT('09-invalid-id') });

// 11. 未知 hash：回主页并提示
await page.goto(BASE + '#/something-else', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
s = await state();
check('14-unknown-hash-home', s.home && s.noProject && s.toast.includes('打不开'), { hash: s.hash, toast: s.toast });

// 12. 最近项目：下拉点第一项，走路由进项目
await page.click('#recentProjectsBtn');
await page.waitForTimeout(500);
await page.click('#recentList .recent-item');
await page.waitForFunction(() => !document.body.classList.contains('no-project'), null, { timeout: 5000 });
await page.waitForTimeout(500);
s = await state();
check('15-recent-opens-via-route', !s.noProject && s.hash.startsWith('#/project/'), { hash: s.hash, name: s.name });
await page.screenshot({ path: SHOT('10-recent-project') });

const failed = Object.entries(results).filter(([, v]) => !v.pass).map(([k]) => k);
console.log(JSON.stringify({ results, errors, known404s, failed }, null, 2));
await browser.close();
process.exit(failed.length || errors.length ? 1 : 0);
