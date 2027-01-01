// 组装：读数据包 → 版面 → 画 → 接手势。
import { layout } from './layout.js';
import { render, timeParams, hitTest } from './render.js';
import { pan, zoom, clampFocus, clampSpan, DEFAULTS } from './timeline.js';
import { attachGestures } from './gestures.js';
import { prepare } from './ideas.js';

export async function start(svg, packUrl) {
  const q0 = new URLSearchParams(location.search);
  const pid = q0.get('pack');
  if (pid && /^[a-z0-9_-]+$/.test(pid)) packUrl = packUrl.replace(/packs\/[^/]+\//, `packs/${pid}/`);
  const pack = prepare(await (await fetch(packUrl)).json());
  pack._base = new URL('.', new URL(packUrl, location.href)).href;
  // 先把肖像载入缓存，首屏就有图（最多等 4 秒）
  await Promise.race([
    Promise.all((pack.persons || []).filter((x) => x.portrait).map((x) => new Promise((ok) => {
      const im = new Image();
      im.onload = im.onerror = ok;
      im.src = pack._base + x.portrait;
    }))),
    new Promise((ok) => setTimeout(ok, 4000)),
  ]);
  const q = new URLSearchParams(location.search);
  // 默认问题线亮着时，视野放宽到内容包指定的 defaultSpan，让这条线大半落在一屏里
  const landing = !q.has('problem') && !q.has('span') && pack.defaultSpan;
  let state = {
    focusStart: q.get('at') === 'end' ? pack.range[1] : Number(q.get('start')) || pack.range[0],
    focusSpan: clampSpan(Number(q.get('span')) || (landing ? pack.defaultSpan : DEFAULTS.focusSpan)),
    // 不带 problem 参数时亮着内容包指定的默认问题线；problem=none 表示不选
    problem: q.has('problem')
      ? (pack.problems || []).some((x) => x.id === q.get('problem')) ? q.get('problem') : null
      : (pack.problems || []).some((x) => x.id === pack.defaultProblem) ? pack.defaultProblem : null,
  };
  const view = {
    folded: new Set((q.get('fold') || '').split(',').filter(Boolean)),
    scrollY: Number(q.get('scroll')) || 0,
  };
  let L;
  let raf = 0;
  document.title = pack.name;

  const relayout = () => {
    L = layout(window.innerWidth, window.innerHeight, pack, { ...view, problem: state.problem });
    view.scrollY = L.scrollY;
  };
  const P = () => timeParams(state, pack, L);
  const draw = () => {
    raf = 0;
    relayout();
    svg.innerHTML = render(state, pack, L);
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(draw);
  };
  const apply = (np) => {
    state = { ...state, focusStart: np.focusStart, focusSpan: np.focusSpan };
    schedule();
  };
  const scrollBy = (dy) => {
    view.scrollY = Math.min(L.maxScroll, Math.max(0, view.scrollY + dy));
    schedule();
  };
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    relayout();
    state = { ...state, focusStart: clampFocus(P()).focusStart };
    draw();
  };

  window.addEventListener('resize', resize);
  resize();

  attachGestures(svg, {
    onPan: (dx) => apply(pan(P(), dx)),
    onScroll: scrollBy,
    onZoom: (x, factor) => apply(zoom(P(), x, state.focusSpan * factor)),
    onTap: (x, y) => {
      const hit = hitTest(x, y, pack, L);
      if (!hit) return;
      if (hit.kind === 'pack') {
        // 换内容包：往后从头看，往回从尾看；同一个问题线两边都有就保留
        const n = new URLSearchParams({ pack: hit.id });
        if (pack.prev?.id === hit.id) n.set('at', 'end');
        n.set('problem', state.problem || 'none');
        location.search = n.toString();
        return;
      }
      if (hit.kind === 'problem') {
        state = { ...state, problem: state.problem === hit.id ? null : hit.id };
        view.scrollY = 0; // 换了视图，从顶上看起
      }
      if (hit.kind === 'family') {
        if (view.folded.has(hit.id)) view.folded.delete(hit.id);
        else view.folded.add(hit.id);
      }
      schedule();
    },
    onWheel: (dx, dy, ctrl, x, shift) => {
      if (ctrl) return apply(zoom(P(), x, state.focusSpan * Math.exp(dy * 0.01)));
      const horizontal = shift || Math.abs(dx) > Math.abs(dy);
      if (horizontal) return apply(pan(P(), -(shift ? dy || dx : dx)));
      // 纵向滚轮：能滚泳道就滚泳道，否则当平移
      if (L.maxScroll > 0) scrollBy(dy);
      else apply(pan(P(), -dy));
    },
  });

  // 给测试用
  window.__tl = {
    pack,
    get state() {
      return { ...state, scrollY: view.scrollY, folded: [...view.folded] };
    },
    get layout() {
      return L;
    },
  };
  document.documentElement.dataset.ready = '1';
}
