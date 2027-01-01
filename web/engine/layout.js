// 版面：根据视口、数据包和视图状态算出各区域位置。纯函数。
import { textW } from './labels.js';
import { assignRows } from './people.js';

// 大类底色的色相，按大类顺序循环取用（与具体大类无关）
const HUES = [212, 18, 150, 275, 42, 190, 330];
// 问题线的颜色，按问题顺序循环取用
const LINE_COLORS = ['#ff6b6b', '#4dabf7', '#69db7c', '#f783ac', '#ffa94d', '#9775fa', '#3bc9db', '#e64980', '#e599f7', '#a9e34b', '#ff8787', '#38d9a9'];

export function famColors(i) {
  const h = HUES[i % HUES.length];
  return {
    laneA: `hsl(${h} 30% 14%)`,
    laneB: `hsl(${h} 30% 18%)`,
    spine: `hsl(${h} 60% 60%)`,
    text: `hsl(${h} 55% 72%)`,
    bar: `hsl(${h} 45% 40%)`,
    barEdge: `hsl(${h} 60% 66%)`,
  };
}

export function lineColor(i) {
  return LINE_COLORS[i % LINE_COLORS.length];
}

const rowCache = new WeakMap();
function rowsOf(pack, problemId) {
  if (!rowCache.has(pack)) rowCache.set(pack, new Map());
  const cache = rowCache.get(pack);
  const key = problemId || '';
  if (!cache.has(key)) {
    const q = problemId && (pack.problems || []).find((x) => x.id === problemId);
    const ids = q ? new Set(q.members.map((m) => m.person)) : null;
    const list = (pack.persons || []).filter((p) => !ids || ids.has(p.id));
    cache.set(key, { ...assignRows(list), shown: new Set(list.map((p) => p.id)) });
  }
  return cache.get(key);
}

/**
 * view: { folded: Set<familyId>, scrollY, problem }
 * 选了问题时，泳道里只排这个问题的成员，没有成员的泳道收成细条，整条问题线一屏看完。
 * 泳道的 y 是“内容坐标”（从泳道区顶部算起，未减 scrollY）。
 */
