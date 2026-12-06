// verify/one-sentence-verify.mjs — “一句话生成”端到端验证（Mock 分镜模型 + 真实 Fish 试听配音）
// 跑法：server.py 已起在 AVT_PORT（默认 4699）后，node verify/one-sentence-verify.mjs
// Mock 模型返回固定 3 段短脚本（每段约 20 字，成片短、渲染快）+ 按轮次返回分镜 JSON；
// /__control 可让排分镜返回 500，用来验“某步失败停住并报错”。
// Fish 配音走本机已登记的连接（免费试听模型），正式配音只验确认框出现、点取消后停下，不产生扣费。
// 验证完删掉测试项目和临时 planner-config.json。
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';

const PORT = process.env.AVT_PORT || '4699';
const BASE = `http://127.0.0.1:${PORT}/`;
const MOCK_PORT = 4722;
const OUT = new URL('.', import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
let failures = 0;
function check(name, ok, extra = '') {
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
  if (!ok) failures++;
}

const SCRIPT = [
  '一张游戏显卡，真的能装下 748B 大模型吗？你先别信。',
  '权重 510GB，显卡只有 24GB，差了二十多倍。',
  '大头坐在内存里，显卡只负责算，能跑和跑得快是两回事。',
].join('\n\n');
const STYLES = ['01-flat-science.html', '04-whiteboard.html', '02-math.html'];

let failPlan = false;
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    if (req.url === '/__control') {
      try { failPlan = !!JSON.parse(body || '{}').failPlan; } catch (e) {}
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ failPlan }));
      return;
    }
    setTimeout(() => {
      let parsed = {};
      try { parsed = JSON.parse(body || '{}'); } catch (e) {}
      if (parsed.response_format) {
        // 排分镜：按轮次数返回分镜 JSON
        if (failPlan) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'mock plan failure' } }));
          return;
        }
        let n = 3;
        try {
          const user = JSON.parse(parsed.messages[1].content);
          n = (user.rounds || []).length || 3;
        } catch (e) {}
        const scenes = Array.from({ length: n }, (_, i) => ({
          index: i + 1, style: STYLES[i % STYLES.length],
          visual: { kind: 'generic', layout: 'flow', title: '第' + (i + 1) + '场', keyword: '要点',
            nodes: [{ icon: 'chat', label: '节点一', sub: '说明', at: 0 },
                    { icon: 'database', label: '节点二', sub: '说明', at: 1 }],
            edges: [{ from: 0, to: 1, label: '关系' }] },
        }));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ scenes }) } }] }));
        return;
      }
      // 写脚本：固定 3 段
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: SCRIPT } }] }));
    }, 1500); // 故意慢 1.5 秒，验运行中按钮置灰
  });
});
await new Promise(r => mock.listen(MOCK_PORT, '127.0.0.1', r));

const hadConfig = fs.existsSync('planner-config.json');
const savedConfig = hadConfig ? fs.readFileSync('planner-config.json') : null;
async function api(path, body) {
  const r = await fetch(BASE + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : undefined);
  return { status: r.status, j: await r.json().catch(() => ({})) };
}
async function setFailPlan(v) {
  await fetch(`http://127.0.0.1:${MOCK_PORT}/__control`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ failPlan: v }),
  });
}
async function listJobs() {
  return (await api('api/jobs')).j || [];
}
async function openProjectByName(page, name) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await sleep(500);
  await page.evaluate((n) => {
    [...document.querySelectorAll('.project-card, .recent-item')].find(el => el.textContent.includes(n))?.click();
  }, name);
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  await sleep(800);
  await page.click('#modeNarration');
  await sleep(800);
  await page.evaluate(() => document.querySelector('#oneClickPanel')?.scrollIntoView({ block: 'start' }));
  await sleep(400);
}

const createdIds = [];
let autoAcceptDialogs = true;
let lastDialog = '';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('status of 502')) errors.push('[console] ' + m.text()); }); // 测试 C 故意让排分镜返回 502，那次失败请求本身会在控制台留一条资源加载记录，不是产品问题
page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
page.on('dialog', async d => {
  lastDialog = d.message();
  if (autoAcceptDialogs) await d.accept(); else await d.dismiss();
});

