// 文字宽度估算与标签避让：纯函数。

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;

export function textW(str, fontSize) {
  let w = 0;
  for (const ch of String(str)) w += CJK.test(ch) ? fontSize : fontSize * 0.6;
  return w;
}

/**
 * 按优先级放标签，互不重叠。
 * item: {x, w, pri, anchor:'start'|'middle'|'end', row}；同 row 才互相避让。
 * 返回被接受的 item（原对象，加 x0/x1）。
 */
export function placeLabels(items, { gap = 4, minX = -Infinity, maxX = Infinity } = {}) {
  const spans = items.map((it) => {
    const x0 = it.anchor === 'middle' ? it.x - it.w / 2 : it.anchor === 'end' ? it.x - it.w : it.x;
    return { ...it, x0, x1: x0 + it.w };
  });
  const order = spans.map((s, i) => i).sort((a, b) => spans[b].pri - spans[a].pri || a - b);
  const taken = [];
  const out = [];
  for (const i of order) {
    const s = spans[i];
    if (s.x0 < minX || s.x1 > maxX) continue;
    const hit = taken.some((t) => t.row === s.row && s.x0 < t.x1 + gap && t.x0 < s.x1 + gap);
    if (hit) continue;
    taken.push(s);
    out.push(s);
  }
  return out;
}

/** 超长文字的多级退路：依次试 candidates，返回第一个放得下的，否则 null */
export function fitText(candidates, maxW, fontSize, pad = 0) {
  for (const c of candidates) if (c && textW(c, fontSize) + pad <= maxW) return c;
  return null;
}
