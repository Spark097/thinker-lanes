// 把当前状态画成 SVG 字符串。纯函数（不碰 DOM），方便测试和截图。
import { geometry, timeX, yearAt, rightYear, ticks } from './timeline.js';
import { textW, placeLabels, fitText } from './labels.js';
import { famColors } from './layout.js';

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

function text(x, y, str, { size, fill = C.text, anchor = 'start', weight, cls } = {}) {
  return `<text x="${r(x)}" y="${r(y)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}"${
    weight ? ` font-weight="${weight}"` : ''
  }${cls ? ` class="${cls}"` : ''}>${esc(str)}</text>`;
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
  const bx = g.boundaryX;
  const ry = rightYear(p);
  const out = [];

  out.push(`<rect width="${w}" height="${h}" fill="${C.bg}"/>`);
  out.push(
    `<defs><clipPath id="cc"><rect x="${nameCol}" y="${top}" width="${w - nameCol}" height="${h - top}"/></clipPath>` +
      `<linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0.42"/>` +
      `<stop offset="0.75" stop-color="#000" stop-opacity="0.25"/><stop offset="1" stop-color="#000" stop-opacity="0.1"/></linearGradient></defs>`,
  );

  // ---- 内容区（会随时间轴移动） ----
  out.push(`<g clip-path="url(#cc)">`);

  // 泳道底色
  for (const ln of L.lanes) {
    const c = famColors(ln.famIndex);
    out.push(`<rect x="${nameCol}" y="${r(ln.y)}" width="${w - nameCol}" height="${r(ln.h)}" fill="${ln.inFam % 2 ? c.laneB : c.laneA}"/>`);
  }

  // 时期带（只在焦点段内铺满）
  const periodLabels = [];
  pack.periods.forEach((pd, i) => {
    const x0 = timeX(pd.from, p);
    const x1 = timeX(pd.to, p);
    const fx0 = Math.max(x0, bx);
    const fx1 = Math.min(x1, w);
    if (fx1 > fx0) {
      const op = i % 2 ? 0.03 : 0.085;
      out.push(`<rect x="${r(fx0)}" y="${top}" width="${r(fx1 - fx0)}" height="${h - top}" fill="#fff" fill-opacity="${op}"/>`);
      for (const xe of [x0 > bx ? x0 : null, x1 < w ? x1 : null]) {
        if (xe === null) continue;
        // 年份行留空，不穿过数字
        out.push(`<line x1="${r(xe)}" x2="${r(xe)}" y1="${top}" y2="${top + row1}" stroke="${C.line}"/>`);
      }
      const lab = fitText([pd.name, pd.short], fx1 - fx0, L.fs.period, 8);
      if (lab) periodLabels.push({ str: lab, x: fx0 + 4, w: textW(lab, L.fs.period), pri: 5, anchor: 'start', row: 1, fill: C.text2 });
    }
    // 压缩带里只写短名
    const sx0 = Math.max(x0, nameCol);
    const sx1 = Math.min(x1, bx);
    if (g.s > 0.5 && sx1 > sx0) {
      const lab = fitText([pd.short], sx1 - sx0, L.fs.period - 1, 4);
      if (lab) periodLabels.push({ str: lab, x: (sx0 + sx1) / 2, w: textW(lab, L.fs.period - 1), pri: 2, anchor: 'middle', row: 1, fill: C.text2, size: L.fs.period - 1, maxX: bx - 2 });
    }
  });

  // 焦点段十年网格线
  const tk = ticks(p);
  for (const t of tk) {
    if (t.region === 'focus' && t.major && t.x > bx + 1) {
      out.push(`<line x1="${r(t.x)}" x2="${r(t.x)}" y1="${lanesTop}" y2="${h}" stroke="#fff" stroke-opacity="0.07"/>`);
    }
  }

  // 压缩带
  if (g.s > 0.5) {
    out.push(`<rect x="${nameCol}" y="${top}" width="${r(g.s)}" height="${h - top}" fill="url(#sg)"/>`);
  }

  // 关键年竖线
  const keyLabels = [];
  for (const k of pack.keyYears || []) {
    const x = timeX(k, p);
    if (x < nameCol || x > w) continue;
    const inStrip = x < bx;
    out.push(`<line x1="${r(x)}" x2="${r(x)}" y1="${top + row1}" y2="${h}" stroke="${C.gold}" stroke-width="${inStrip ? 1 : 2}"${inStrip ? ' stroke-opacity="0.8"' : ''}/>`);
    const str = String(k);
    const ksz = inStrip ? L.fs.axis - 2 : L.fs.axis;
    const pad = inStrip ? 2 : 3;
    keyLabels.push({ str, x, size: ksz, pad, w: textW(str, ksz) + pad * 2, tw: textW(str, ksz), pri: inStrip ? 9 : 10, anchor: 'middle', row: 2, fill: C.gold, weight: 700, bg: true, maxX: inStrip ? bx - 9 : Infinity, minX: inStrip ? nameCol : bx + 8 });
  }

  // 分界线
  if (g.s > 0.5) {
    const op = Math.min(1, g.s / 12);
    out.push(`<line x1="${r(bx)}" x2="${r(bx)}" y1="${top}" y2="${h}" stroke="${C.text2}" stroke-width="1.5" stroke-opacity="${r(op)}"/>`);
  }
  out.push(`</g>`);

  // ---- 时间轴 ----
  out.push(`<line x1="${nameCol}" x2="${w}" y1="${top + axisH - 0.5}" y2="${top + axisH - 0.5}" stroke="${C.line}"/>`);
  const yearLabels = [];
  for (const t of tk) {
    if (t.x < nameCol || t.x > w) continue;
    const y2 = top + axisH;
    if (t.tick === false) { /* 只写字不画刻度 */ } else {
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
      // 紧挨左边界的年份：往右挪一点也要写出来
      const lx = t.x >= bx + 3 && t.x - tw / 2 < bx + 3 ? bx + 3 + tw / 2 : t.x;
      yearLabels.push({ str, x: lx, w: tw, pri: t.major ? 6 : 5, anchor: 'middle', row: 2, fill: C.text, size, minX: bx + 3 });
    }
  }
  // 折断记号
  if (g.s > 6) {
    const yb = top + axisH - 5;
    out.push(`<path d="M${r(bx - 4)} ${yb + 3}l4 -8M${r(bx)} ${yb + 3}l4 -8" stroke="${C.text2}" stroke-width="1.5"/>`);
  }

  // 关键年标签一定要写：越界就往里挪，挤了就换到上一行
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
  const placed = placeLabels(all, { minX: nameCol + 2, maxX: w - 2 });
  for (const l of placed) {
    const y = l.row === 1 ? top + row1 - 5 : top + axisH - 7;
    if (l.bg) {
      const by = l.row === 1 ? top + 2 : top + row1 + 1;
      const bh = l.row === 1 ? row1 - 3 : L.row2 - 5;
      out.push(`<rect x="${r(l.x - l.tw / 2 - l.pad)}" y="${by}" width="${r(l.tw + l.pad * 2)}" height="${bh}" rx="3" fill="${C.bg}" stroke="${C.gold}" stroke-opacity="0.5"/>`);
    }
    out.push(text(l.x, y, l.str, { size: l.size ?? (l.row === 1 ? L.fs.period : L.fs.axis), fill: l.fill, anchor: l.anchor, weight: l.weight }));
  }

  // ---- 泳道名列（固定） ----
  out.push(`<rect x="0" y="${top}" width="${nameCol}" height="${h - top}" fill="${C.bg}"/>`);
  for (const ln of L.lanes) {
    const c = famColors(ln.famIndex);
    out.push(`<rect x="${L.spineW}" y="${r(ln.y)}" width="${nameCol - L.spineW}" height="${r(ln.h)}" fill="${ln.inFam % 2 ? c.laneB : c.laneA}"/>`);
    // 短名里的 | 表示换行（每行不超过 4 个字）
    const lines = String(ln.label).split('|');
    const lh = L.fs.lane * 1.2;
    lines.forEach((t, i) => {
      const y = ln.y + ln.h / 2 + L.fs.lane * 0.36 + (i - (lines.length - 1) / 2) * lh;
      out.push(text(L.laneX + (L.desktop ? 8 : 1), y, t, { size: L.fs.lane, fill: C.text }));
    });
  }
  for (const b of L.famBlocks) {
    const c = famColors(b.idx);
    const bh = b.y1 - b.y0;
    out.push(`<rect x="0" y="${r(b.y0)}" width="${L.spineW}" height="${r(bh)}" fill="${c.spine}"/>`);
    const fsz = L.fs.fam;
    if (L.famColW === 0) {
      // 宽屏：大类名横排小字，放在该大类第一条泳道上方
      const lab = fitText([b.family.name, b.family.short], nameCol - L.spineW - 8, fsz) ?? '';
      out.push(text(L.spineW + 6, b.y0 + fsz + 4, lab, { size: fsz, fill: c.text, weight: 600 }));
    } else {
      out.push(`<rect x="${L.spineW}" y="${r(b.y0)}" width="${L.famColW}" height="${r(bh)}" fill="#000" fill-opacity="0.25"/>`);
      const step = fsz * 1.08;
      // 只有一条泳道的大类：手机上只留色条，不重复写名字
      const single = L.lanes.filter((ln) => ln.famIndex === b.idx).length < 2;
      const lab = single ? '' : [b.family.short].find((s) => [...s].length * step <= bh - 4) ?? '';
      const chars = [...lab.replace(/\s/g, '')];
      const cx = L.spineW + L.famColW / 2;
      const y0 = b.y0 + bh / 2 - (chars.length * step) / 2 + fsz * 0.88;
      chars.forEach((ch, i) => out.push(text(cx, y0 + i * step, ch, { size: fsz, fill: c.text, anchor: 'middle', weight: 600 })));
    }
  }
  out.push(`<line x1="${nameCol - 0.5}" x2="${nameCol - 0.5}" y1="${top}" y2="${h}" stroke="${C.line}"/>`);

  // 左上角：焦点段起止年
  const fy0 = Math.round(state.focusStart);
  const fy1 = Math.round(Math.min(pack.range[1], g.full ? state.focusStart + state.focusSpan : ry));
  out.push(`<rect x="3" y="${top + 3}" width="${nameCol - 6}" height="${axisH - 6}" rx="4" fill="${C.gold}" fill-opacity="0.12" stroke="${C.gold}" stroke-opacity="0.45"/>`);
  out.push(text(nameCol / 2, top + row1 - 2, String(fy0), { size: L.fs.axis + 1, fill: C.gold, anchor: 'middle', weight: 700 }));
  out.push(text(nameCol / 2, top + axisH - 8, `→ ${fy1}`, { size: L.fs.axis, fill: C.gold, anchor: 'middle' }));
  out.push(`<line x1="0" x2="${nameCol}" y1="${top + axisH - 0.5}" y2="${top + axisH - 0.5}" stroke="${C.line}"/>`);

  // 竖屏提示
  if (L.portrait) {
    out.push(`<rect width="${w}" height="${top}" fill="#161b22"/>`);
    out.push(text(w / 2, top - 7, '↻ 横屏看更清楚', { size: 11, fill: C.text2, anchor: 'middle' }));
  }

  return out.join('');
}

export { yearAt };
