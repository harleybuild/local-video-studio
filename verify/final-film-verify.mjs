// 成片可见性验证：成片卡片 / 资产筛选 / 首页演示说明
// 跑法：server.py 已起在 AVT_PORT（默认 4699）后，node verify/final-film-verify.mjs
// 用已有项目 2026-12-05-0159-vm-film-verify（film.mp4 61s + music.wav），不改它；
// 另建一个空项目验空态，验完删除。
import { chromium } from 'playwright';
import fs from 'node:fs';
const PORT = process.env.AVT_PORT || '4699';
const BASE = `http://127.0.0.1:${PORT}/`;
const OUT = new URL('.', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const FILM_PID = '2026-12-05-0159-vm-film-verify';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
function check(name, ok, extra = '') { console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : '')); if (!ok) failures++; }
async function api(path, body) {
  const r = await fetch(BASE + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  return { status: r.status, j: await r.json().catch(() => ({})) };
}
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
let emptyPid = '';
try {
  // 1. 资产接口：音频/其他字段 + 成片时长
  const a = await api('api/projects/' + FILM_PID + '/assets');
  check('资产接口 200', a.status === 200);
  check('资产含 audio/other 字段', Array.isArray(a.j.audio) && Array.isArray(a.j.other), 'audio=' + (a.j.audio || []).length + ' other=' + (a.j.other || []).length);
  const film = (a.j.film || []).find(f => f.name === 'film.mp4');
  check('film.mp4 时长约 61s', !!film && Math.abs((film.duration || 0) - 61) < 1, 'duration=' + (film && film.duration));
  check('音频含 film/music.wav', (a.j.audio || []).some(f => f.name === 'music.wav'));
  check('其他含 segments.txt', (a.j.other || []).some(f => f.name === 'segments.txt'));

  // 2. 成片卡片
  await page.goto(BASE + '#/project/' + FILM_PID, { waitUntil: 'networkidle' });
  await sleep(1500);
  const card = await page.evaluate(() => {
    const el = document.querySelector('#finalFilmCard');
    const r = el.getBoundingClientRect();
    const v = el.querySelector('video');
    return {
      visible: r.height > 50 && getComputedStyle(el).display !== 'none',
      topInViewport: r.top >= 0 && r.top < 900,
      videoSrc: v ? v.getAttribute('src') : '',
      meta: document.querySelector('#finalFilmMeta').textContent,
      dlHref: document.querySelector('#finalFilmDownload').getAttribute('href'),
      dlAttr: document.querySelector('#finalFilmDownload').hasAttribute('download'),
      openHref: document.querySelector('#finalFilmOpen').getAttribute('href'),
      actionsVisible: !document.querySelector('#finalFilmActions').hidden,
    };
  });
  console.log(JSON.stringify(card, null, 2));
  check('成片卡片可见', card.visible);
  check('成片卡片在首屏', card.topInViewport, 'top=' + JSON.stringify(card));
  check('成片播放器是 film.mp4', card.videoSrc.includes('film.mp4'), card.videoSrc);
  check('成片元数据有时长+生成时间', card.meta.includes('1:01') && card.meta.includes('生成于'), card.meta);
  check('下载按钮带 download', !!card.dlHref && card.dlAttr, card.dlHref);
  check('新标签页打开按钮', !!card.openHref && card.openHref.includes('film.mp4'));
  await page.locator('#finalFilmCard').screenshot({ path: OUT + '01-final-film-card.png' });

  // 3. 资产筛选
  const filters = await page.evaluate(() => [...document.querySelectorAll('#assetsPanel .filter-btn')].map(b => ({ t: b.textContent.trim(), f: b.dataset.filter, active: b.classList.contains('active') })));
  console.log(JSON.stringify(filters));
  check('筛选有 5 个：全部/视频/图片/音频/其他', filters.map(x => x.t).join('/') === '全部/视频/图片/音频/其他', JSON.stringify(filters));
  check('默认选中全部', filters.find(x => x.f === 'all').active);
  async function gridKinds() {
    return page.evaluate(() => [...document.querySelectorAll('#assetsGrid .asset .asset-kind')].map(e => e.textContent.trim()));
  }
  // 等筛选真正生效再断言（资产接口要探时长，固定 sleep 会读到旧渲染）
  async function waitFilter(kind) {
    await page.waitForFunction((k) => {
      const kinds = [...document.querySelectorAll('#assetsGrid .asset .asset-kind')].map(e => e.textContent.trim());
      if (k === 'all') return kinds.length > 0;
      if (k === 'video') return kinds.length > 0 && kinds.every(x => x === '分段' || x === '成片');
      if (k === 'image') return kinds.every(x => x === '图片');
      if (k === 'audio') return kinds.length > 0 && kinds.every(x => x === '音频');
      if (k === 'other') return kinds.length > 0 && kinds.every(x => x === '其他');
      return false;
    }, kind, { timeout: 15000 });
  }
  const allKinds = await gridKinds();
  check('默认全部显示多类资产', new Set(allKinds).size >= 3, [...new Set(allKinds)].join(','));
  await page.evaluate(() => document.querySelector('.filter-btn[data-filter="video"]').click()); await waitFilter('video');
  const vKinds = await gridKinds();
  check('筛视频只剩视频', vKinds.length > 0 && vKinds.every(k => k === '分段' || k === '成片'), vKinds.slice(0, 5).join(',') + ' 共' + vKinds.length);
  await page.evaluate(() => document.querySelector('.filter-btn[data-filter="audio"]').click()); await waitFilter('audio');
  const auKinds = await gridKinds();
  check('筛音频只剩音频', auKinds.length > 0 && auKinds.every(k => k === '音频'), auKinds.join(','));
  await page.locator('#assetsPanel').screenshot({ path: OUT + '02-assets-filter-audio.png' });
  await page.evaluate(() => document.querySelector('.filter-btn[data-filter="other"]').click()); await waitFilter('other');
  const oKinds = await gridKinds();
  check('筛其他只剩其他', oKinds.length > 0 && oKinds.every(k => k === '其他'), oKinds.join(','));
  await page.evaluate(() => document.querySelector('.filter-btn[data-filter="image"]').click()); await waitFilter('image');
  const imKinds = await gridKinds();
  check('筛图片只剩图片或空态', imKinds.every(k => k === '图片'), imKinds.join(',') || '空态');
  await page.evaluate(() => document.querySelector('.filter-btn[data-filter="all"]').click()); await waitFilter('all');

  // 4. 首页演示说明
  await page.goto(BASE + '#/home', { waitUntil: 'networkidle' });
  await sleep(1200);
  const demo = await page.evaluate(() => {
    const badge = document.querySelector('.demo-badge');
    const txt = document.querySelector('.demo-text').textContent;
    return { badge: badge ? badge.textContent.trim() : '', hasNotYours: txt.includes('不是你的成片'), hasOwnFilm: txt.includes('你自己的成片') };
  });
  console.log(JSON.stringify(demo));
  check('演示卡有官方示例徽标', demo.badge.includes('官方示例'));
  check('演示说明写清不是你的成片', demo.hasNotYours && demo.hasOwnFilm);
  await page.locator('.demo-card').screenshot({ path: OUT + '03-home-demo.png' });

  // 5. 空项目空态
  const pr = await api('api/projects', { name: '验证-成片空态' });
  emptyPid = pr.j.id;
  check('新建空项目', !!emptyPid);
  await page.goto(BASE + '#/project/' + emptyPid, { waitUntil: 'networkidle' });
  await sleep(1500);
  const empty = await page.evaluate(() => ({
    body: document.querySelector('#finalFilmBody').textContent,
    actionsHidden: document.querySelector('#finalFilmActions').hidden,
    gridEmpty: document.querySelector('#assetsGrid').textContent.includes('还没有资产'),
  }));
  check('空项目成片卡片显示空态', empty.body.includes('还没有成片') && empty.actionsHidden, empty.body.slice(0, 40));
  check('空项目资产区显示空态', empty.gridEmpty);
  await page.locator('#finalFilmCard').screenshot({ path: OUT + '04-final-film-empty.png' });

  check('无页面报错', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  if (emptyPid) { try { fs.rmSync('projects/' + emptyPid, { recursive: true, force: true }); } catch (e) {} }
}
console.log(failures === 0 ? 'FINAL-FILM VERIFY PASSED' : `FINAL-FILM VERIFY FAILED (${failures} 项)`);
process.exit(failures === 0 ? 0 : 1);
