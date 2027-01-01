// 版面：根据视口和数据包算出各区域位置。纯函数。
import { textW } from './labels.js';

// 大类底色的色相，按大类顺序循环取用（与具体大类无关）
const HUES = [212, 18, 150, 275, 42, 190, 330];

export function famColors(i) {
  const h = HUES[i % HUES.length];
  return {
    laneA: `hsl(${h} 30% 14%)`,
    laneB: `hsl(${h} 30% 18%)`,
    spine: `hsl(${h} 60% 60%)`,
    text: `hsl(${h} 55% 72%)`,
  };
}

export function layout(w, h, pack) {
  const portrait = h > w;
  const desktop = w >= 1024 && h >= 600;
  const top = portrait ? 22 : 0;
  const fs = {
    lane: desktop ? 13 : 11,
    fam: desktop ? 12 : 10,
    axis: desktop ? 12 : 11,
    period: desktop ? 12 : 11,
  };
  const row1 = desktop ? 22 : 17;
  const row2 = desktop ? 24 : 19;
  const axisH = row1 + row2;
  const spineW = 3;
  const famColW = desktop ? 0 : 11;
  const laneX = spineW + famColW + 1;

  const families = [...pack.families].sort((a, b) => a.order - b.order);
  const famIdx = new Map(families.map((f, i) => [f.id, i]));
  const schools = [...pack.schools].sort(
    (a, b) => famIdx.get(a.family) - famIdx.get(b.family) || a.order - b.order,
  );

  const laneLabel = (s) => (desktop ? s.name : s.short);
  let nameCol = 64;
  if (desktop) {
    const maxW = Math.max(...schools.map((s) => textW(s.name, fs.lane)));
    nameCol = Math.ceil(laneX + 8 + maxW + 14);
  }

  const gap = 4;
  const lanesTop = top + axisH;
  const avail = h - lanesTop - gap * (families.length - 1);
  const laneH = avail / schools.length;

  const lanes = [];
  const famBlocks = families.map((f, i) => ({ family: f, idx: i, y0: Infinity, y1: -Infinity }));
  let y = lanesTop;
  let prevFam = null;
  let inFam = 0;
  for (const s of schools) {
    const fi = famIdx.get(s.family);
    if (prevFam !== null && fi !== prevFam) {
      y += gap;
      inFam = 0;
    }
    lanes.push({ school: s, famIndex: fi, inFam, y, h: laneH, label: laneLabel(s) });
    const b = famBlocks[fi];
    b.y0 = Math.min(b.y0, y);
    b.y1 = Math.max(b.y1, y + laneH);
    y += laneH;
    prevFam = fi;
    inFam++;
  }

  return {
    w, h, portrait, desktop, top, row1, row2, axisH, lanesTop,
    // 竖屏可用宽度小，压缩带占比加大，才放得下关键年
    stripRatio: portrait ? 0.28 : 0.18,
    nameCol, spineW, famColW, laneX, fs, lanes,
    famBlocks: famBlocks.filter((b) => b.y0 < Infinity),
  };
}