try {
  // 0. 配 Mock 分镜模型
  let r = await api('api/planner-config', { provider: 'openai', openai_model: 'mock-model', openai_base_url: `http://127.0.0.1:${MOCK_PORT}` });
  check('保存 Mock 模型配置', r.status === 200 && r.j.configured === true, JSON.stringify(r.j));
  r = await api('api/fish-config');
  check('Fish 配音已接通（本机已登记连接或已配 Key）', r.j.configured === true, JSON.stringify(r.j));

  // ===== 测试 A：全选（写脚本 + 排分镜 + 配音试听 + 生成视频）=====
  let created = await api('api/projects', { name: '验证-一句话-全选' });
  check('新建测试项目 A', !!created.j.id, JSON.stringify(created.j));
  createdIds.push(created.j.id);
  await openProjectByName(page, '验证-一句话-全选');
  const panel = await page.evaluate(() => ({
    visible: !!document.querySelector('#oneClickPanel') && getComputedStyle(document.querySelector('#oneClickPanel')).display !== 'none',
    steps: ['oneClickStepScript', 'oneClickStepPlan', 'oneClickStepDub', 'oneClickStepFilm'].map(id => document.getElementById(id)?.checked),
    dubKind: document.querySelector('input[name="oneClickDubKind"]:checked')?.value,
    btn: document.querySelector('#oneClickBtn')?.textContent,
  }));
  check('一句话面板在口播模式可见', panel.visible, JSON.stringify(panel));
  check('四步默认全勾选，配音默认试听免费', panel.steps.every(Boolean) && panel.dubKind === 'draft', JSON.stringify(panel));
  await page.fill('#oneClickTopic', '748B 模型塞进一张 4090，到底是真是假');
  await page.fill('#oneClickScenes', '3');
  const jobsBeforeA = new Set((await listJobs()).map(j => j.job_id));
  await page.evaluate(() => document.querySelector('#oneClickBtn').click());
  await sleep(1200);
  const midRun = await page.evaluate(() => ({
    btnDisabled: document.querySelector('#oneClickBtn')?.disabled,
    progressVisible: !document.querySelector('#oneClickProgress')?.hidden,
    stepText: document.querySelector('#oneClickStepText')?.textContent,
    topicDisabled: document.querySelector('#oneClickTopic')?.disabled,
  }));
  check('运行中：按钮置灰、进度条可见、有当前步骤', midRun.btnDisabled && midRun.progressVisible && /第 1\/4 步/.test(midRun.stepText || '') && midRun.topicDisabled, JSON.stringify(midRun));
  await page.screenshot({ path: OUT + 'one-sentence-a-running.png' });
  await page.waitForFunction(() => {
    const t = document.querySelector('#oneClickStatus')?.textContent || '';
    return document.querySelector('#oneClickStatus')?.className.includes('ok') || document.querySelector('#oneClickStatus')?.className.includes('err');
  }, null, { timeout: 600000 });
  await sleep(500);
  const doneA = await page.evaluate(() => ({
    status: document.querySelector('#oneClickStatus')?.textContent,
    cls: document.querySelector('#oneClickStatus')?.className,
    btnDisabled: document.querySelector('#oneClickBtn')?.disabled,
    filmVideo: document.querySelector('#jobResult video')?.getAttribute('src') || '',
    scriptParas: document.querySelector('#narration')?.value.split(/\n\s*\n/).filter(Boolean).length,
    segRows: document.querySelectorAll('#segBody tr').length,
  }));
  check('全选跑完：状态成功、按钮恢复', doneA.cls.includes('ok') && doneA.status.includes('跑完了') && !doneA.btnDisabled, JSON.stringify(doneA));
  check('全选跑完：脚本 3 段、分段 3 段、成片视频已出', doneA.scriptParas === 3 && doneA.segRows === 3 && /\.mp4$/.test(doneA.filmVideo), JSON.stringify(doneA));
  const jobsA = (await listJobs()).filter(j => !jobsBeforeA.has(j.job_id));
  check('全选跑完：fish-tts 和 narration 任务都成功', jobsA.some(j => j.kind === 'fish-tts' && j.status === 'done') && jobsA.some(j => j.kind === 'narration' && j.status === 'done'), JSON.stringify(jobsA.map(j => j.kind + ':' + j.status)));
  const filmExists = await page.evaluate(async (pid) => {
    const j = await (await fetch('/api/projects/' + pid + '/assets')).json();
    return (j.film || []).some(f => (f.path || '').endsWith('.mp4'));
  }, created.j.id);
  check('全选跑完：成片文件落在项目 film 目录', filmExists);
  await page.evaluate(() => document.querySelector('#oneClickPanel')?.scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.screenshot({ path: OUT + 'one-sentence-a-done.png' });

  // ===== 测试 B：只勾写脚本 + 排分镜 =====
  created = await api('api/projects', { name: '验证-一句话-脚本分镜' });
  check('新建测试项目 B', !!created.j.id);
  createdIds.push(created.j.id);
  await openProjectByName(page, '验证-一句话-脚本分镜');
  await page.evaluate(() => {
    document.querySelector('#oneClickStepDub').click();
    document.querySelector('#oneClickStepFilm').click();
  });
  await sleep(300);
  const stepsB = await page.evaluate(() => ['oneClickStepScript', 'oneClickStepPlan', 'oneClickStepDub', 'oneClickStepFilm'].map(id => document.getElementById(id)?.checked));
  check('B：只留写脚本 + 排分镜', stepsB[0] && stepsB[1] && !stepsB[2] && !stepsB[3], JSON.stringify(stepsB));
  await page.fill('#oneClickTopic', '748B 模型塞进一张 4090，到底是真是假');
  await page.fill('#oneClickScenes', '3');
  const jobsBeforeB = new Set((await listJobs()).map(j => j.job_id));
  await page.evaluate(() => document.querySelector('#oneClickBtn').click());
  await page.waitForFunction(() => {
    const c = document.querySelector('#oneClickStatus')?.className || '';
    return c.includes('ok') || c.includes('err');
  }, null, { timeout: 180000 });
  await sleep(500);
  const doneB = await page.evaluate(() => ({
    status: document.querySelector('#oneClickStatus')?.textContent,
    cls: document.querySelector('#oneClickStatus')?.className,
    stepText: document.querySelector('#oneClickStepText')?.textContent,
    scriptParas: document.querySelector('#narration')?.value.split(/\n\s*\n/).filter(Boolean).length,
    sceneCards: document.querySelectorAll('#sceneCards .scene-card').length,
  }));
  check('B 跑完：状态成功、步骤头显示全部完成', doneB.cls.includes('ok') && /跑完了/.test(doneB.status || '') && /全部完成/.test(doneB.stepText || ''), JSON.stringify(doneB));
  check('B 跑完：脚本 3 段、分镜表 3 场', doneB.scriptParas === 3 && doneB.sceneCards === 3, JSON.stringify(doneB));
  const jobsB = (await listJobs()).filter(j => !jobsBeforeB.has(j.job_id));
  check('B 跑完：没有发起配音和渲染任务', !jobsB.some(j => j.kind === 'fish-tts' || j.kind === 'narration'), JSON.stringify(jobsB.map(j => j.kind)));
  await page.screenshot({ path: OUT + 'one-sentence-b-done.png' });

  // ===== 测试 D（先跑，复用 B 项目）：正式配音确认框，点取消后停下，不扣费 =====
  await page.evaluate(() => {
    document.querySelector('#oneClickStepScript').click(); // 取消写脚本
    document.querySelector('#oneClickStepPlan').click(); // 取消排分镜
    document.querySelector('#oneClickStepDub').click(); // 勾上配音
    document.querySelector('input[name="oneClickDubKind"][value="publish"]').click();
  });
  await sleep(300);
  autoAcceptDialogs = false;
  lastDialog = '';
  await page.fill('#oneClickTopic', '748B 模型塞进一张 4090，到底是真是假');
  const jobsBeforeD = new Set((await listJobs()).map(j => j.job_id));
  await page.evaluate(() => document.querySelector('#oneClickBtn').click());
  await page.waitForFunction(() => {
    const t = document.querySelector('#oneClickStatus')?.textContent || '';
    return t.includes('点了取消');
  }, null, { timeout: 60000 });
  await sleep(500);
  const doneD = await page.evaluate(() => ({
    status: document.querySelector('#oneClickStatus')?.textContent,
    btnDisabled: document.querySelector('#oneClickBtn')?.disabled,
  }));
  check('D：正式配音弹了二次确认', /s3-pro|付费/.test(lastDialog), lastDialog);
  check('D：点取消后停在配音这一步、按钮恢复', doneD.status.includes('已在“配音”这一步停下') && doneD.status.includes('没扣费') && !doneD.btnDisabled, JSON.stringify(doneD));
  const jobsD = (await listJobs()).filter(j => !jobsBeforeD.has(j.job_id));
  check('D：取消后没有发起 fish-tts 任务（没扣费）', !jobsD.some(j => j.kind === 'fish-tts'), JSON.stringify(jobsD.map(j => j.kind)));
  autoAcceptDialogs = true;
  await page.screenshot({ path: OUT + 'one-sentence-d-cancel.png' });

  // ===== 测试 C：排分镜失败，停住并报错，不继续配音/渲染 =====
  await setFailPlan(true);
  created = await api('api/projects', { name: '验证-一句话-失败' });
  check('新建测试项目 C', !!created.j.id);
  createdIds.push(created.j.id);
  await openProjectByName(page, '验证-一句话-失败');
  await page.fill('#oneClickTopic', '748B 模型塞进一张 4090，到底是真是假');
  await page.fill('#oneClickScenes', '3');
  const jobsBeforeC = new Set((await listJobs()).map(j => j.job_id));
  await page.evaluate(() => document.querySelector('#oneClickBtn').click());
  await page.waitForFunction(() => {
    const c = document.querySelector('#oneClickStatus')?.className || '';
    return c.includes('err');
  }, null, { timeout: 180000 });
  await sleep(500);
  const doneC = await page.evaluate(() => ({
    status: document.querySelector('#oneClickStatus')?.textContent,
    stepText: document.querySelector('#oneClickStepText')?.textContent,
    btnDisabled: document.querySelector('#oneClickBtn')?.disabled,
    fillWidth: document.querySelector('#oneClickFill')?.style.width,
  }));
  check('C：排分镜失败后停在第 2 步并报错', doneC.status.includes('停在“排分镜”这一步'), JSON.stringify(doneC));
  check('C：失败后按钮恢复可点、进度停在第 2 步', !doneC.btnDisabled && doneC.fillWidth === '25%', JSON.stringify(doneC));
  const jobsC = (await listJobs()).filter(j => !jobsBeforeC.has(j.job_id));
  check('C：失败后没有发起配音和渲染任务', !jobsC.some(j => j.kind === 'fish-tts' || j.kind === 'narration'), JSON.stringify(jobsC.map(j => j.kind)));
  await page.screenshot({ path: OUT + 'one-sentence-c-failed.png' });
  await setFailPlan(false);
} catch (e) {
  console.log('FAIL 异常中断: ' + (e && e.message));
  failures++;
  try { await page.screenshot({ path: OUT + 'one-sentence-99-failure.png' }); } catch (e2) {}
} finally {
  await browser.close().catch(() => {});
  mock.close();
  // 清理：删测试项目，恢复 planner-config.json
  for (const pid of createdIds) {
    try { fs.rmSync('projects/' + pid, { recursive: true, force: true }); } catch (e) {}
  }
  try {
    if (hadConfig) fs.writeFileSync('planner-config.json', savedConfig);
    else fs.rmSync('planner-config.json', { force: true });
  } catch (e) {}
}

if (errors.length) {
  console.log('console/page errors:');
  errors.slice(0, 10).forEach(e => console.log('  ' + e));
}
console.log(failures === 0 && !errors.length ? 'ALL PASS' : `FAILURES: ${failures}, console/page errors: ${errors.length}`);
process.exit(failures === 0 && !errors.length ? 0 : 1);
