// Playwright：4 张截图 + 手机横屏手势测试
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('..', import.meta.url).pathname;
const outDir = join(root, 'out/shots');
mkdirSync(outDir, { recursive: true });

const server = await serve(join(root, 'web'));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const errors = [];

async function open(viewport, query = '', opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(base + query);
  await page.waitForSelector('html[data-ready="1"]');
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

const phoneL = { width: 844, height: 390 };
const mobile = { isMobile: true, hasTouch: true };
const shots = [
  ['1-phone-landscape-1789.png', phoneL, '', mobile],
  ['2-phone-landscape-1840-1870.png', phoneL, '?start=1840&span=30', mobile],
  ['3-phone-portrait.png', { width: 390, height: 844 }, '', mobile],
  ['4-desktop-1440.png', { width: 1440, height: 900 }, '', {}],
  ['6-phone-portrait-end.png', { width: 390, height: 844 }, '?start=1884', mobile],
];
for (const [name, vp, q, opts] of shots) {
  const { ctx, page } = await open(vp, q, opts);
  await page.screenshot({ path: join(outDir, name) });
  console.log('shot', name);
  await ctx.close();
}

// ---- 手势：手机横屏从 1789 滑到 1914 ----
{
  const { ctx, page } = await open(phoneL, '', mobile);
  const pack = await page.evaluate(() => window.__tl.pack);
  const [start, end] = pack.range;
  let swipes = 0;
  let prev = -1;
  // 单指向左滑（用指针事件，和触摸走同一条代码路径）
  while (swipes < 60) {
    const s = await page.evaluate(() => window.__tl.state.focusStart);
    if (s === prev) break;
    prev = s;
    await page.mouse.move(700, 200);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(700 - i * 50, 200 + i * 2);
    await page.mouse.up();
    await page.waitForTimeout(700); // 等惯性停下
    swipes++;
  }
  const endState = await page.evaluate(() => window.__tl.state);
  const rightEdge = await page.evaluate(async () => {
    const t = await import('./engine/timeline.js');
    const r = await import('./engine/render.js');
    return t.rightYear(r.timeParams(window.__tl.state, window.__tl.pack, window.__tl.layout));
  });
  console.log(`swipe: ${swipes} 次滑到 focusStart=${endState.focusStart.toFixed(1)}，右边缘=${rightEdge.toFixed(1)}`);
  assert.ok(Math.abs(rightEdge - end) < 0.5, '没能滑到结束年');
  await page.screenshot({ path: join(outDir, '5-phone-landscape-end.png') });

  // 纵向滑动不应平移（方向锁定）
  const before = await page.evaluate(() => window.__tl.state.focusStart);
  await page.mouse.move(400, 100);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(400 + i, 100 + i * 25);
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__tl.state.focusStart), before, '纵向滑动误触发平移');

  // 帧间隔：连续 120 次移动，每次等一帧
  const frame = await page.evaluate(async () => {
    const svg = document.getElementById('stage');
    const fire = (type, x, id = 1) => svg.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: 200, pointerType: 'touch', bubbles: true }));
    fire('pointerdown', 200);
    const t0 = performance.now();
    for (let i = 1; i <= 120; i++) {
      fire('pointermove', 200 + i * 4);
      await new Promise(requestAnimationFrame);
    }
    const dt = (performance.now() - t0) / 120;
    fire('pointerup', 680);
    return dt;
  });
  console.log(`平均帧间隔 ${frame.toFixed(1)}ms`);
  assert.ok(frame < 25, '拖动掉帧');

  // 双指捏合：锚点年份位置不变
  await page.evaluate(() => {});
  const pinch = await page.evaluate(async () => {
    const t = await import('./engine/timeline.js');
    const r = await import('./engine/render.js');
    const P = () => r.timeParams(window.__tl.state, window.__tl.pack, window.__tl.layout);
    const svg = document.getElementById('stage');
    // 先回到中段
    const fire = (type, id, x) => svg.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: 200, pointerType: 'touch', bubbles: true }));
    fire('pointerdown', 1, 200);
    for (let i = 1; i <= 20; i++) fire('pointermove', 1, 200 + i * 20);
    fire('pointercancel', 1, 600);
    await new Promise(requestAnimationFrame);
    const mid = 500;
    const y0 = t.yearAt(mid, P());
    const span0 = window.__tl.state.focusSpan;
    fire('pointerdown', 2, mid - 40);
    fire('pointerdown', 3, mid + 40);
    for (let i = 1; i <= 10; i++) {
      fire('pointermove', 2, mid - 40 - i * 8);
      fire('pointermove', 3, mid + 40 + i * 8);
    }
    fire('pointerup', 2, mid - 120);
    fire('pointerup', 3, mid + 120);
    await new Promise(requestAnimationFrame);
    return { drift: t.timeX(y0, P()) - mid, span0, span1: window.__tl.state.focusSpan };
  });
  console.log(`捏合：跨度 ${pinch.span0} → ${pinch.span1.toFixed(1)}，锚点漂移 ${pinch.drift.toFixed(2)}px`);
  assert.ok(pinch.span1 < pinch.span0, '张开手指没有放大');
  assert.ok(Math.abs(pinch.drift) < 1, '捏合锚点漂移');
  await ctx.close();
}

await browser.close();
server.close();
assert.deepEqual(errors, [], '页面报错');
console.log('截图写到 out/shots/');
