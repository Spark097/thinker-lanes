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

/**
 * 压缩带内的分段映射。
 * 节点 = 起始年、落在压缩带里的关键年（p.stripKnots）、焦点起点。
 * 相邻两个关键年之间至少留 p.knotGap 像素（放得下年份标签），
 * 其余宽度按年数比例分。任何一段都不会比焦点段的密度更宽，
 * 所以关键年滑进压缩带时画面连续、不跳。
 */
export function stripSegments(p, g = geometry(p)) {
  const start = p.range[0];
  const v = p.focusStart;
  if (g.s <= 0 || g.u <= 0) return [];
  const keys = [...new Set(p.stripKnots || [])].filter((k) => k > start && k < v).sort((a, b) => a - b);
  const knots = [start, ...keys, v];
  const gap = p.knotGap ?? 0;
  const segs = [];
  for (let i = 0; i < knots.length - 1; i++) {
    const y0 = knots[i];
    const y1 = knots[i + 1];
    const interior = i > 0 && i < knots.length - 2;
    const edge = gap * 0.55; // 两头留出半个标签
    let want = interior ? gap : edge;
    if (interior && i === knots.length - 3) {
      // 最新滑进来的关键年：间隔随它离开交界线的距离逐渐加大，避免跳变
      const t = Math.min(1, ((v - knots[i + 1]) * g.D) / Math.max(gap, 1e-9));
      want = edge + (gap - edge) * t;
    }
    segs.push({ y0, y1, years: y1 - y0, lo: Math.min(want, (y1 - y0) * g.D), px: 0 });
  }
  const sumLo = segs.reduce((a, q) => a + q.lo, 0);
  if (sumLo >= g.s) {
    for (const q of segs) q.px = sumLo > 0 ? (q.lo * g.s) / sumLo : (q.years / g.u) * g.s;
  } else {
    // 注水：按比例分，分到的比下限少就钉在下限，剩下的再分
    const free = new Set(segs);
    let changed = true;
    while (changed) {
      changed = false;
      const fixed = segs.filter((q) => !free.has(q)).reduce((a, q) => a + q.px, 0);
      const yrs = [...free].reduce((a, q) => a + q.years, 0);
      for (const q of free) q.px = ((g.s - fixed) * q.years) / yrs;
      for (const q of free) {
        if (q.px < q.lo) {
          q.px = q.lo;
          free.delete(q);
          changed = true;
        }
      }
    }
  }
  let x = g.left;
  for (const q of segs) {
    q.x0 = x;
    x += q.px;
    q.x1 = x;
  }
  return segs;
}

export function timeX(year, p) {
  const g = geometry(p);
  if (year < p.focusStart && g.u > 0 && g.s > 0) {
    const segs = stripSegments(p, g);
    const q = segs.find((q) => year < q.y1) ?? segs[segs.length - 1];
    if (year < q.y0) return g.left + ((year - p.range[0]) / g.u) * g.s; // 起始年以前（不该出现）
    return q.x0 + ((year - q.y0) / q.years) * q.px;
  }
  if (year < p.focusStart && g.u > 0) return g.left;
  return g.boundaryX + (year - p.focusStart) * g.D;
}

export function yearAt(x, p) {
  const g = geometry(p);
  if (x < g.boundaryX && g.s > 0) {
    const segs = stripSegments(p, g);
    const q = segs.find((q) => x < q.x1) ?? segs[segs.length - 1];
    if (x <= q.x0 || q.px <= 0) return q.y0;
    return q.y0 + ((x - q.x0) / q.px) * q.years;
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
