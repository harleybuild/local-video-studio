// verify/fish-config-restructure-verify.mjs — Fish 配音配置重构验证（2026-12-06）
//   结构：Fish Key 全局（顶栏「模型设置」弹窗，fish-config.json 只存 Key）
//         音色按项目（project.json 的 fishVoiceId，默认 18 技术教程男声）
// 跑法：先起两个服务——
//   AVT_PORT=4651 python3 server.py                                  （正常：本机已登记 Fish 连接）
//   FISH_TTS_HELPER=/tmp/no-such-helper.py AVT_PORT=4652 python3 server.py （无连接、无 Key：看“未配”）
// 再跑：AVT_BASE=http://127.0.0.1:4651/ AVT_NOKEY_BASE=http://127.0.0.1:4652/ node verify/fish-config-restructure-verify.mjs
// 注意：脚本会在全局弹窗里存一个假 Fish Key（sk-test-verify-only）只为验证“已配”
// 显示和落盘格式，跑完必须由操作者删掉 fish-config.json（脚本最后会提醒，
// 不自动删，避免误删 Harley 真实配好的 Key）。正式配音不在验证里（付费）。
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.AVT_BASE || 'http://127.0.0.1:4651/';
const NOKEY_BASE = process.env.AVT_NOKEY_BASE || 'http://127.0.0.1:4652/';
const OUT = (process.env.AVT_OUT || new URL('.', import.meta.url).pathname).replace(/\/$/, '') + '/';
const ROOT = new URL('..', import.meta.url).pathname;
const DEFAULT_VOICE = '2384964f6e6e4ea2a23b6c66a285c15f';
const VOICE_A = 'voice-test-aaa-111';
const VOICE_B = 'voice-test-bbb-222';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const browser = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', m => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
const fail = msg => { throw new Error(msg); };
async function openProjectByName(base, name) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await page.evaluate(n => { [...document.querySelectorAll('.project-card')].find(el => el.textContent.includes(n))?.click(); }, name);
  await page.waitForFunction(() => document.querySelector('#projectHome').hidden, null, { timeout: 15000 });
  await sleep(800);
}
async function fishPanelState() {
  return page.evaluate(() => ({
    hasKeyInput: !!document.querySelector('#fishPanel #fishApiKey'),
    hasOldSaveBtn: !!document.querySelector('#saveFishConfigBtn'),
    hasVoiceSaveBtn: !!document.querySelector('#saveFishVoiceBtn'),
    hasKeySettingsBtn: !!document.querySelector('#fishKeySettingsBtn'),
    chip: document.querySelector('#fishConfigState')?.textContent,
    keyState: document.querySelector('#fishKeyState')?.textContent,
    voice: document.querySelector('#fishVoiceId')?.value,
    voiceState: document.querySelector('#fishVoiceState')?.textContent,
  }));
}
try {
  // ---- 0. 未配状态（4652：无 Key、无助手脚本）----
  const nokeyCfg = await (await fetch(NOKEY_BASE + 'api/fish-config')).json();
  console.log('nokey api:', JSON.stringify(nokeyCfg));
  if (nokeyCfg.configured) fail('4652 应为未配置（无 Key 又无助手脚本），实际 configured=true');
  const p0 = await (await fetch(NOKEY_BASE + 'api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '验证-Fish未配' }) })).json();
  if (!p0.id) fail('4652 新建项目失败：' + JSON.stringify(p0));
  await openProjectByName(NOKEY_BASE, '验证-Fish未配');
  await page.click('#modeNarration');
  await sleep(800);
  const s0 = await fishPanelState();
  console.log('nokey panel:', JSON.stringify(s0));
  if (s0.chip !== '未配置') fail('未配时配音面板 chip 应为“未配置”，实际：' + s0.chip);
  if (!s0.keyState.includes('未配')) fail('未配时应显示“全局 Fish Key：未配”，实际：' + s0.keyState);
  if (s0.hasKeyInput || s0.hasOldSaveBtn) fail('配音面板里不应再有 Key 输入框 / 旧保存按钮');
  await page.evaluate(() => document.querySelector('#fishPanel').scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.screenshot({ path: OUT + 'fish-00-panel-no-key.png' });

  // ---- 1. 全局弹窗含 Fish Key 段（4651）----
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#projectHome:not([hidden])', { timeout: 15000 });
  await page.click('#globalModelSettingsBtn');
  await page.waitForSelector('#modelSettingsModal:not([hidden])', { timeout: 10000 });
  await sleep(800);
  const modal = await page.evaluate(() => ({
    hasFishInput: !!document.querySelector('#fishApiKey'),
    hasFishState: !!document.querySelector('#fishApiKeyState'),
    fishState: document.querySelector('#fishApiKeyState')?.textContent,
    modalText: document.querySelector('#modelSettingsModal').textContent,
    hasGemini: !!document.querySelector('#geminiApiKey'),
  }));
  console.log('modal:', JSON.stringify(modal));
  if (!modal.hasFishInput || !modal.hasFishState) fail('模型设置弹窗里没有 Fish Key 输入框/状态行');
  if (!modal.modalText.includes('Fish Audio')) fail('模型设置弹窗里没有 Fish Audio 段');
  if (!modal.hasGemini) fail('模型设置弹窗里 Gemini Key 段丢了');
  await page.screenshot({ path: OUT + 'fish-01-global-modal.png' });
  // 存一个假 Key（只为验证“已配”显示与落盘；跑完必须删 fish-config.json）
  await page.fill('#fishApiKey', 'sk-test-verify-only');
  await page.click('#savePlannerBtn');
  await page.waitForFunction(() => (document.querySelector('#fishApiKeyState')?.textContent || '').includes('已保存过'), null, { timeout: 10000 });
  const afterSave = await page.evaluate(() => ({ fishState: document.querySelector('#fishApiKeyState')?.textContent, plannerStatus: document.querySelector('#plannerConfigStatus')?.textContent }));
  console.log('after modal save:', JSON.stringify(afterSave));
  const cfgAfter = await (await fetch(BASE + 'api/fish-config')).json();
  console.log('api after save:', JSON.stringify(cfgAfter));
  if (!cfgAfter.has_key) fail('弹窗保存假 Key 后，/api/fish-config 仍说 has_key=false');
  const diskCfg = JSON.parse(fs.readFileSync(ROOT + 'fish-config.json', 'utf8'));
  console.log('fish-config.json on disk:', JSON.stringify(Object.keys(diskCfg)), 'mode:', (fs.statSync(ROOT + 'fish-config.json').mode & 0o777).toString(8));
  if ('reference_id' in diskCfg) fail('fish-config.json 里不应再有 reference_id（音色已按项目存）');
  if (!('fish_api_key' in diskCfg)) fail('fish-config.json 里没有 fish_api_key');
  if ((fs.statSync(ROOT + 'fish-config.json').mode & 0o777) !== 0o600) fail('fish-config.json 权限不是 0600');
  await page.click('#closeModelSettingsBtn');
  await sleep(400);

  // ---- 2. 配音面板：Key 已配显示（4651，项目 A）----
  const pA = await (await fetch(BASE + 'api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '验证-FishA' }) })).json();
  if (!pA.id) fail('新建项目 A 失败');
  await openProjectByName(BASE, '验证-FishA');
  await page.click('#modeNarration');
  await sleep(800);
  const sA = await fishPanelState();
  console.log('project A panel (key set):', JSON.stringify(sA));
  if (!sA.keyState.includes('已配好')) fail('存过 Key 后配音面板应显示“全局 Fish Key：已配好”，实际：' + sA.keyState);
  if (!sA.chip.includes('已接通')) fail('存过 Key 后 chip 应含“已接通”，实际：' + sA.chip);
  if (sA.voice !== DEFAULT_VOICE) fail('新项目音色应默认 18 技术教程男声，实际：' + sA.voice);
  await page.evaluate(() => document.querySelector('#fishPanel').scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.screenshot({ path: OUT + 'fish-02-panel-key-set.png' });

  // ---- 3. 音色按项目保存与隔离 ----
  await page.fill('#fishVoiceId', VOICE_A);
  await page.click('#saveFishVoiceBtn');
  await page.waitForFunction(() => (document.querySelector('#fishVoiceState')?.textContent || '').includes('已保存到本项目'), null, { timeout: 10000 });
  const projA = await (await fetch(BASE + 'api/projects/' + pA.id)).json();
  console.log('project A json fishVoiceId:', projA.fishVoiceId);
  if (projA.fishVoiceId !== VOICE_A) fail('项目 A 的 project.json fishVoiceId 不是 ' + VOICE_A + '，实际：' + projA.fishVoiceId);
  const pB = await (await fetch(BASE + 'api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '验证-FishB' }) })).json();
  if (!pB.id) fail('新建项目 B 失败');
  await openProjectByName(BASE, '验证-FishB');
  await page.click('#modeNarration');
  await sleep(800);
  const sB0 = await fishPanelState();
  console.log('project B panel (fresh):', JSON.stringify(sB0));
  if (sB0.voice !== DEFAULT_VOICE) fail('新项目 B 音色应默认 18 男声、不应继承 A 的音色，实际：' + sB0.voice);
  await page.fill('#fishVoiceId', VOICE_B);
  await page.click('#saveFishVoiceBtn');
  await page.waitForFunction(() => (document.querySelector('#fishVoiceState')?.textContent || '').includes('已保存到本项目'), null, { timeout: 10000 });
  const projB = await (await fetch(BASE + 'api/projects/' + pB.id)).json();
  if (projB.fishVoiceId !== VOICE_B) fail('项目 B 的 fishVoiceId 不是 ' + VOICE_B);
  // 回到 A：音色仍是 A 的
  await openProjectByName(BASE, '验证-FishA');
  await page.click('#modeNarration');
  await sleep(800);
  const sA2 = await fishPanelState();
  console.log('project A panel (reopen):', JSON.stringify(sA2));
  if (sA2.voice !== VOICE_A) fail('重开项目 A 后音色应仍是 ' + VOICE_A + '，实际：' + sA2.voice);
  await page.evaluate(() => document.querySelector('#fishPanel').scrollIntoView({ block: 'start' }));
  await sleep(400);
  await page.screenshot({ path: OUT + 'fish-03-panel-project-a-voice.png' });
  console.log('ALL CHECKS PASSED');
  console.log('NOTE: fish-config.json 里现在是假 Key sk-test-verify-only，跑完务必删掉该文件再收尾；planner-config.json 如为本次新建也一并处理。');
} finally {
  await browser.close();
}
if (errors.length) console.log('console/page errors:', JSON.stringify(errors, null, 2));
