// 组装：读数据包 → 版面 → 画 → 接手势。
import { layout } from './layout.js';
import { render, timeParams } from './render.js';
import { pan, zoom, clampFocus, clampSpan, DEFAULTS } from './timeline.js';
import { attachGestures } from './gestures.js';

export async function start(svg, packUrl) {
  const pack = await (await fetch(packUrl)).json();
  const q = new URLSearchParams(location.search);
  let state = {
    focusStart: Number(q.get('start')) || pack.range[0],
    focusSpan: clampSpan(Number(q.get('span')) || DEFAULTS.focusSpan),
  };
  let L;
  let raf = 0;
  document.title = pack.name;

  const P = () => timeParams(state, pack, L);
  const apply = (np) => {
    state = { ...state, focusStart: np.focusStart, focusSpan: np.focusSpan };
    schedule();
  };
  const draw = () => {
    raf = 0;
    svg.innerHTML = render(state, pack, L);
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(draw);
  };
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    L = layout(w, h, pack);
    state = { ...state, focusStart: clampFocus(P()).focusStart };
    draw();
  };

  window.addEventListener('resize', resize);
  resize();

  attachGestures(svg, {
    onPan: (dx) => apply(pan(P(), dx)),
    onZoom: (x, factor) => apply(zoom(P(), x, state.focusSpan * factor)),
  });

  // 给测试用
  window.__tl = {
    pack,
    get state() {
      return { ...state };
    },
    get layout() {
      return L;
    },
  };
  document.documentElement.dataset.ready = '1';
}
