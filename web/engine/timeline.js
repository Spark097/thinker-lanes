// 时间轴：纯函数，Node 和浏览器都能用。不写死任何年份。
//
// 模型（见 QUESTIONS.md「已定」）：
//   屏幕 = [left, left+s) 压缩带  +  [left+s, width] 线性段
//   线性段密度 D = (W - S) / focusSpan，焦点起点 focusStart 落在交界 left+s。
//   压缩带宽 s 随 (focusStart - 起始年) 从 0 平滑长到 S，长满后不变；
//   压缩带里 [起始年, focusStart] 均匀压扁。
//   s 长满后，focusStart + focusSpan 正好在屏幕右边缘。

export const DEFAULTS = Object.freeze({
  focusSpan: 30,
  minSpan: 10,
  maxSpan: 60,
  stripRatio: 0.18,
  // 压缩带开始增长时的速度 = rampK × 线性密度（<1 保证拖动时内容总在移动）
  rampK: 0.5,
});

export function geometry(p) {
  const left = p.left ?? 0;
  const W = p.width - left;
  const S = p.leftStrip ?? W * DEFAULTS.stripRatio;
  const D = (W - S) / p.focusSpan;
  const k = p.rampK ?? DEFAULTS.rampK;
  // 二次缓出：g(u) = S·(1-(1-u/U)²)，g'(0) = k·D
  const U = S > 0 ? (2 * S) / (k * D) : 0;
  const u = Math.max(0, p.focusStart - p.range[0]);
  const s = S <= 0 ? 0 : u >= U ? S : S * (1 - (1 - u / U) ** 2);
  return { left, W, S, D, U, u, s, boundaryX: left + s, full: S > 0 && u >= U };
}

export function timeX(year, p) {
  const g = geometry(p);
  const start = p.range[0];
  if (year < p.focusStart && g.u > 0) {
    return g.left + ((year - start) / g.u) * g.s;
  }
  return g.boundaryX + (year - p.focusStart) * g.D;
}

export function yearAt(x, p) {
  const g = geometry(p);
  if (x < g.boundaryX && g.s > 0) {
    return p.range[0] + ((x - g.left) / g.s) * g.u;
  }
  return p.focusStart + (x - g.boundaryX) / g.D;
}

/** 屏幕右边缘对应的年份 */
export function rightYear(p) {
  return yearAt(p.width, p);
}

function bisect(f, lo, hi, iters = 60) {
  // f 在 [lo, hi] 上单调不增，找 f(v)=0
  for (let i = 0; i < iters; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 焦点起点的上限：让右边缘正好落在结束年 */
export function maxFocusStart(p) {
  const [start, end] = p.range;
  const at = (v) => rightYear({ ...p, focusStart: v });
  if (at(start) >= end) return start;
  return bisect((v) => end - at(v), start, end);
}

export function clampSpan(span, p = {}) {
  const lo = p.minSpan ?? DEFAULTS.minSpan;
  const hi = p.maxSpan ?? DEFAULTS.maxSpan;
  return Math.min(hi, Math.max(lo, span));
}

export function clampFocus(p) {
  const v = Math.min(maxFocusStart(p), Math.max(p.range[0], p.focusStart));
  return { ...p, focusStart: v };
}

/** 找 focusStart，使 anchorYear 落在屏幕 anchorX；碰到起止年时夹住 */
export function solveFocusStart(anchorYear, anchorX, p) {
  const lo = p.range[0];
  const hi = maxFocusStart(p);
  const f = (v) => timeX(anchorYear, { ...p, focusStart: v }) - anchorX;
  if (f(lo) <= 0) return lo;
  if (f(hi) >= 0) return hi;
  return bisect(f, lo, hi);
}

/** 平移 dx 像素（手指往右 dx>0 → 看更早的年份） */
export function pan(p, dx) {
  const g = geometry(p);
  const ax = g.left + g.W * 0.6; // 永远在线性段内（S ≤ 0.18W 时）
  const ay = yearAt(ax, p);
  return { ...p, focusStart: solveFocusStart(ay, ax + dx, p) };
}

/** 以屏幕 x 处的年份为锚点，把焦点跨度改成 newSpan */
export function zoom(p, anchorX, newSpan) {
  const g = geometry(p);
  let ax = anchorX;
  let ay;
  if (ax < g.boundaryX) {
    ax = g.boundaryX;
    ay = p.focusStart;
  } else {
    ay = yearAt(ax, p);
  }
  const np = { ...p, focusSpan: clampSpan(newSpan, p) };
  return { ...np, focusStart: solveFocusStart(ay, ax, np) };
}

/**
 * 年份刻度。返回 {year, x, region:'strip'|'focus', major, label}
 * label=true 表示想写数字（是否真写由标签避让决定）。
 */
export function ticks(p) {
  const g = geometry(p);
  const [start, end] = p.range;
  const out = [];
  const fine = p.focusSpan <= 15;
  const y0 = Math.ceil(p.focusStart);
  const y1 = Math.min(end, Math.floor(rightYear(p)));
  for (let y = y0; y <= y1; y++) {
    const x = timeX(y, p);
    if (fine) {
      out.push({ year: y, x, region: 'focus', major: y % 10 === 0, label: y % 5 === 0 });
    } else if (y % 5 === 0) {
      out.push({ year: y, x, region: 'focus', major: y % 10 === 0, label: y % 10 === 0 });
    }
  }
  if (g.s > 0.5) {
    // 压缩带：等间隔整十年，步长按放得下选
    out.push({ year: start, x: g.left, region: 'strip', major: true, label: true, edge: 'start' });
    out.push({ year: Math.round(p.focusStart), x: g.boundaryX, region: 'strip', major: true, label: true, edge: 'end', tick: false });
    const pxPerYear = g.s / g.u;
    const minPx = p.stripMinPx ?? 34;
    const step = [10, 20, 30, 50, 100].find((k) => k * pxPerYear >= minPx) ?? 100;
    for (let y = Math.ceil((start + 1) / step) * step; y < p.focusStart; y += step) {
      out.push({ year: y, x: timeX(y, p), region: 'strip', major: true, label: true });
    }
  }
  return out;
}
