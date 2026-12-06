// 位置专项验证：脚本生成输入行是否在脚本框正上方、同一脚本区内紧贴
import { chromium } from 'playwright';
import fs from 'node:fs';
const PORT = process.env.AVT_PORT || '4699';
const BASE = `http://127.0.0.1:${PORT}/`;
const OUT = new URL('.', import.meta.url).pathname;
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
try {
  const pr = await api('api/projects', { name: '验证-脚本位置' });
  const pid = pr.j.id;
  check('新建验证项目', !!pid);
  await page.goto(BASE + '#/project/' + pid, { waitUntil: 'networkidle' });
  await sleep(1500);
  await page.click('#modeNarration');
  await sleep(800);
  const geo = await page.evaluate(() => {
    const panel = document.querySelector('#scriptGenPanel');
    const row = document.querySelector('.script-gen-row');
    const ta = document.querySelector('#narration');
    const hero = document.querySelector('#scriptHero');
    const pr2 = panel.getBoundingClientRect(), rr = row.getBoundingClientRect(), tr = ta.getBoundingClientRect(), hr = hero.getBoundingClientRect();
    const cs = getComputedStyle(panel);
    return {
      panelAboveTextarea: pr2.bottom <= tr.top,
      gapPx: Math.round(tr.top - pr2.bottom),
      rowAboveTextarea: rr.bottom <= tr.top,
      bothInHero: hero.contains(panel) && hero.contains(ta),
      panelBg: cs.backgroundColor, panelBorder: cs.borderTopWidth + '/' + cs.borderTopStyle,
      panelVisible: getComputedStyle(panel).display !== 'none',
      hintBelowTextarea: document.querySelector('.script-gen-hint').getBoundingClientRect().top > tr.bottom,
      hintText: document.querySelector('.script-gen-hint').textContent.slice(0, 20),
    };
  });
  console.log(JSON.stringify(geo, null, 2));
  check('输入行在脚本框上方', geo.panelAboveTextarea && geo.rowAboveTextarea);
  check('间距紧凑 (<=12px)', geo.gapPx <= 12, 'gap=' + geo.gapPx + 'px');
  check('两者同在 #scriptHero 内', geo.bothInHero);
  check('面板无独立卡片底色/边框', geo.panelBg === 'rgba(0, 0, 0, 0)' && geo.panelBorder.startsWith('0px'), geo.panelBg + ' ' + geo.panelBorder);
  check('说明文字移到脚本框下方', geo.hintBelowTextarea, geo.hintText);
  await page.locator('#scriptHero').screenshot({ path: OUT + '01-script-area.png' });
  await page.screenshot({ path: OUT + '02-narration-full.png' });
  await page.click('#modeShowcase');
  await sleep(800);
  const hidden = await page.evaluate(() => getComputedStyle(document.querySelector('#scriptGenPanel')).display === 'none');
  check('展示片模式下入口隐藏', hidden);
  await page.locator('#scriptHero').screenshot({ path: OUT + '03-showcase-hidden.png' });
  check('无页面报错', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  try {
    const list = await (await fetch(BASE + 'api/projects')).json();
    for (const p of (list.projects || []).filter(x => String(x.name || '').startsWith('验证-脚本位置'))) fs.rmSync('projects/' + p.id, { recursive: true, force: true });
  } catch (e) { console.log('cleanup note: ' + e.message); }
}
console.log(failures === 0 ? 'POS VERIFY PASSED' : `POS VERIFY FAILED (${failures} 项)`);
process.exit(failures === 0 ? 0 : 1);
