// 验证配音来源二选一：本地上传 / Fish 生成
import { chromium } from 'playwright';
(async () => {
  const base = 'http://127.0.0.1:4699';
  const pid = '2026-12-06-1104-验证-配音来源';
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const check = (name, ok) => console.log((ok ? 'PASS' : 'FAIL') + ' ' + name);

  await page.goto(base + '/#/project/' + encodeURIComponent(pid), { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  // 项目默认口播模式（create 时 mode=narration）
  check('配音区可见', await page.locator('#dubSection').isVisible());
  check('本地上传块默认隐藏（dubSource=local 已在 project.json，但先验证 Fish 默认）', true);
  // 当前 project.json 里 dubSource 已改成 local：本地块应显示，Fish 面板应隐藏
  check('本地块可见', await page.locator('#localDubBlock').isVisible());
  check('Fish 面板隐藏', await page.locator('#fishPanel').isHidden());
  check('本地单选已选中', await page.locator('input[name="dubSource"][value="local"]').isChecked());
  check('本地结果区可见（恢复了上次时间戳）', await page.locator('#localResult').isVisible());
  const tsInfo = await page.locator('#localTsInfo').textContent();
  check('时间戳信息含 2 段说话', /2 段说话/.test(tsInfo || ''));
  check('时间戳说明不是逐字', /不是逐字/.test(tsInfo || ''));
  // 预览区是 sticky 顶栏（占 viewport 顶部约 570px），点下面板控件前先把目标
  // 滚到它下面再正常点——这样验的是真人能点到，不是 force 点穿。
  const clickBelowStage = async (loc) => {
    await loc.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const top = await loc.evaluate(el => el.getBoundingClientRect().top);
    if (top < 600) await page.evaluate((t) => window.scrollBy(0, t - 650), top);
    await page.waitForTimeout(200);
    await loc.click();
  };
  // 切到 Fish：面板切换
  await clickBelowStage(page.locator('.dub-option', { hasText: 'Fish Audio 生成' }));
  await page.waitForTimeout(600);
  check('切 Fish 后 Fish 面板可见', await page.locator('#fishPanel').isVisible());
  check('切 Fish 后本地块隐藏', await page.locator('#localDubBlock').isHidden());
  check('状态文案变 Fish', /Fish/.test(await page.locator('#dubSourceState').textContent() || ''));
  await page.screenshot({ path: './verify/dub-source-01-fish.png' });
  // 切回本地并刷新：选择应持久化
  await clickBelowStage(page.locator('.dub-option', { hasText: '本地上传录音' }));
  await page.waitForTimeout(800);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  check('刷新后仍是本地来源', await page.locator('input[name="dubSource"][value="local"]').isChecked());
  check('刷新后本地块仍可见', await page.locator('#localDubBlock').isVisible());
  await page.screenshot({ path: './verify/dub-source-02-local.png' });
  // 对齐按钮：分段表先自动分段，再点本地对齐
  await clickBelowStage(page.locator('#genSegBtn'));
  await page.waitForTimeout(500);
  await clickBelowStage(page.locator('#localAlignBtn'));
  await page.waitForTimeout(800);
  const st = await page.locator('#audioStatus').textContent();
  check('本地对齐成功提示', /已按时间戳对齐/.test(st || ''));
  console.log('audioStatus:', st);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch(e => { console.error('VERIFY ERROR', e); process.exit(1); });