export function layout(w, h, pack, view = {}) {
  const folded = view.folded || new Set();
  const portrait = h > w;
  const desktop = w >= 1024 && h >= 600;
  const top = portrait ? 22 : 0;
  const fs = {
    lane: desktop ? 13 : 11,
    fam: desktop ? 12 : 10,
    axis: desktop ? 12 : 11,
    period: desktop ? 12 : 11,
    person: desktop ? 11 : 10,
    idea: desktop ? 13 : 11,
    work: desktop ? 11 : 10,
    event: desktop ? 11 : 10,
    legend: desktop ? 12 : 10,
  };
  const row1 = desktop ? 22 : 17;
  const row2 = desktop ? 24 : 19;
  const evH = desktop ? 22 : 17; // 事件带
  const tickY = top + row1 + row2;
  const axisH = row1 + row2 + evH;
  const spineW = 3;
  const famColW = 0; // 大类名改写在大类上方的空隙里
  const laneX = spineW + famColW + 1;
  const rowH = desktop ? 36 : 28; // 一行放得下徽章、名字和观点气泡
  const barH = rowH - (desktop ? 6 : 4);
  const lanePad = desktop ? 5 : 3;
  const gapH = desktop ? 18 : 14; // 大类之间的空隙，放大类名
  const foldRow = 4;

  const families = [...pack.families].sort((a, b) => a.order - b.order);
  const famIdx = new Map(families.map((f, i) => [f.id, i]));
  const schools = [...pack.schools].sort(
    (a, b) => famIdx.get(a.family) - famIdx.get(b.family) || a.order - b.order,
  );
  const { row: personRow, rows: schoolRows, shown } = rowsOf(pack, view.problem);
  const focusMode = !!view.problem && shown.size > 0;

  const laneLabel = (s) => (desktop ? s.name : s.short);
  let nameCol = 64;
  if (desktop) {
    const maxW = Math.max(...schools.map((s) => textW(s.name, fs.lane)), ...families.map((f) => textW(f.name, fs.fam) + 14));
    nameCol = Math.ceil(laneX + 8 + maxW + 14);
  }
  // 源头栏：范围以前的人（origin）只放徽章，不占时间轴比例；接在泳道名右边
  const srcW = (pack.persons || []).some((p) => p.origin) ? rowH + 4 : 0;
  nameCol += srcW;
  const minLaneH = desktop ? 40 : 2 * fs.lane * 1.2 + 8;

  const legend = legendLayout(pack, w, fs.legend, desktop);
  const legendH = legend.h;
  const lanesTop = top + axisH;
  const viewH = h - lanesTop - legendH;

  const lanes = [];
  const gaps = [];
  const famBlocks = [];
  let y = 0;
  for (const [fi, f] of families.entries()) {
    const ss = schools.filter((s) => s.family === f.id);
    if (!ss.length) continue;
    gaps.push({ famIndex: fi, family: f, y, h: gapH });
    y += gapH;
    const y0 = y;
    if (folded.has(f.id)) {
      const hh = Math.max(desktop ? 24 : 18, ss.length * foldRow + 8);
      lanes.push({ folded: true, family: f, famIndex: fi, schools: ss, inFam: 0, y, h: hh });
      y += hh;
    } else {
      ss.forEach((s, i) => {
        const rows = schoolRows.get(s.id) || 0;
        const thin = focusMode && rows === 0;
        const hh = thin ? (desktop ? 22 : 16) : Math.max(minLaneH, lanePad * 2 + rows * rowH);
        lanes.push({ school: s, famIndex: fi, inFam: i, rows, y, h: hh, label: laneLabel(s), thin });
        y += hh;
      });
    }
    famBlocks.push({ family: f, idx: fi, y0, y1: y, folded: folded.has(f.id) });
  }
  let contentH = y + 4;

  // 内容比视口矮：多出来的高度分给展开的泳道
  if (contentH < viewH) {
    const open = lanes.filter((l) => !l.folded && !l.thin);
    const extra = (viewH - contentH) / Math.max(1, open.length);
    let shift = 0;
    const gapShift = new Map();
    for (const l of lanes) {
      const g = gaps.find((g) => g.famIndex === l.famIndex);
      if (g && !gapShift.has(g)) gapShift.set(g, shift);
      l.y += shift;
      if (!l.folded && !l.thin) {
        l.h += extra;
        shift += extra;
      }
    }
    for (const [g, s] of gapShift) g.y += s;
    for (const b of famBlocks) {
      const ls = lanes.filter((l) => l.famIndex === b.idx);
      b.y0 = ls[0].y;
      b.y1 = ls[ls.length - 1].y + ls[ls.length - 1].h;
    }
    contentH = viewH;
  }
  const maxScroll = Math.max(0, contentH - viewH);
  const scrollY = Math.min(maxScroll, Math.max(0, view.scrollY || 0));

  const laneOfSchool = new Map();
  for (const l of lanes) {
    if (l.folded) l.schools.forEach((s, i) => laneOfSchool.set(s.id, { lane: l, sub: i }));
    else laneOfSchool.set(l.school.id, { lane: l });
  }
  /** 人物生命条中心的 y（内容坐标） */
  const personY = (p) => {
    if (!shown.has(p.id)) return null;
    const hit = laneOfSchool.get(p.school);
    if (!hit) return null;
    const l = hit.lane;
    if (l.folded) {
      const y0 = l.y + (l.h - l.schools.length * foldRow) / 2;
      return { cy: y0 + hit.sub * foldRow + foldRow / 2, h: foldRow - 1, folded: true, lane: l };
    }
    const r = personRow.get(p.id) ?? 0;
    const used = l.rows * rowH;
    const y0 = l.y + Math.max(lanePad, (l.h - used) / 2);
    return { cy: y0 + r * rowH + rowH / 2, h: barH, folded: false, lane: l };
  };

  return {
    w, h, portrait, desktop, top, row1, row2, axisH, tickY, evH, lanesTop, viewH, legendH, legend,
    stripRatio: portrait ? 0.28 : 0.18,
    nameCol, srcW, spineW, famColW, laneX, fs, rowH, barH, gapH,
    lanes, gaps, famBlocks, contentH, maxScroll, scrollY, personY, focusMode,
  };
}

/** 图例（问题线）：按问题集分组，一行放不下就换行 */
function legendLayout(pack, w, fsz, desktop) {
  const problems = pack.problems || [];
  if (!problems.length) return { h: 0, chips: [] };
  const chipH = desktop ? 22 : 17;
  const lineH = chipH + (desktop ? 6 : 4);
  const chips = [];
  let x = 6;
  let line = 0;
  const sets = pack.problemSets?.length ? pack.problemSets : [{ id: undefined, name: '' }];
  const place = (wd) => {
    if (x + wd > w - 6 && x > 6) {
      line++;
      x = 6;
    }
    const at = { x, line };
    x += wd + (desktop ? 5 : 3);
    return at;
  };
  const colorOf = new Map(problems.map((q, i) => [q.id, lineColor(i)]));
  for (const set of sets) {
    const list = problems.filter((q) => (set.id ? q.set === set.id : true));
    if (!list.length) continue;
    if (set.name) {
      const wd = textW(set.name, fsz) + 2;
      chips.push({ kind: 'set', text: set.name, w: wd, ...place(wd) });
    }
    for (const q of list) {
      const text = q.short || q.name;
      const wd = textW(text, fsz) + (desktop ? 18 : 13);
      chips.push({ kind: 'problem', id: q.id, text, color: colorOf.get(q.id), w: wd, ...place(wd) });
    }
    x += desktop ? 8 : 4;
  }
  // 关系线的图例（不能点）
  if (pack.ideas?.some((i) => i.replies?.length)) {
    for (const [style, t] of [['inherit', '继承'], ['oppose', '反驳'], ['affinity', '相近']]) {
      const wd = textW(t, fsz) + (desktop ? 22 : 20);
      if (x + wd > w - 6) break; // 放不下就不占一行
      chips.push({ kind: 'note', style, text: t, w: wd, ...place(wd) });
    }
  }
  return { h: (line + 1) * lineH + 4, chips, chipH, lineH, colorOf };
}
