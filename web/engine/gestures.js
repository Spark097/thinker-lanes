// 手势：单指滑动（先定方向再锁定；横向平移时间、纵向滚动泳道，都带惯性）、
// 双指捏合、轻点、滚轮、鼠标拖拽。不认识时间轴，只回调：
//   onPan(dx)  onScroll(dy)  onZoom(anchorX, factor)  onTap(x, y)  onWheel(dx, dy, ctrl, x)

const LOCK_PX = 8;
const TAP_MS = 350;
const FRICTION_MS = 325;

export function attachGestures(el, { onPan, onScroll, onZoom, onTap, onWheel }) {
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
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lastX: e.clientX, lastY: e.clientY, lock, t0: e.timeStamp };
    samples = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }];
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
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (drag.lock === 'h' && dx) onPan(dx);
    if (drag.lock === 'v' && dy) onScroll(-dy);
    samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    while (samples.length > 2 && e.timeStamp - samples[0].t > 100) samples.shift();
  });

  const fling = (v, apply) => {
    let last = performance.now();
    const step = (now) => {
      const d = now - last;
      last = now;
      apply(v * d);
      v *= Math.exp(-d / FRICTION_MS);
      if (Math.abs(v) > 0.01) inertia.raf = requestAnimationFrame(step);
      else inertia = null;
    };
    inertia = { raf: requestAnimationFrame(step) };
  };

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
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (e.type === 'pointercancel') return;
    if (!d.lock) {
      if (e.timeStamp - d.t0 < TAP_MS && onTap) onTap(e.clientX, e.clientY);
      return;
    }
    const a = samples[0];
    const b = samples[samples.length - 1];
    const dt = b.t - a.t;
    if (dt <= 0 || e.timeStamp - b.t > 80) return;
    if (d.lock === 'h') {
      const v = (b.x - a.x) / dt;
      if (Math.abs(v) >= 0.05) fling(v, onPan);
    } else {
      const v = -(b.y - a.y) / dt;
      if (Math.abs(v) >= 0.05) fling(v, onScroll);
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
      onWheel(e.deltaX * unit, e.deltaY * unit, e.ctrlKey, e.clientX, e.shiftKey);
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
