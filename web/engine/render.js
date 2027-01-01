// 把当前状态画成 SVG 字符串。纯函数（不碰 DOM），方便测试和截图。
import { geometry, timeX, yearAt, rightYear, ticks } from './timeline.js';
import { textW, placeLabels, fitText } from './labels.js';
import { famColors } from './layout.js';
import { influenceYears } from './people.js';

const C = {
  bg: '#0e1116',
  text: '#eef1f5',
  text2: '#a3adba',
  line: '#2c333d',
  gold: '#ffc53d',
};

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r = (n) => Math.round(n * 10) / 10;

function text(x, y, str, { size, fill = C.text, anchor = 'start', weight, opacity, halo } = {}) {
  return `<text x="${r(x)}" y="${r(y)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}"${
    weight ? ` font-weight="${weight}"` : ''
  }${opacity !== undefined ? ` fill-opacity="${opacity}"` : ''}${
    halo ? ` stroke="${halo}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"` : ''
  }>${esc(str)}</text>`;
}

export function timeParams(state, pack, L) {
  return {
    focusStart: state.focusStart,
    focusSpan: state.focusSpan,
    range: pack.range,
    width: L.w,
    left: L.nameCol,
    leftStrip: (L.w - L.nameCol) * (state.stripRatio ?? L.stripRatio),
    stripKnots: pack.keyYears || [],
    // 压缩带里相邻关键年之间至少放得下一个年份标签
    knotGap: textW('0000', L.fs.axis - 2) + 9,
  };
}

