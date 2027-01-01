// 把当前状态画成 SVG 字符串。纯函数（不碰 DOM），方便测试和截图。
import { geometry, timeX, yearAt, rightYear, ticks } from './timeline.js';
import { textW, placeLabels, fitText } from './labels.js';
import { famColors } from './layout.js';
import { shownIdea } from './ideas.js';

const C = {
  bg: '#0e1116',
  text: '#eef1f5',
  text2: '#a3adba',
  line: '#2c333d',
  gold: '#ffc53d',
  event: '#66d9e8', // 事件与“事件→观点”连线
};

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r = (n) => Math.round(n * 10) / 10;
/** 年份：公元前写成“前384” */
const fy = (y) => (y < 0 ? `前${-y}` : String(y));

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
      `<clipPath id="ac"><rect x="0" y="${lanesTop}" width="${w}" height="${L.viewH}"/></clipPath>` +
      `<clipPath id="nc"><rect x="0" y="${lanesTop}" width="${nameCol}" height="${L.viewH}"/></clipPath>` +
      `<linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0.42"/>` +
      `<stop offset="0.75" stop-color="#000" stop-opacity="0.25"/><stop offset="1" stop-color="#000" stop-opacity="0.1"/></linearGradient>` +
      `<marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="#dfe5ec"/></marker>` +
      `<marker id="ao" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" fill="#ff6b6b"/></marker>` +
      `<clipPath id="bc" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"/></clipPath>` +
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
    out.push(`<line x1="${r(x)}" x2="${r(x)}" y1="${L.tickY + L.evH / 2}" y2="${vb}" stroke="#fff" stroke-opacity="0.16" stroke-dasharray="3 3"/>`);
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

  // ---- 人物层：生命线 → 观点关系线 → 问题线 → 肖像徽章、名字、观点气泡 ----
  out.push(`<g clip-path="url(#lc)">`);
  const pos = new Map();
  for (const q of pack.persons || []) {
    const py = L.personY(q);
    if (py) pos.set(q.id, { ...py, cy: Y(py.cy) });
  }
  // 同一行里下一个人从哪儿开始：文字不能写过界
  const rowNext = new Map();
  {
    const rows = new Map();
    for (const q of pack.persons || []) {
      const P = pos.get(q.id);
      if (!P || P.folded) continue;
      const k = `${q.school}#${Math.round(P.cy)}`;
      if (!rows.has(k)) rows.set(k, []);
      rows.get(k).push(q);
    }
    for (const list of rows.values()) {
      list.sort((a, b) => a.born - b.born);
      list.forEach((q, i) => {
        const nx = list[i + 1];
        if (!nx) return rowNext.set(q.id, Infinity);
        let lim = timeX(Math.max(nx.born, yr0), p);
        if (q.origin) {
          // 源头那一行：后人的徽章在观点年才出现，徽章之前的生命线上可以写字
          const ni = shownIdea(pack, nx.id, problem);
          const ix = ni ? timeX(Math.max(nx.born, yr0, Math.min(nx.died, yr1, ni.year)), p) : lim;
          if (ix < w - 8) lim = Math.max(lim, ix - L.rowH / 2 - 6);
        }
        rowNext.set(q.id, lim);
      });
    }
  }
  const base = pack._base || '';
  const fsI = L.fs.idea;
  const fsN = L.fs.person;
  const lifeParts = [];
  const topParts = [];
  const pointOf = new Map(); // 观点 id → 画面上的点 {x, y, r}
  const drawnMain = [];
  const bubble = (x, cy, str, size, c, op) => {
    // cy 是气泡上沿
    const tw = textW(str, size);
    topParts.push(`<rect x="${r(x)}" y="${r(cy)}" width="${r(tw + 8)}" height="${size + 3}" rx="3" fill="${C.bg}" fill-opacity="${r(0.9 * op)}" stroke="${c.barEdge}" stroke-opacity="${r(0.7 * op)}"/>`);
    topParts.push(text(x + 4, cy + size * 0.95, str, { size, fill: C.text, opacity: op }));
    return tw + 8;
  };
  const originBadges = [];
  for (const q of pack.persons || []) {
    const P = pos.get(q.id);
    if (!P || P.cy < lanesTop - 30 || P.cy > vb + 30) continue;
    if (q.origin) {
      // 源头：徽章放在源头栏（泳道名列右侧），名字和观点写在本行时间区的最左端
      if (P.folded || P.cy + P.h / 2 > vb + 1 || P.cy - P.h / 2 < lanesTop - 1) continue;
      const c = famColors(P.lane.famIndex);
      const dim = problem && !members.has(q.id);
      const op = dim ? 0.25 : 1;
      const idea = shownIdea(pack, q.id, problem);
      const R = P.h / 2 - 1.5;
      const cx = nameCol - L.srcW / 2;
      originBadges.push({ q, c, op, cx, cy: P.cy, R, hi: problem && members.has(q.id) });
      if (idea) pointOf.set(idea.id, { x: cx, y: P.cy, r: R + 1, origin: true });
      const tx = nameCol + 4;
      const limit = Math.min(rowNext.get(q.id) ?? Infinity, w) - 4;
      const nm = fitText([`${q.name} ${fy(q.born)}–${fy(q.died)}`, q.name], limit - tx, fsN);
      if (nm) topParts.push(text(tx, P.cy - 3, nm, { size: fsN, fill: C.text, weight: 600, opacity: op, halo: C.bg }));
      if (idea) {
        const chars = [...idea.text];
        const cands = [idea.text];
        for (let n = chars.length - 1; n >= 4; n--) cands.push(chars.slice(0, n).join('') + '…');
        const str = fitText(cands, limit - tx - 8, fsI);
        if (str) bubble(tx, P.cy, str, fsI, c, op);
      }
      continue;
    }
    const b = Math.max(q.born, yr0);
    const d = Math.min(q.died, yr1);
    const x0 = timeX(b, p);
    const x1 = timeX(d, p);
    if (x0 > w || x1 < nameCol) continue;
    const c = famColors(P.lane.famIndex);
    const dim = problem && !members.has(q.id);
    const op = dim ? 0.25 : 1;
    const cut = !P.folded && (P.cy + P.h / 2 > vb + 1 || P.cy - P.h / 2 < lanesTop - 1); // 被上下边切掉一半：只画线
    if (P.folded) {
      lifeParts.push(`<rect x="${r(x0)}" y="${r(P.cy - 1.5)}" width="${r(Math.max(1, x1 - x0))}" height="3" rx="1.5" fill="${c.barEdge}" fill-opacity="${dim ? 0.2 : 0.75}"/>`);
      continue;
    }
    // 生命线：细线，两端短竖
    lifeParts.push(`<path d="M${r(x0)} ${r(P.cy)}H${r(x1)}M${r(x0)} ${r(P.cy - 4)}v8${q.died <= yr1 && !q.alive ? `M${r(x1)} ${r(P.cy - 4)}v8` : ''}" stroke="${c.barEdge}" stroke-opacity="${r(0.6 * op)}" stroke-width="2" fill="none"/>`);
    if (x1 <= bx + 0.5 || cut) {
      // 整个人都在压缩带里、或被边切掉：只留线；若在选中的问题线上，留一个点让问题线接得上
      if (problem && members.has(q.id) && !cut) {
        const mi = shownIdea(pack, q.id, problem);
        const mx = Math.max(x0, Math.min(x1, timeX(Math.max(b, Math.min(d, mi.year)), p)));
        topParts.push(`<circle cx="${r(mx)}" cy="${r(P.cy)}" r="4.5" fill="${c.bar}" stroke="${problemColor(pack, L, problem)}" stroke-width="2"/>`);
        pointOf.set(mi.id, { x: mx, y: P.cy, r: 5 });
      }
      continue;
    }

    const idea = shownIdea(pack, q.id, problem);
    const R = P.h / 2 - 1.5;
    const vs = Math.max(x0, bx + 1);
    const ve = Math.min(x1, w);
    if (ve - vs < 2 * R + 2) continue;
    const ix = idea ? timeX(Math.max(b, Math.min(d, idea.year)), p) : vs;
    // 观点年已经过去：徽章停在可见段左端；观点年贴着卒年：往左收进线内
    const cx = ix > ve + 1 ? ix : Math.max(vs + R, Math.min(ix, ve - R));
    const limit = Math.min(rowNext.get(q.id) ?? Infinity, w) - 4;
    if (cx > ve - R + 0.5) {
      // 观点年还在屏幕右边：先在线左端写上名字和生卒年，徽章等观点年进屏再出现
      const lab = fitText([`${q.name} ${fy(q.born)}–${q.alive ? '' : fy(q.died)}`, q.name], limit - vs - 6, fsN);
      if (lab) topParts.push(text(vs + 6, P.cy - 4, lab, { size: fsN, fill: C.text2, opacity: op, halo: C.bg }));
      continue;
    }
    const hi = problem && members.has(q.id);
    const ring = hi ? problemColor(pack, L, problem) : c.barEdge;

    // 徽章：有肖像用肖像，没有就写姓氏首字
    if (q.portrait) {
      topParts.push(`<circle cx="${r(cx)}" cy="${r(P.cy)}" r="${r(R)}" fill="${C.bg}"/>`);
      topParts.push(`<image href="${esc(base + q.portrait)}" x="${r(cx - R)}" y="${r(P.cy - R)}" width="${r(2 * R)}" height="${r(2 * R)}" clip-path="url(#bc)" preserveAspectRatio="xMidYMid slice" opacity="${op}"/>`);
    } else {
      topParts.push(`<circle cx="${r(cx)}" cy="${r(P.cy)}" r="${r(R)}" fill="${c.bar}" fill-opacity="${op}"/>`);
      topParts.push(text(cx, P.cy + R * 0.42, [...q.name][0], { size: r(R * 1.15), fill: C.text, anchor: 'middle', weight: 700, opacity: op }));
    }
    topParts.push(`<circle cx="${r(cx)}" cy="${r(P.cy)}" r="${r(R)}" fill="none" stroke="${ring}" stroke-width="${hi ? 2.5 : 1.5}" stroke-opacity="${op}"/>`);
    if (idea) {
      pointOf.set(idea.id, { x: cx, y: P.cy, r: R + 1 });
      drawnMain.push({ idea, cx, cy: P.cy, R });
    }

    // 名字 + 生卒年（线上方），观点气泡（线下方）
    const tx = cx + R + 4;
    let end = tx;
    let aboveEnd = cx + R;
    let belowEnd = cx + R;
    const yrs = q.alive ? `${fy(q.born)}–` : `${fy(q.born)}–${fy(q.died)}`;
    const nw = textW(q.name, fsN);
    if (tx + nw <= limit) {
      topParts.push(text(tx, P.cy - 3, q.name, { size: fsN, fill: C.text, weight: 600, opacity: op, halo: C.bg }));
      end = tx + nw;
      const yw = textW(yrs, fsN);
      if (tx + nw + 4 + yw <= limit) {
        topParts.push(text(tx + nw + 4, P.cy - 3, yrs, { size: fsN, fill: C.text2, opacity: op, halo: C.bg }));
        end = tx + nw + 4 + yw;
      }
      aboveEnd = end;
    }
    if (idea) {
      const chars = [...idea.text];
      const cands = [idea.text];
      for (let n = chars.length - 1; n >= 4; n--) cands.push(chars.slice(0, n).join('') + '…');
      const str = fitText(cands, limit - tx - 8, fsI);
      if (str) {
        belowEnd = tx + bubble(tx, P.cy, str, fsI, c, op);
        end = Math.max(end, belowEnd);
      }
    }

    // 其他观点和著作：各放在自己的年份上。线下方、线上方各一条“车道”，
    // 先试线下方，挤了换线上方，都挤就只留记号。放大到一定程度才写观点的字。
    const showExtras = state.focusSpan <= 40;
    const occ = { above: [[cx - R - 3, aboveEnd + 4]], below: [[cx - R - 3, belowEnd + 4]] };
    const free = (lane, a0, a1) => a0 >= vs - 2 && a1 <= limit && occ[lane].every(([u, v]) => a1 < u || a0 > v);
    const marks = [
      ...(pack._ideas?.byPerson.get(q.id) || []).filter((i) => i !== idea).map((i) => ({ kind: 'idea', year: i.year, i })),
      ...(q.works || []).map((wk) => ({ kind: 'work', year: wk.year, wk })),
    ].sort((a, b2) => a.year - b2.year || (a.kind === 'idea' ? -1 : 1));
    for (const m of marks) {
      const mx = timeX(Math.max(b, Math.min(d, m.year)), p);
      if (mx < vs || mx < bx + 2 || mx > limit || Math.abs(mx - cx) < R + 4) continue;
      if (m.kind === 'idea') {
        const inProblem = !problem || (m.i.problems || []).includes(problem.id);
        const mo = inProblem ? op : op * 0.45;
        topParts.push(`<circle cx="${r(mx)}" cy="${r(P.cy)}" r="4" fill="${C.bg}" stroke="${c.barEdge}" stroke-width="2" stroke-opacity="${mo}"/>`);
        pointOf.set(m.i.id, { x: mx, y: P.cy, r: 5 });
        if (!showExtras) continue;
        const fs2 = L.fs.work + 1;
        const bw = textW(m.i.text, fs2) + 8;
        const x0 = mx + 6;
        for (const lane of ['below', 'above']) {
          if (!free(lane, mx - 5, x0 + bw)) continue;
          const top = lane === 'below' ? P.cy + 1 : P.cy - fs2 - 5;
          bubble(x0, top, m.i.text, fs2, c, mo);
          occ[lane].push([mx - 5, x0 + bw]);
          break;
        }
      } else {
        const sz = 3.5;
        topParts.push(`<path d="M${r(mx)} ${r(P.cy - sz)}L${r(mx + sz)} ${r(P.cy)}L${r(mx)} ${r(P.cy + sz)}L${r(mx - sz)} ${r(P.cy)}z" fill="${C.text}" fill-opacity="${r(0.85 * op)}"/>`);
        const t2 = `《${m.wk.title}》`;
        const tw = textW(t2, L.fs.work);
        if (showExtras && free('above', mx - 4, mx + 5 + tw)) {
          topParts.push(text(mx + 5, P.cy - 4, t2, { size: L.fs.work, fill: C.text2, opacity: op, halo: C.bg }));
          occ.above.push([mx - 4, mx + 5 + tw]);
        }
      }
    }
  }
  out.push(...lifeParts);

  // 观点之间的关系：实线箭头 = 继承，红虚线 + × = 反驳，灰点线 = 相近
  const lateArcs = []; // 从源头栏出发的线，画在泳道名列之上
  for (const idea of pack.ideas || []) {
    const B = pointOf.get(idea.id);
    if (!B) continue;
    for (const rep of idea.replies || []) {
      const A = pointOf.get(rep.idea);
      if (!A) continue;
      if (Math.min(A.y, B.y) < lanesTop || Math.max(A.y, B.y) > vb) continue;
      if ((!A.origin && A.x < bx + 2) || (!B.origin && B.x < bx + 2)) continue;
      const sink = A.origin ? lateArcs : out;
      const opp = rep.kind === 'oppose';
      const aff = rep.kind === 'affinity'; // 问题相近、没有直接师承：灰色点线，不带箭头
      const col = opp ? '#ff6b6b' : aff ? C.text2 : '#dfe5ec';
      const so = (problem ? 0.95 : 0.75) * (A.origin ? 0.55 : 1); // 源头拉出的线长，淡一些
      // 一律画成向上拱起的弧，从徽章顶上出发、落到徽章顶上，不和生命线平行
      const ya = A.y - A.r;
      const yb = B.y - B.r - 1;
      const lift = Math.min(70, Math.max(16, Math.abs(B.x - A.x) * 0.25));
      const cyc = Math.min(ya, yb) - lift;
      const mx = (A.x + B.x) / 2;
      const my = (ya + 2 * cyc + yb) / 4;
      let d = `M${r(A.x)} ${r(ya)}Q${r(mx)} ${r(cyc)} ${r(B.x)} ${r(yb)}`;
      let mxx = mx;
      let myy = my;
      if (A.origin && B.origin) {
        // 源头之间：在源头栏右侧向外鼓出的弧
        const bulge = A.x + L.srcW * 0.5 + Math.min(60, Math.abs(B.y - A.y) * 0.25);
        const y1 = A.y + (B.y > A.y ? A.r : -A.r);
        const y2 = B.y + (B.y > A.y ? -B.r - 1 : B.r + 1);
        d = `M${r(A.x)} ${r(y1)}C${r(bulge)} ${r(y1)} ${r(bulge)} ${r(y2)} ${r(B.x)} ${r(y2)}`;
        mxx = A.x + (bulge - A.x) * 0.75;
        myy = (y1 + y2) / 2;
      }
      sink.push(`<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${so}" stroke-width="${aff ? 1.6 : 2}"${opp ? ' stroke-dasharray="5 3"' : aff ? ' stroke-dasharray="1.5 4" stroke-linecap="round"' : ''}${aff ? '' : ` marker-end="url(#${opp ? 'ao' : 'ah'})"`}/>`);
      if (opp) sink.push(text(mxx, myy + 4, '×', { size: 12, fill: col, anchor: 'middle', weight: 700, opacity: so, halo: C.bg }));
    }
  }

  // 问题线：按时间串起这个问题下的观点
  if (problem) {
    const col = problemColor(pack, L, problem);
    const pts = problem.members.map((m) => ({ ...pointOf.get(m.idea), yy: m.year })).filter((pt) => pt.x !== undefined);
    pts.sort((a, b) => a.yy - b.yy);
    if (pts.length) {
      let d = `M${r(pts[0].x)} ${r(pts[0].y)}`;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const mx = (a.x + b.x) / 2;
        d += `C${r(mx)} ${r(a.y)} ${r(mx)} ${r(b.y)} ${r(b.x)} ${r(b.y)}`;
      }
      const seg = (d2, sink) => {
        sink.push(`<path d="${d2}" fill="none" stroke="${C.bg}" stroke-opacity="0.7" stroke-width="6" stroke-linecap="round"/>`);
        sink.push(`<path d="${d2}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`);
      };
      seg(d, out);
      // 开头几站在源头栏：这一段另画一份在泳道名列之上，不被名列挡住
      let k = 0;
      while (k < pts.length && pts[k].origin) k++;
      if (k > 0 && k < pts.length) k++;
      if (k > 1) {
        let d2 = `M${r(pts[0].x)} ${r(pts[0].y)}`;
        for (let i = 1; i < k; i++) {
          const a = pts[i - 1];
          const b2 = pts[i];
          if (a.origin && b2.origin) {
            const bx2 = Math.max(a.x, b2.x) + L.srcW * 0.6;
            d2 += `C${r(bx2)} ${r(a.y)} ${r(bx2)} ${r(b2.y)} ${r(b2.x)} ${r(b2.y)}`;
          } else {
            const mx = (a.x + b2.x) / 2;
            d2 += `C${r(mx)} ${r(a.y)} ${r(mx)} ${r(b2.y)} ${r(b2.x)} ${r(b2.y)}`;
          }
        }
        seg(d2, lateArcs);
      }
    }
  }

  // 事件引出的观点：从事件竖线到徽章，金色点线
  const evById = new Map((pack.events || []).map((e) => [e.id, e]));
  for (const m of drawnMain) {
    const e = m.idea.event && evById.get(m.idea.event);
    if (!e) continue;
    const ex = timeX(e.year, p);
    if (ex < bx + 2 || ex > w || m.cy < lanesTop || m.cy > vb) continue;
    const gap = Math.abs(m.cx - ex) - m.R;
    if (gap > 320) continue;
    // 从事件带的点沿事件线往下，到这个人那一行再拐向徽章
    const xe = gap > 3 ? m.cx + (ex < m.cx ? -m.R - 1 : m.R + 1) : ex;
    out.push(`<path d="M${r(ex)} ${r(L.tickY + L.evH / 2)}V${r(m.cy)}H${r(xe)}" fill="none" stroke="${C.event}" stroke-width="2" stroke-dasharray="2 3" stroke-linecap="round" stroke-opacity="0.9"/>`);
    out.push(`<circle cx="${r(ex)}" cy="${r(m.cy)}" r="3" fill="${C.event}"/>`);
  }

  // 关键年竖线在人物层上再描一遍淡线，不被盖断
  for (const k of pack.keyYears || []) {
    const x = timeX(k, p);
    if (x < bx || x > w) continue;
    out.push(`<line x1="${r(x)}" x2="${r(x)}" y1="${lanesTop}" y2="${vb}" stroke="${C.gold}" stroke-width="1" stroke-opacity="0.3"/>`);
  }
  out.push(...topParts);
  out.push(`</g>`);

  // ---- 上一个/下一个内容包：滑到头时出现在事件带两端 ----
  L.packLinks = [];
  {
    const ey = L.tickY + L.evH / 2;
    const pill = (str, x0, id) => {
      const tw = textW(str, L.fs.event);
      const ph = L.evH - 4;
      out.push(`<rect x="${r(x0)}" y="${r(ey - ph / 2)}" width="${r(tw + 12)}" height="${r(ph)}" rx="${r(ph / 2)}" fill="${C.gold}"/>`);
      out.push(text(x0 + 6, ey + L.fs.event * 0.36, str, { size: L.fs.event, fill: C.bg, weight: 700 }));
      L.packLinks.push({ id, x0, x1: x0 + tw + 12, y0: ey - ph / 2 - 4, y1: ey + ph / 2 + 4 });
      return tw + 12;
    };
    if (pack.next && ry >= yr1 - 0.5) {
      const str = `${pack.next.name} →`;
      pill(str, w - textW(str, L.fs.event) - 12 - 6, pack.next.id);
    }
    if (pack.prev && state.focusStart <= yr0 + 0.01) pill(`← ${pack.prev.name}`, nameCol + 4, pack.prev.id);
  }

  // ---- 事件带：时间轴下面一行 ----
  {
    const ey = L.tickY + L.evH / 2;
    const responded = new Set((pack.ideas || []).map((i) => i.event).filter(Boolean));
    const list = (pack.events || [])
      .map((e) => ({ e, x: timeX(e.year, p) }))
      .filter(({ x }) => x > bx + 2 && x < w - 2)
      .sort((a, b2) => (responded.has(b2.e.id) ? 1 : 0) - (responded.has(a.e.id) ? 1 : 0) || a.x - b2.x);
    const taken = L.packLinks.map((k) => [k.x0, k.x1]);
    for (const { e, x } of list) {
      out.push(`<circle cx="${r(x)}" cy="${r(ey)}" r="${responded.has(e.id) ? 3.5 : 2.2}" fill="${responded.has(e.id) ? C.event : C.text2}"/>`);
    }
    for (const { e, x } of list) {
      const hot = responded.has(e.id);
      const tw = textW(e.name, L.fs.event);
      const right = x + 5 + tw <= w - 4;
      const a0 = right ? x - 3 : x - 5 - tw;
      const a1 = right ? x + 5 + tw : x + 3;
      const fits = a0 >= bx + 2 && !taken.some(([u, v]) => a0 < v + 6 && u < a1 + 6);
      if (!fits) continue;
      taken.push([a0, a1]);
      out.push(text(right ? x + 5 : x - 5, ey + L.fs.event * 0.36, e.name, { size: L.fs.event, fill: hot ? C.event : C.text2, anchor: right ? 'start' : 'end', halo: C.bg }));
    }
  }

  // ---- 时间轴 ----
  out.push(`<rect x="${nameCol}" y="${top}" width="${w - nameCol}" height="${axisH}" fill="${C.bg}" fill-opacity="0"/>`);
  out.push(`<line x1="${nameCol}" x2="${w}" y1="${top + axisH - 0.5}" y2="${top + axisH - 0.5}" stroke="${C.line}"/>`);
  out.push(`<line x1="${nameCol}" x2="${w}" y1="${L.tickY - 0.5}" y2="${L.tickY - 0.5}" stroke="${C.line}" stroke-opacity="0.6"/>`);
  const yearLabels = [];
  for (const t of tk) {
    if (t.x < nameCol || t.x > w) continue;
    const y2 = L.tickY;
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
    const yb = L.tickY - 5;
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
    const y = l.row === 1 ? top + row1 - 5 : L.tickY - 7;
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
      const lab = fitText([names.join('·'), names.map((n) => [...n][0]).join('·'), `${ln.schools.length} 派`], nameCol - L.srcW - tx - 2, L.fs.work) ?? '';
      out.push(text(tx, y + ln.h / 2 + L.fs.work * 0.36, lab, { size: L.fs.work, fill: C.text2 }));
      continue;
    }
    if (ln.thin) {
      const one = fitText([String(ln.label).replace('|', ''), String(ln.label).split('|')[0]], nameCol - L.srcW - tx - 2, L.fs.work) ?? '';
      out.push(text(tx, y + ln.h / 2 + L.fs.work * 0.36, one, { size: L.fs.work, fill: C.text2 }));
      continue;
    }
    // 短名里的 | 表示换行（每行不超过 4 个字）
    const lines = String(ln.label).split('|');
    const lh = L.fs.lane * 1.2;
    const top0 = Math.max(y, lanesTop + (Y(L.famBlocks.find((fb) => fb.idx === ln.famIndex)?.y0 ?? 0) < lanesTop ? L.gapH : 0)); // 泳道上半截被卷走时，名字跟着往下挪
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
    const lab = fitText([L.desktop ? gp.family.name : null, gp.family.short].filter(Boolean), nameCol - L.srcW - 16, L.fs.fam) ?? '';
    out.push(text(3, y + L.gapH / 2 + L.fs.fam * 0.36, `${mark} ${lab}`, { size: L.fs.fam, fill: c.text, weight: 600 }));
  }
  // 吸顶：大类名滚出屏幕时，钉在泳道区顶部
  const cur = L.famBlocks.find((b) => Y(b.y0) < lanesTop && Y(b.y1) > lanesTop + L.gapH);
  if (cur) {
    const c = famColors(cur.idx);
    const lab = fitText([L.desktop ? cur.family.name : null, cur.family.short].filter(Boolean), nameCol - L.srcW - 16, L.fs.fam) ?? '';
    out.push(`<rect x="0" y="${lanesTop}" width="${nameCol}" height="${L.gapH}" fill="${C.bg}" fill-opacity="0.92"/>`);
    out.push(text(3, lanesTop + L.gapH / 2 + L.fs.fam * 0.36, `${cur.folded ? '▸' : '▾'} ${lab}`, { size: L.fs.fam, fill: c.text, weight: 600 }));
  }
  out.push(`</g>`);
  out.push(`<line x1="${nameCol - 0.5}" x2="${nameCol - 0.5}" y1="${top}" y2="${vb}" stroke="${C.line}"/>`);
  if (L.srcW) {
    out.push(`<line x1="${nameCol - L.srcW - 0.5}" x2="${nameCol - L.srcW - 0.5}" y1="${lanesTop}" y2="${vb}" stroke="${C.line}" stroke-dasharray="2 3"/>`);
    out.push(`<g clip-path="url(#ac)">`, ...lateArcs);
    for (const o of originBadges) {
      const ring = o.hi ? problemColor(pack, L, problem) : o.c.barEdge;
      if (o.q.portrait) {
        out.push(`<circle cx="${r(o.cx)}" cy="${r(o.cy)}" r="${r(o.R)}" fill="${C.bg}"/>`);
        out.push(`<image href="${esc((pack._base || '') + o.q.portrait)}" x="${r(o.cx - o.R)}" y="${r(o.cy - o.R)}" width="${r(2 * o.R)}" height="${r(2 * o.R)}" clip-path="url(#bc)" preserveAspectRatio="xMidYMid slice" opacity="${o.op}"/>`);
      } else {
        out.push(`<circle cx="${r(o.cx)}" cy="${r(o.cy)}" r="${r(o.R)}" fill="${o.c.bar}" fill-opacity="${o.op}"/>`);
        out.push(text(o.cx, o.cy + o.R * 0.42, [...o.q.name][0], { size: r(o.R * 1.15), fill: C.text, anchor: 'middle', weight: 700, opacity: o.op }));
      }
      out.push(`<circle cx="${r(o.cx)}" cy="${r(o.cy)}" r="${r(o.R)}" fill="none" stroke="${ring}" stroke-width="${o.hi ? 2.5 : 1.5}" stroke-opacity="${o.op}" stroke-dasharray="3 2"/>`);
    }
    out.push(`</g>`);
  }

  // 纵向滚动条
  if (L.maxScroll > 0) {
    const th = Math.max(24, (L.viewH * L.viewH) / L.contentH);
    const ty = lanesTop + (L.scrollY / L.maxScroll) * (L.viewH - th);
    out.push(`<rect x="${w - 4}" y="${r(ty)}" width="3" height="${r(th)}" rx="1.5" fill="${C.text2}" fill-opacity="0.45"/>`);
  }

  // 左上角：焦点段起止年
  const fy0 = Math.round(state.focusStart);
  const fy1 = Math.round(Math.min(yr1, g.full ? state.focusStart + state.focusSpan : ry));
  out.push(`<rect x="3" y="${top + 3}" width="${nameCol - 6}" height="${L.tickY - top - 6}" rx="4" fill="${C.gold}" fill-opacity="0.12" stroke="${C.gold}" stroke-opacity="0.45"/>`);
  out.push(text(nameCol / 2, top + row1 - 2, String(fy0), { size: L.fs.axis + 1, fill: C.gold, anchor: 'middle', weight: 700 }));
  out.push(text(nameCol / 2, L.tickY - 8, `→ ${fy1}`, { size: L.fs.axis, fill: C.gold, anchor: 'middle' }));
  if (L.srcW) out.push(text(nameCol - L.srcW / 2, L.tickY + L.evH / 2 + L.fs.event * 0.36, '源头', { size: L.fs.event - 1, fill: C.text2, anchor: 'middle' }));
  out.push(text((nameCol - L.srcW) / 2, L.tickY + L.evH / 2 + L.fs.event * 0.36, '事件', { size: L.fs.event, fill: C.text2, anchor: 'middle' }));
  out.push(`<line x1="0" x2="${nameCol}" y1="${top + axisH - 0.5}" y2="${top + axisH - 0.5}" stroke="${C.line}"/>`);

  // ---- 图例：问题线 ----
  if (L.legendH > 0) {
    const y0 = h - L.legendH;
    out.push(`<rect x="0" y="${y0}" width="${w}" height="${L.legendH}" fill="#0a0c10"/>`);
    out.push(`<line x1="0" x2="${w}" y1="${y0 + 0.5}" y2="${y0 + 0.5}" stroke="${C.line}"/>`);
    const { chipH, lineH } = L.legend;
    for (const ch of L.legend.chips) {
      const cy = y0 + 4 + ch.line * lineH + chipH / 2;
      if (ch.kind === 'note') {
        const opp = ch.style === 'oppose';
        const aff = ch.style === 'affinity';
        const col = opp ? '#ff6b6b' : aff ? C.text2 : '#dfe5ec';
        out.push(`<path d="M${r(ch.x)} ${r(cy)}h16" stroke="${col}" stroke-width="1.5"${opp ? ' stroke-dasharray="4 3"' : aff ? ' stroke-dasharray="1.5 3" stroke-linecap="round"' : ''}${aff ? '' : ` marker-end="url(#${opp ? 'ao' : 'ah'})"`}/>`);
        out.push(text(ch.x + 20, cy + L.fs.legend * 0.36, ch.text, { size: L.fs.legend, fill: C.text2 }));
        continue;
      }
      if (ch.kind === 'set') {
        out.push(text(ch.x, cy + L.fs.legend * 0.36, ch.text, { size: L.fs.legend, fill: C.text2, weight: 600 }));
        continue;
      }
      const on = state.problem === ch.id;
      out.push(`<rect x="${r(ch.x)}" y="${r(cy - chipH / 2)}" width="${r(ch.w)}" height="${chipH}" rx="${chipH / 2}" fill="${on ? ch.color : 'none'}" stroke="${ch.color}" stroke-opacity="${on ? 1 : 0.55}"/>`);
      out.push(`<circle cx="${r(ch.x + (L.desktop ? 8 : 6.5))}" cy="${r(cy)}" r="3.5" fill="${on ? C.bg : ch.color}"/>`);
      out.push(text(ch.x + (L.desktop ? 14 : 11), cy + L.fs.legend * 0.36, ch.text, { size: L.fs.legend, fill: on ? C.bg : C.text, weight: on ? 700 : undefined }));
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
  for (const k of L.packLinks || []) if (x >= k.x0 && x <= k.x1 && y >= k.y0 && y <= k.y1) return { kind: 'pack', id: k.id };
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
