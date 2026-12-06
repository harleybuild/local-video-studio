// verify/script-gen-verify.mjs — 脚本生成端到端验证（Mock OpenAI 兼容接口）
// 跑法：server.py 已起在 AVT_PORT（默认 4699）后，node verify/script-gen-verify.mjs
// Mock 模型返回固定 3 段脚本（带 2 秒延迟，用来验生成中按钮置灰）。
// 验证完删掉测试用的 planner-config.json 和测试项目。
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';

const PORT = process.env.AVT_PORT || '4699';
const BASE = `http://127.0.0.1:${PORT}/`;
const MOCK_PORT = 4721;
const OUT = new URL('.', import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
let failures = 0;
function check(name, ok, extra = '') {
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
  if (!ok) failures++;
}

const SCRIPT = [
  '一张游戏显卡，真的能装下 748B 的大模型吗？你先别信，数字对不上。',
  '官方权重 510GB，显卡只有 24GB，差了 20 多倍，大头其实坐在 468GB 内存里，显卡只负责算。',
  '所以标题没骗你，但也没说全：能跑，和跑得快，是两回事，首 token 要等 196 秒。',
].join('\n\n');

const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: SCRIPT } }] }));
    }, 2000); // 故意慢 2 秒，验生成中按钮置灰
  });
});
await new Promise(r => mock.listen(MOCK_PORT, '127.0.0.1', r));

const hadConfig = fs.existsSync('planner-config.json');
async function api(path, body) {
  const r = await fetch(BASE + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : undefined);
  return { status: r.status, j: await r.json().catch(() => ({})) };
}

