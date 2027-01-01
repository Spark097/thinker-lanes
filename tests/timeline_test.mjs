import test from 'node:test';
import assert from 'node:assert/strict';
import { timeX, yearAt, geometry, zoom, pan, maxFocusStart, rightYear } from '../web/engine/timeline.js';

// 用与任何数据包无关的测试范围
const RANGE = [1000, 1125];
const base = (over = {}) => ({ focusStart: 1060, focusSpan: 30, range: RANGE, width: 844, left: 64, leftStrip: (844 - 64) * 0.18, ...over });
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

const cases = [
  base(),
  base({ focusStart: RANGE[0] }),
  base({ focusStart: 1003 }),
  base({ focusSpan: 10, focusStart: 1100 }),
  base({ focusSpan: 60, focusStart: 1040 }),
  base({ width: 390, focusStart: 1080 }),
  base({ width: 1440, left: 130, leftStrip: (1440 - 130) * 0.18 }),
];

test('timeX 单调递增', () => {
  for (const p of cases) {
    let prev = -Infinity;
    for (let y = RANGE[0]; y <= RANGE[1]; y += 0.25) {
      const x = timeX(y, p);
      assert.ok(x > prev, `不单调 at ${y}`);
      prev = x;
    }
  }
});

test('起始年在压缩带最左边', () => {
  for (const p of cases) close(timeX(RANGE[0], p), p.left);
});

test('focusStart 正好在交界线上', () => {
  for (const p of cases) close(timeX(p.focusStart, p), geometry(p).boundaryX);
});

test('焦点段从起始年开始时，压缩带宽度为 0', () => {
  assert.equal(geometry(base({ focusStart: RANGE[0] })).s, 0);
});

test('压缩带随焦点起点连续增长，最宽不超过 leftStrip', () => {
  let prev = 0;
  for (let v = RANGE[0]; v <= 1090; v += 0.1) {
    const g = geometry(base({ focusStart: v }));
    assert.ok(g.s >= prev - 1e-9 && g.s - prev < 1.5, `跳变 at ${v}: ${prev} → ${g.s}`);
    assert.ok(g.s <= g.S + 1e-9);
    prev = g.s;
  }
});

test('压缩带长满后，focusStart + focusSpan 在屏幕右边缘', () => {
  for (const p of cases) {
    const g = geometry(p);
    if (!g.full) continue;
    close(timeX(p.focusStart + p.focusSpan, p), p.width);
  }
  assert.ok(geometry(base()).full);
});

test('yearAt 是 timeX 的反函数', () => {
  for (const p of cases) for (let y = RANGE[0]; y <= RANGE[1]; y += 7) close(yearAt(timeX(y, p), p), y, 1e-6);
});

test('焦点起点最大时，右边缘正好是结束年', () => {
  for (const p of cases) {
    const v = maxFocusStart(p);
    close(rightYear({ ...p, focusStart: v }), RANGE[1], 1e-6);
  }
});

test('捏合前后锚点年份的 x 不变（未碰到起止年时）', () => {
  const p = base({ focusStart: 1040 });
  const g = geometry(p);
  for (const ax of [g.boundaryX + 10, 400, 600, 800]) {
    for (const span of [12, 20, 45, 58]) {
      const ay = yearAt(ax, p);
      const np = zoom(p, ax, span);
      assert.equal(np.focusSpan, span);
      close(timeX(ay, np), ax, 1e-6);
    }
  }
});

test('捏合锚点在压缩带里时，以交界年为锚点', () => {
  const p = base();
  const g = geometry(p);
  const np = zoom(p, p.left + 10, 20);
  close(timeX(p.focusStart, np), g.boundaryX, 1e-6);
});

test('捏合跨度夹在 10–60', () => {
  assert.equal(zoom(base(), 400, 3).focusSpan, 10);
  assert.equal(zoom(base(), 400, 200).focusSpan, 60);
});

test('平移：内容跟手，且夹在起止年内', () => {
  const p = base();
  const ax = 500;
  const ay = yearAt(ax, p);
  close(timeX(ay, pan(p, -37)), ax - 37, 1e-6);
  assert.equal(pan(p, 1e6).focusStart, RANGE[0]);
  close(pan(p, -1e6).focusStart, maxFocusStart(p), 1e-6);
});

// ---- 压缩带里的关键年 ----
const KEYS = [1026, 1041, 1059, 1070, 1082];
const kp = (over = {}) => base({ stripKnots: KEYS, knotGap: 30, focusStart: 1095, ...over });

test('有关键年时 timeX 仍单调、yearAt 仍是反函数', () => {
  for (const p of [kp(), kp({ focusStart: 1060 }), kp({ width: 390 }), kp({ focusStart: 1003 })]) {
    let prev = -Infinity;
    for (let y = RANGE[0]; y <= RANGE[1]; y += 0.25) {
      const x = timeX(y, p);
      assert.ok(x > prev, `不单调 at ${y}`);
      prev = x;
    }
    for (let y = RANGE[0]; y <= RANGE[1]; y += 3) close(yearAt(timeX(y, p), p), y, 1e-6);
    close(timeX(RANGE[0], p), p.left);
    close(timeX(p.focusStart, p), geometry(p).boundaryX);
  }
});

test('压缩带放得下时，相邻关键年至少隔 knotGap', () => {
  const p = kp({ knotGap: 25 });
  const xs = KEYS.map((k) => timeX(k, p));
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 25 - 1e-6, `${KEYS[i - 1]}–${KEYS[i]} 只隔 ${xs[i] - xs[i - 1]}`);
});

test('关键年滑进压缩带时画面不跳', () => {
  for (const k of KEYS) {
    const a = kp({ focusStart: k - 1e-4 });
    const b = kp({ focusStart: k + 1e-4 });
    for (const y of [RANGE[0] + 5, ...KEYS, k + 10]) assert.ok(Math.abs(timeX(y, a) - timeX(y, b)) < 0.05, `跳变 at ${k}, year ${y}`);
  }
});
