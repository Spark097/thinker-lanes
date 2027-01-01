// 手势：单指横向滑动（方向锁定 + 惯性）、双指捏合、滚轮、鼠标拖拽。
// 不认识时间轴，只回调 onPan(dx) / onZoom(anchorX, factor)。

const LOCK_PX = 8;
const FRICTION_MS = 325; // 惯性衰减时间常数

export function attachGestures(el, { onPan, onZoom }) {
  const pts = new Map();
  let drag = null;
  let pinch = null;
  let inertia = null;
  let samples = [];

  const stopInertia = () => {
    if (inertia) cancelAnimationFrame(inertia.raf);
    inertia = null;
  };

  const startDrag = (e, lock = null) => {
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX, lock };
    samples = [{ t: e.timeStamp, x: e.clientX }];
  };

  const startPinch = () => {
    const [a, b] = [...pts.values()];
    pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: (a.x + b.x) / 2 };
    drag = null;
  };

  el.addEventListener('pointerdown', (e) => {
    stopInertia();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 合成事件没有真实指针 */
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) startDrag(e);
    else if (pts.size === 2) startPinch();
  });

  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = (a.x + b.x) / 2;
      if (mid !== pinch.mid) onPan(mid - pinch.mid);
      onZoom(mid, pinch.dist / dist); // 手指张开 → 跨度变小（放大）
      pinch.dist = dist;
      pinch.mid = mid;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.lock) {
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (Math.hypot(dx, dy) < LOCK_PX) return;
      drag.lock = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    }
    if (drag.lock !== 'h') return;
    const dx = e.clientX - drag.lastX;
    drag.lastX = e.clientX;
    if (dx) onPan(dx);
    samples.push({ t: e.timeStamp, x: e.clientX });
    while (samples.length > 2 && e.timeStamp - samples[0].t > 100) samples.shift();
  });

  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pinch) {
      if (pts.size < 2) {
        pinch = null;
        if (pts.size === 1) {
          const [id, pt] = [...pts.entries()][0];
          startDrag({ pointerId: id, clientX: pt.x, clientY: pt.y, timeStamp: e.timeStamp }, 'h');
        }
      }
      return;
    }
    if (drag && drag.id === e.pointerId) {
      const wasH = drag.lock === 'h';
      drag = null;
      if (!wasH || e.type === 'pointercancel') return;
      const a = samples[0];
      const b = samples[samples.length - 1];
      const dt = b.t - a.t;
      if (dt <= 0 || e.timeStamp - b.t > 80) return;
      let v = (b.x - a.x) / dt; // px/ms
      if (Math.abs(v) < 0.05) return;
      let last = performance.now();
      const step = (now) => {
        const d = now - last;
        last = now;
        onPan(v * d);
        v *= Math.exp(-d / FRICTION_MS);
        if (Math.abs(v) > 0.01) inertia.raf = requestAnimationFrame(step);
        else inertia = null;
      };
      inertia = { raf: requestAnimationFrame(step) };
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      stopInertia();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1;
      if (e.ctrlKey) {
        onZoom(e.clientX, Math.exp(e.deltaY * unit * 0.01));
      } else {
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        onPan(-d * unit);
      }
    },
    { passive: false },
  );

  // iOS：挡住页面缩放和边缘手势
  const block = (e) => e.preventDefault();
  el.addEventListener('touchstart', block, { passive: false });
  el.addEventListener('touchmove', block, { passive: false });
  document.addEventListener('gesturestart', block);
  document.addEventListener('gesturechange', block);

  return { stopInertia };
}