try {
  // 1. 未配置模型：明确报错，不静默
  let r = await api('api/generate-script', { topic: '748B 模型塞进一张 4090', scenes: 3 });
  check('未配置模型返回 400 planner_not_configured', r.status === 400 && r.j.error_code === 'planner_not_configured', 'status=' + r.status + ' code=' + r.j.error_code);

  // 2. 配 Mock OpenAI 兼容接口
  r = await api('api/planner-config', { provider: 'openai', openai_model: 'mock-model', openai_base_url: `http://127.0.0.1:${MOCK_PORT}` });
  check('保存 Mock 模型配置', r.status === 200 && r.j.configured === true, JSON.stringify(r.j));

  // 3. 指定 3 场
  r = await api('api/generate-script', { topic: '748B 模型塞进一张 4090，到底是真是假', scenes: 3 });
  check('指定 3 场返回 3 段', r.status === 200 && r.j.scenes.length === 3, 'status=' + r.status + ' n=' + (r.j.scenes || []).length);
  check('每段对应一场、无序号', r.j.scenes.every(s => !/^\d+[.、]/.test(s)));
  check('字数统计一致', r.j.chars === r.j.script.replace(/\s/g, '').length, 'chars=' + r.j.chars);

  // 4. 场数留空 = 自动
  r = await api('api/generate-script', { topic: '748B 模型塞进一张 4090' });
  check('场数留空自动返回多段', r.status === 200 && r.j.scenes.length >= 2, 'n=' + (r.j.scenes || []).length);

  // 5. 主题太短 / 场数越界
  r = await api('api/generate-script', { topic: 'a' });
  check('主题太短返回 400', r.status === 400);
  r = await api('api/generate-script', { topic: '748B 模型塞进一张 4090', scenes: 99 });
  check('场数 99 返回 400', r.status === 400);

  // 6. UI：建项目 -> 口播模式下面板可见，展示片模式下隐藏
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('status of 400')) errors.push('[console] ' + m.text()); });
  page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
  const pr = await api('api/projects', { name: '验证-脚本生成' });
  const pid = pr.j.id;
  check('新建验证项目', !!pid, 'id=' + pid);
  await page.goto(BASE + '#/project/' + pid, { waitUntil: 'networkidle' });
  await sleep(1500);
  await page.click('#modeNarration');
  await sleep(800);
  const panelVisible = await page.evaluate(() => {
    const el = document.querySelector('#scriptGenPanel');
    return el && getComputedStyle(el).display !== 'none';
  });
  check('口播模式下面板可见', panelVisible);
  await page.screenshot({ path: OUT + 'script-gen-01-narration.png' });
  await page.click('#modeShowcase');
  await sleep(800);
  const panelHidden = await page.evaluate(() => {
    const el = document.querySelector('#scriptGenPanel');
    return el && getComputedStyle(el).display === 'none';
  });
  check('展示片模式下面板隐藏', panelHidden);
  await page.click('#modeNarration');
  await sleep(500);

  // 7. 生成：按钮置灰 + 显眼运行提示，完成后脚本填入并自动分段
  // 先清空脚本框，免得覆盖确认框弹出来挡住生成
  await page.fill('#narration', '');
  await page.fill('#scriptGenTopic', '748B 模型塞进一张 4090，到底是真是假');
  await page.fill('#scriptGenScenes', '3');
  await page.click('#scriptGenBtn');
  await sleep(600);
  const mid = await page.evaluate(() => ({
    disabled: document.querySelector('#scriptGenBtn').disabled,
    label: document.querySelector('#scriptGenBtn').textContent,
    status: document.querySelector('#scriptGenStatus').textContent,
    statusClass: document.querySelector('#scriptGenStatus').className,
  }));
  check('生成中按钮置灰', mid.disabled);
  check('生成中按钮文案变“写脚本中…”', mid.label.includes('写脚本中'), mid.label);
  check('生成中显眼提示', mid.status.includes('正在写脚本') && mid.statusClass.includes('running'), mid.status);
  await page.waitForFunction(() => {
    const el = document.querySelector('#scriptGenStatus');
    return el && el.className.includes('ok');
  }, { timeout: 30000 });
  const after = await page.evaluate(() => ({
    script: document.querySelector('#narration').value,
    segs: document.querySelectorAll('#segBody tr').length,
    status: document.querySelector('#scriptGenStatus').textContent,
  }));
  check('脚本框填入 3 段', after.script.split(/\n\s*\n/).filter(Boolean).length === 3, 'paras=' + after.script.split(/\n\s*\n/).filter(Boolean).length);
  check('自动分段 3 段', after.segs === 3, 'segs=' + after.segs);
  check('完成提示写清段数', after.status.includes('3 段脚本'), after.status);
  await page.screenshot({ path: OUT + 'script-gen-02-done.png' });

  // 8. 报错路径：把配置改回未配置，点生成应明确报错
  await api('api/planner-config', { provider: 'openai', openai_model: '', openai_base_url: `http://127.0.0.1:${MOCK_PORT}` });
  await page.fill('#narration', '');
  await page.click('#scriptGenBtn');
  await page.waitForFunction(() => {
    const el = document.querySelector('#scriptGenStatus');
    return el && el.className.includes('err');
  }, { timeout: 30000 });
  const errText = await page.evaluate(() => document.querySelector('#scriptGenStatus').textContent);
  check('模型不通明确报错', errText.includes('还没配置') || errText.includes('没调通') || errText.includes('写脚本没成功'), errText.slice(0, 80));
  await page.screenshot({ path: OUT + 'script-gen-03-error.png' });
  await browser.close();

  check('无意外页面报错', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  mock.close();
  // 清理：恢复配置、删除测试项目
  try {
    if (!hadConfig && fs.existsSync('planner-config.json')) fs.unlinkSync('planner-config.json');
    const list = await (await fetch(BASE + 'api/projects')).json();
    for (const p of (list.projects || []).filter(x => String(x.name || '').startsWith('验证-脚本生成'))) {
      fs.rmSync('projects/' + p.id, { recursive: true, force: true });
    }
  } catch (e) { console.log('cleanup note: ' + e.message); }
}
console.log(failures === 0 ? 'VERIFY PASSED' : `VERIFY FAILED (${failures} 项)`);
process.exit(failures === 0 ? 0 : 1);