export function render(state, pack, L) {
  const p = timeParams(state, pack, L);
  const g = geometry(p);
  const { w, h, top, row1, axisH, lanesTop, nameCol } = L;
  const vb = lanesTop + L.viewH; // 泳道区底边
  const Y = (cy) => lanesTop + cy - L.scrollY;
  const bx = g.boundaryX;
  const ry = rightYear(p);
  const [yr0, yr1] = pack.range;
  const problem = (pack.problems || []).find((q) => q.id === state.problem) || null;
  const members = new Set(problem ? problem.members.map((m) => m.person) : []);
  const personById = new Map((pack.persons || []).map((q) => [q.id, q]));
  const out = [];

  out.push(`<rect width="${w}" height="${h}" fill="${C.bg}"/>`);
  out.push(
    `<defs>` +
      `<clipPath id="cc"><rect x="${nameCol}" y="${top}" width="${w - nameCol}" height="${vb - top}"/></clipPath>` +
      `<clipPath id="lc"><rect x="${nameCol}" y="${lanesTop}" width="${w - nameCol}" height="${L.viewH}"/></clipPath>` +
      `<clipPath id="nc"><rect x="0" y="${lanesTop}" width="${nameCol}" height="${L.viewH}"/></clipPath>` +
      `<linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0.42"/>` +
      `<stop offset="0.75" stop-color="#000" stop-opacity="0.25"/><stop offset="1" stop-color="#000" stop-opacity="0.1"/></linearGradient>` +
      `<marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="#cfd6e0" fill-opacity="0.7"/></marker>` +
      `</defs>`,
  );

  // ---- 泳道底色（随纵向滚动） ----
  out.push(`<g clip-path="url(#lc)">`);
  for (const ln of L.lanes) {
    const y = Y(ln.y);
    if (y > vb || y + ln.h < lanesTop) continue;
    const c = famColors(ln.famIndex);
    out.push(`<rect x="${nameCol}" y="${r(y)}" width="${w - nameCol}" height="${r(ln.h)}" fill="${ln.folded ? c.laneA : ln.inFam % 2 ? c.laneB : c.laneA}"/>`);
  }
  out.push(`</g>`);

  // ---- 时间背景：时期带、网格、压缩带、事件线、关键年 ----
  out.push(`<g clip-path="url(#cc)">`);
  const periodLabels = [];
  pack.periods.forEach((pd, i) => {
    const x0 = timeX(pd.from, p);
    const x1 = timeX(pd.to, p);
    const fx0 = Math.max(x0, bx);
    const fx1 = Math.min(x1, w);
    if (fx1 > fx0) {
      const op = i % 2 ? 0.03 : 0.085;
      out.push(`<rect x="${r(fx0)}" y="${top}" width="${r(fx1 - fx0)}" height="${vb - top}" fill="#fff" fill-opacity="${op}"/>`);
      for (const xe of [x0 > bx ? x0 : null, x1 < w ? x1 : null]) {
        if (xe === null) continue;
        out.push(`<line x1="${r(xe)}" x2="${r(xe)}" y1="${top}" y2="${top + row1}" stroke="${C.line}"/>`);
      }
      const lab = fitText([pd.name, pd.short], fx1 - fx0, L.fs.period, 8);
      if (lab) periodLabels.push({ str: lab, x: fx0 + 4, w: textW(lab, L.fs.period), pri: 5, anchor: 'start', row: 1, fill: C.text2 });
    }
    const sx0 = Math.max(x0, nameCol);
    const sx1 = Math.min(x1, bx);
    if (g.s > 0.5 && sx1 > sx0) {
      const lab = fitText([pd.short], sx1 - sx0, L.fs.period - 1, 4);
      if (lab) periodLabels.push({ str: lab, x: (sx0 + sx1) / 2, w: textW(lab, L.fs.period - 1), pri: 2, anchor: 'middle', row: 1, fill: C.text2, size: L.fs.period - 1, maxX: bx - 2 });
    }
  });

  const tk = ticks(p);
  for (const t of tk) {
    if (t.region === 'focus' && t.major && t.x > bx + 1) {
      out.push(`<line x1="${r(t.x)}" x2="${r(t.x)}" y1="${lanesTop}" y2="${vb}" stroke="#fff" stroke-opacity="0.06"/>`);
    }
  }
  if (g.s > 0.5) out.push(`<rect x="${nameCol}" y="${top}" width="${r(g.s)}" height="${vb - top}" fill="url(#sg)"/>`);

  // 事件：贯穿所有泳道的淡竖线（只在焦点段）
  const events = (pack.events || [])
    .map((e) => ({ e, x: timeX(e.year, p) }))
    .filter(({ x }) => x > bx + 2 && x < w - 1);
  for (const { x } of events) {
    out.push(`<line x1="${r(x)}" x2="${r(x)}" y1="${lanesTop}" y2="${vb}" stroke="#fff" stroke-opacity="0.16" stroke-dasharray="3 3"/>`);
  }

  const keyLabels = [];
  for (const k of pack.keyYears || []) {
    const x = timeX(k, p);
    if (x < nameCol || x > w) continue;
    const inStrip = x < bx;
    out.push(`<line x1="${r(x)}" x2="${r(x)}" y1="${top + row1}" y2="${vb}" stroke="${C.gold}" stroke-width="${inStrip ? 1 : 2}" stroke-opacity="${inStrip ? 0.8 : 0.85}"/>`);
    const str = String(k);
    const ksz = inStrip ? L.fs.axis - 2 : L.fs.axis;
    const pad = inStrip ? 2 : 3;
    keyLabels.push({ str, x, size: ksz, pad, w: textW(str, ksz) + pad * 2, tw: textW(str, ksz), pri: inStrip ? 9 : 10, anchor: 'middle', row: 2, fill: C.gold, weight: 700, bg: true, maxX: inStrip ? bx - 9 : Infinity, minX: inStrip ? nameCol : bx + 8 });
  }
  if (g.s > 0.5) {
    const op = Math.min(1, g.s / 12);
    out.push(`<line x1="${r(bx)}" x2="${r(bx)}" y1="${top}" y2="${vb}" stroke="${C.text2}" stroke-width="1.5" stroke-opacity="${r(op)}"/>`);
  }
  out.push(`</g>`);

  // ---- 人物层：影响线 → 生命条 → 问题线 → 文字 ----
  out.push(`<g clip-path="url(#lc)">`);
  const personText = [];
  const pos = new Map();
  for (const q of pack.persons || []) {
    const py = L.personY(q);
    if (py) pos.set(q.id, { ...py, cy: Y(py.cy) });
  }

  // 影响关系线
  for (const inf of pack.influences || []) {
    const a = personById.get(inf.from);
    const b = personById.get(inf.to);
    if (!a || !b || !pos.has(a.id) || !pos.has(b.id)) continue;
    if (problem && !(members.has(a.id) && members.has(b.id))) continue;
    const [ya, yb] = influenceYears(a, b);
    const xa = timeX(Math.max(yr0, Math.min(yr1, ya)), p);
    const xb = timeX(Math.max(yr0, Math.min(yr1, yb)), p);
    if (xb < bx + 2 && xa < bx + 2) continue;
    const A = pos.get(a.id);
    const B = pos.get(b.id);
    if (A.folded || B.folded) continue;
    if (Math.min(A.cy, B.cy) < lanesTop || Math.max(A.cy, B.cy) > vb) continue; // 两端都在屏内才画
    const ya2 = A.cy + (B.cy > A.cy ? A.h / 2 : -A.h / 2);
    const yb2 = B.cy + (B.cy > A.cy ? -B.h / 2 - 1 : B.h / 2 + 1);
    const my = (ya2 + yb2) / 2;
    out.push(`<path d="M${r(xa)} ${r(ya2)}C${r(xa)} ${r(my)} ${r(xb)} ${r(my)} ${r(xb)} ${r(yb2)}" fill="none" stroke="#cfd6e0" stroke-opacity="${problem ? 0.6 : 0.3}" stroke-width="1" marker-end="url(#ah)"/>`);
  }

  // 生命条
  for (const q of pack.persons || []) {
    const P = pos.get(q.id);
    if (!P || P.cy < lanesTop - 20 || P.cy > vb + 20) continue;
    const b = Math.max(q.born, yr0);
    const d = Math.min(q.died, yr1);
    const x0 = timeX(b, p);
    const x1 = timeX(d, p);
    if (x0 > w || x1 < nameCol) continue;
    const c = famColors(P.lane.famIndex);
    const dim = problem && !members.has(q.id);
    const op = dim ? 0.22 : 1;
    if (P.folded) {
      out.push(`<rect x="${r(x0)}" y="${r(P.cy - 1.5)}" width="${r(Math.max(1, x1 - x0))}" height="3" rx="1.5" fill="${c.barEdge}" fill-opacity="${dim ? 0.2 : 0.75}"/>`);
      continue;
    }
    const inStrip = x1 <= bx + 0.5;
    const hh = inStrip ? Math.max(3, P.h * 0.45) : P.h;
    const hi = problem && members.has(q.id);
    out.push(`<rect x="${r(x0)}" y="${r(P.cy - hh / 2)}" width="${r(Math.max(1, x1 - x0))}" height="${r(hh)}" rx="${r(hh / 2)}" fill="${c.bar}" fill-opacity="${op}" stroke="${hi ? problemColor(pack, L, problem) : c.barEdge}" stroke-opacity="${dim ? 0.2 : hi ? 1 : 0.55}" stroke-width="${hi ? 1.5 : 1}"/>`);
    // 生卒年超出范围：用小箭头表示
    if (q.born < yr0 && x0 >= nameCol) out.push(text(x0 + 1, P.cy + hh * 0.3, '‹', { size: hh, fill: C.text2, opacity: op }));
    if (q.died > yr1) out.push(text(x1 - 1, P.cy + hh * 0.3, '›', { size: hh, fill: C.text2, anchor: 'end', opacity: op }));
    if (inStrip) continue;

    const xe = Math.min(x1, w - 4); // 文字只算屏幕内可见的那一段
    const mk = [];
    const la = [];
    // 肖像（暂用姓氏首字圆牌）+ 名字 + 生卒年 + 著作
    const vx0 = Math.max(x0, bx + 1);
    const rad = P.h / 2;
    let cursor = vx0;
    if (vx0 + P.h + 4 <= xe) {
      la.push(`<circle cx="${r(vx0 + rad)}" cy="${r(P.cy)}" r="${r(rad)}" fill="${c.barEdge}" fill-opacity="${op}"/>`);
      la.push(text(vx0 + rad, P.cy + rad * 0.5, [...q.name][0], { size: r(P.h * 0.72), fill: C.bg, anchor: 'middle', weight: 700, opacity: op }));
      cursor = vx0 + P.h + 3;
      const nw = textW(q.name, L.fs.person);
      if (cursor + nw <= xe - 3) {
        la.push(text(cursor, P.cy + L.fs.person * 0.36, q.name, { size: L.fs.person, fill: C.text, opacity: op, weight: hi ? 700 : undefined, halo: c.bar }));
        cursor += nw + 4;
        const yrs = `${q.born}–${q.died}`;
        const yw = textW(yrs, L.fs.work);
        if (cursor + yw <= xe - 3) {
          la.push(text(cursor, P.cy + L.fs.work * 0.36, yrs, { size: L.fs.work, fill: C.text, opacity: dim ? 0.2 : 0.78, halo: c.bar }));
          cursor += yw + 4;
        }
      }
    }
    const labelEnd = cursor;
    for (const wk of q.works || []) {
      const wy = Math.max(b, Math.min(d, wk.year));
      const wx = timeX(wy, p);
      if (wx < bx + 2 || wx > w) continue;
      const s = Math.max(2.5, P.h * 0.3);
      if (wx < labelEnd + s) {
        // 出版年落在名字、年份上：书名接在“名字 生卒年”后面写，前面带 ◆
        const t2 = `◆《${wk.title}》`;
        const w2 = textW(t2, L.fs.work);
        if (cursor + w2 <= xe - 3) {
          la.push(text(cursor, P.cy + L.fs.work * 0.36, t2, { size: L.fs.work, fill: C.text, opacity: dim ? 0.2 : 0.9, halo: c.bar }));
          cursor += w2 + 3;
        }
        continue;
      }
      mk.push(`<path d="M${r(wx)} ${r(P.cy - s)}L${r(wx + s)} ${r(P.cy)}L${r(wx)} ${r(P.cy + s)}L${r(wx - s)} ${r(P.cy)}z" fill="${C.text}" fill-opacity="${dim ? 0.2 : 0.9}"/>`);
      const title = `《${wk.title}》`;
      const tw = textW(title, L.fs.work);
      const lx = wx + s + 2;
      if (lx >= cursor && lx + tw <= xe - 3) {
        la.push(text(lx, P.cy + L.fs.work * 0.36, title, { size: L.fs.work, fill: C.text, opacity: dim ? 0.2 : 0.9, halo: c.bar }));
        cursor = lx + tw + 3;
      }
    }
    out.push(...mk);
    personText.push(...la); // 文字最后画，压在问题线和记号之上
  }

  // 问题线
  if (problem) {
    const col = problemColor(pack, L, problem);
    const pts = [];
    for (const m of problem.members) {
      const q = personById.get(m.person);
      const P = q && pos.get(q.id);
      if (!P) continue;
      const yy = Math.max(Math.max(q.born, yr0), Math.min(Math.min(q.died, yr1), m.year));
      pts.push({ x: timeX(yy, p), y: P.cy, yy });
    }
    pts.sort((a, b) => a.yy - b.yy);
    if (pts.length) {
      let d = `M${r(pts[0].x)} ${r(pts[0].y)}`;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const mx = (a.x + b.x) / 2;
        d += `C${r(mx)} ${r(a.y)} ${r(mx)} ${r(b.y)} ${r(b.x)} ${r(b.y)}`;
      }
      out.push(`<path d="${d}" fill="none" stroke="${C.bg}" stroke-opacity="0.7" stroke-width="6" stroke-linecap="round"/>`);
      out.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`);
      for (const pt of pts) out.push(`<circle cx="${r(pt.x)}" cy="${r(pt.y)}" r="4" fill="${col}" stroke="${C.bg}" stroke-width="1.5"/>`);
    }
  }

  // 关键年竖线在生命条上再描一遍淡线，不被盖断
  for (const k of pack.keyYears || []) {
    const x = timeX(k, p);
    if (x < bx || x > w) continue;
    out.push(`<line x1="${r(x)}" x2="${r(x)}" y1="${lanesTop}" y2="${vb}" stroke="${C.gold}" stroke-width="1.2" stroke-opacity="0.55"/>`);
  }
  out.push(...personText);

  // 事件名：写在大类之间的空隙里
  const gapList = L.gaps
    .map((gp, i) => ({ gp, i, y: Y(gp.y) }))
    .filter((q) => q.y >= lanesTop - 1 && q.y + L.gapH <= vb + 1);
  const taken = new Map();
  for (const { e, x } of events.sort((a, b) => a.x - b.x)) {
    const str = e.name;
    const tw = textW(str, L.fs.event);
    // 默认写在点右边；贴到右缘就翻到左边，字的右端离点 6px
    const flip = x + 6 + tw > w - 4;
    const x0 = flip ? x - 6 - tw : x - 3;
    const x1 = flip ? x + 3 : x + 6 + tw;
    const pref = L.gaps.findIndex((gp) => gp.family.id === e.near);
    const order = [...gapList].sort((a, b) => Math.abs(a.i - pref) - Math.abs(b.i - pref));
    for (const q of order) {
      const list = taken.get(q.i) || [];
      if (x0 < bx + 2 || list.some(([a, b]) => x0 < b + 4 && a < x1 + 4)) continue;
      list.push([x0, x1]);
      taken.set(q.i, list);
      const cy = q.y + L.gapH / 2;
      out.push(`<circle cx="${r(x)}" cy="${r(cy)}" r="2" fill="${C.text2}"/>`);
      out.push(text(flip ? x - 6 : x + 6, cy + L.fs.event * 0.36, str, { size: L.fs.event, fill: C.text2, anchor: flip ? 'end' : 'start' }));
      break;
    }
  }
  out.push(`</g>`);

  // ---- 时间轴 ----
  out.push(`<rect x="${nameCol}" y="${top}" width="${w - nameCol}" height="${axisH}" fill="${C.bg}" fill-opacity="0"/>`);
  out.push(`<line x1="${nameCol}" x2="${w}" y1="${top + axisH - 0.5}" y2="${top + axisH - 0.5}" stroke="${C.line}"/>`);
  const yearLabels = [];
  for (const t of tk) {
    if (t.x < nameCol || t.x > w) continue;
    const y2 = top + axisH;
    if (t.tick !== false) {
      const len = t.region === 'strip' ? 3 : t.major ? 6 : 3;
      out.push(`<line x1="${r(t.x)}" x2="${r(t.x)}" y1="${y2 - len}" y2="${y2}" stroke="${t.region === 'strip' ? C.line : C.text2}"/>`);
    }
    if (!t.label) continue;
    const str = String(t.year);
    const size = t.region === 'strip' ? L.fs.axis - 1 : L.fs.axis;
    const tw = textW(str, size);
    if (t.region === 'strip') {
      if (t.edge === 'start') yearLabels.push({ str, x: t.x + 3, w: tw, pri: 4.5, anchor: 'start', row: 2, fill: C.text2, size, maxX: bx - 3 });
      else if (t.edge === 'end') yearLabels.push({ str, x: bx - 7, w: tw, pri: 4.4, anchor: 'end', row: 2, fill: C.text, size, maxX: bx - 3, minX: nameCol });
      else yearLabels.push({ str, x: t.x, w: tw, pri: 3, anchor: 'middle', row: 2, fill: C.text2, size, maxX: bx - 3 });
    } else {
      const lx = t.x >= bx + 3 && t.x - tw / 2 < bx + 3 ? bx + 3 + tw / 2 : t.x;
      yearLabels.push({ str, x: lx, w: tw, pri: t.major ? 6 : 5, anchor: 'middle', row: 2, fill: C.text, size, minX: bx + 3 });
    }
  }
  if (g.s > 6) {
    const yb = top + axisH - 5;
    out.push(`<path d="M${r(bx - 4)} ${yb + 3}l4 -8M${r(bx)} ${yb + 3}l4 -8" stroke="${C.text2}" stroke-width="1.5"/>`);
  }
  const keyRows = { 1: [], 2: [] };
  const keysPlaced = [];
  for (const l of keyLabels.sort((a, b) => a.x - b.x)) {
    const lo = Math.max(l.minX, nameCol + 2) + l.w / 2;
    const hi = Math.min(l.maxX, w - 2) - l.w / 2;
    if (hi < lo) continue;
    const x = Math.min(hi, Math.max(lo, l.x));
    const x0 = x - l.w / 2;
    const free = (row) => keyRows[row].every((q) => x0 >= q + 3);
    const row = free(2) ? 2 : free(1) ? 1 : 0;
    if (!row) continue;
    keyRows[row].push(x0 + l.w);
    keysPlaced.push({ ...l, x, row, pri: 100, minX: undefined, maxX: undefined });
  }
  const all = [...keysPlaced, ...yearLabels, ...periodLabels].filter((l) => {
    const x0 = l.anchor === 'middle' ? l.x - l.w / 2 : l.anchor === 'end' ? l.x - l.w : l.x;
    return x0 >= (l.minX ?? -Infinity) && x0 + l.w <= (l.maxX ?? Infinity);
  });
  for (const l of placeLabels(all, { minX: nameCol + 2, maxX: w - 2 })) {
    const y = l.row === 1 ? top + row1 - 5 : top + axisH - 7;
    if (l.bg) {
      const by = l.row === 1 ? top + 2 : top + row1 + 1;
      const bh = l.row === 1 ? row1 - 3 : L.row2 - 5;
      out.push(`<rect x="${r(l.x - l.tw / 2 - l.pad)}" y="${by}" width="${r(l.tw + l.pad * 2)}" height="${bh}" rx="3" fill="${C.bg}" stroke="${C.gold}" stroke-opacity="0.5"/>`);
    }
    out.push(text(l.x, y, l.str, { size: l.size ?? (l.row === 1 ? L.fs.period : L.fs.axis), fill: l.fill, anchor: l.anchor, weight: l.weight }));
  }

  // ---- 泳道名列（横向固定，纵向随滚动） ----
  out.push(`<rect x="0" y="${top}" width="${nameCol}" height="${h - top}" fill="${C.bg}"/>`);
  out.push(`<g clip-path="url(#nc)">`);
  const tx = L.laneX + (L.desktop ? 8 : 4);
  for (const ln of L.lanes) {
    const y = Y(ln.y);
    if (y > vb || y + ln.h < lanesTop) continue;
    const c = famColors(ln.famIndex);
    out.push(`<rect x="${L.spineW}" y="${r(y)}" width="${nameCol - L.spineW}" height="${r(ln.h)}" fill="${ln.folded ? c.laneA : ln.inFam % 2 ? c.laneB : c.laneA}"/>`);
    out.push(`<rect x="0" y="${r(y)}" width="${L.spineW}" height="${r(ln.h)}" fill="${c.spine}"/>`);
    if (ln.folded) {
      const names = ln.schools.map((sc) => (L.desktop ? sc.name : [...String(sc.short).split('|')[0]].slice(0, 2).join('')));
      const lab = fitText([names.join('·'), names.map((n) => [...n][0]).join('·'), `${ln.schools.length} 派`], nameCol - tx - 2, L.fs.work) ?? '';
      out.push(text(tx, y + ln.h / 2 + L.fs.work * 0.36, lab, { size: L.fs.work, fill: C.text2 }));
      continue;
    }
    if (ln.thin) {
      const one = fitText([String(ln.label).replace('|', ''), String(ln.label).split('|')[0]], nameCol - tx - 2, L.fs.work) ?? '';
      out.push(text(tx, y + ln.h / 2 + L.fs.work * 0.36, one, { size: L.fs.work, fill: C.text2 }));
      continue;
    }
    // 短名里的 | 表示换行（每行不超过 4 个字）
    const lines = String(ln.label).split('|');
    const lh = L.fs.lane * 1.2;
    const top0 = Math.max(y, lanesTop) ; // 泳道上半截被卷走时，名字跟着往下挪
    const cyL = Math.min(Math.max(y + ln.h / 2, top0 + (lines.length * lh) / 2 + 2), y + ln.h - (lines.length * lh) / 2 - 2);
    lines.forEach((t, i) => {
      const yy = cyL + L.fs.lane * 0.36 + (i - (lines.length - 1) / 2) * lh;
      out.push(text(tx, yy, t, { size: L.fs.lane, fill: C.text }));
    });
  }
  // 大类名：写在大类上方的空隙里，前面的三角表示可以点开/收起
  for (const gp of L.gaps) {
    const y = Y(gp.y);
    if (y > vb || y + L.gapH < lanesTop) continue;
    const c = famColors(gp.famIndex);
    const isFolded = L.famBlocks.find((b) => b.idx === gp.famIndex)?.folded;
    const mark = isFolded ? '▸' : '▾';
    const lab = fitText([L.desktop ? gp.family.name : null, gp.family.short].filter(Boolean), nameCol - 16, L.fs.fam) ?? '';
    out.push(text(3, y + L.gapH / 2 + L.fs.fam * 0.36, `${mark} ${lab}`, { size: L.fs.fam, fill: c.text, weight: 600 }));
  }
  // 吸顶：大类名滚出屏幕时，钉在泳道区顶部
  const cur = L.famBlocks.find((b) => Y(b.y0) < lanesTop && Y(b.y1) > lanesTop + L.gapH);
  if (cur) {
    const c = famColors(cur.idx);
    const lab = fitText([L.desktop ? cur.family.name : null, cur.family.short].filter(Boolean), nameCol - 16, L.fs.fam) ?? '';
    out.push(`<rect x="0" y="${lanesTop}" width="${nameCol}" height="${L.gapH}" fill="${C.bg}" fill-opacity="0.92"/>`);
    out.push(text(3, lanesTop + L.gapH / 2 + L.fs.fam * 0.36, `${cur.folded ? '▸' : '▾'} ${lab}`, { size: L.fs.fam, fill: c.text, weight: 600 }));
  }
  out.push(`</g>`);
  out.push(`<line x1="${nameCol - 0.5}" x2="${nameCol - 0.5}" y1="${top}" y2="${vb}" stroke="${C.line}"/>`);

  // 纵向滚动条
  if (L.maxScroll > 0) {
    const th = Math.max(24, (L.viewH * L.viewH) / L.contentH);
    const ty = lanesTop + (L.scrollY / L.maxScroll) * (L.viewH - th);
    out.push(`<rect x="${w - 4}" y="${r(ty)}" width="3" height="${r(th)}" rx="1.5" fill="${C.text2}" fill-opacity="0.45"/>`);
  }

  // 左上角：焦点段起止年
  const fy0 = Math.round(state.focusStart);
  const fy1 = Math.round(Math.min(yr1, g.full ? state.focusStart + state.focusSpan : ry));
  out.push(`<rect x="3" y="${top + 3}" width="${nameCol - 6}" height="${axisH - 6}" rx="4" fill="${C.gold}" fill-opacity="0.12" stroke="${C.gold}" stroke-opacity="0.45"/>`);
  out.push(text(nameCol / 2, top + row1 - 2, String(fy0), { size: L.fs.axis + 1, fill: C.gold, anchor: 'middle', weight: 700 }));
  out.push(text(nameCol / 2, top + axisH - 8, `→ ${fy1}`, { size: L.fs.axis, fill: C.gold, anchor: 'middle' }));
  out.push(`<line x1="0" x2="${nameCol}" y1="${top + axisH - 0.5}" y2="${top + axisH - 0.5}" stroke="${C.line}"/>`);

  // ---- 图例：问题线 ----
  if (L.legendH > 0) {
    const y0 = h - L.legendH;
    out.push(`<rect x="0" y="${y0}" width="${w}" height="${L.legendH}" fill="#0a0c10"/>`);
    out.push(`<line x1="0" x2="${w}" y1="${y0 + 0.5}" y2="${y0 + 0.5}" stroke="${C.line}"/>`);
    const { chipH, lineH } = L.legend;
    for (const ch of L.legend.chips) {
      const cy = y0 + 4 + ch.line * lineH + chipH / 2;
      if (ch.kind === 'set') {
        out.push(text(ch.x, cy + L.fs.legend * 0.36, ch.text, { size: L.fs.legend, fill: C.text2, weight: 600 }));
        continue;
      }
      const on = state.problem === ch.id;
      out.push(`<rect x="${r(ch.x)}" y="${r(cy - chipH / 2)}" width="${r(ch.w)}" height="${chipH}" rx="${chipH / 2}" fill="${on ? ch.color : 'none'}" stroke="${ch.color}" stroke-opacity="${on ? 1 : 0.55}"/>`);
      out.push(`<circle cx="${r(ch.x + 8)}" cy="${r(cy)}" r="3.5" fill="${on ? C.bg : ch.color}"/>`);
      out.push(text(ch.x + 14, cy + L.fs.legend * 0.36, ch.text, { size: L.fs.legend, fill: on ? C.bg : C.text, weight: on ? 700 : undefined }));
    }
  }

  if (L.portrait) {
    out.push(`<rect width="${w}" height="${top}" fill="#161b22"/>`);
    out.push(text(w / 2, top - 7, '↻ 横屏看更清楚', { size: 11, fill: C.text2, anchor: 'middle' }));
  }
  return out.join('');
}

function problemColor(pack, L, problem) {
  return L.legend.colorOf?.get(problem.id) ?? C.gold;
}

/** 点击命中：返回 {kind:'problem', id} | {kind:'family', id} | null */
export function hitTest(x, y, pack, L) {
  if (L.legendH > 0 && y >= L.h - L.legendH) {
    const y0 = L.h - L.legendH;
    for (const ch of L.legend.chips) {
      if (ch.kind !== 'problem') continue;
      const cy = y0 + 4 + ch.line * L.legend.lineH + L.legend.chipH / 2;
      if (x >= ch.x - 2 && x <= ch.x + ch.w + 2 && Math.abs(y - cy) <= L.legend.chipH / 2 + 3) return { kind: 'problem', id: ch.id };
    }
    return null;
  }
  if (x < L.nameCol && y >= L.lanesTop && y < L.lanesTop + L.viewH) {
    const cy = y - L.lanesTop + L.scrollY;
    const gp = L.gaps.find((q) => cy >= q.y && cy < q.y + q.h);
    if (gp) return { kind: 'family', id: gp.family.id };
    const ln = L.lanes.find((q) => cy >= q.y && cy < q.y + q.h);
    if (ln) return { kind: 'family', id: (ln.family || pack.families.find((f) => f.id === ln.school.family)).id };
  }
  return null;
}

export { yearAt };
