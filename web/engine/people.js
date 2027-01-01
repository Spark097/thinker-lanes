// 人物：在泳道里分行（纯函数）。
// 按出生年排序，放进第一个“上一个人去世后留够空隙”的行。

export function assignRows(persons, { gapYears = 2 } = {}) {
  const bySchool = new Map();
  for (const p of persons) {
    if (!bySchool.has(p.school)) bySchool.set(p.school, []);
    bySchool.get(p.school).push(p);
  }
  const row = new Map();
  const rows = new Map();
  for (const [school, list] of bySchool) {
    const ends = [];
    for (const p of [...list].sort((a, b) => a.born - b.born || a.died - b.died)) {
      let r = ends.findIndex((e) => e + gapYears <= p.born);
      if (r < 0) {
        r = ends.length;
        ends.push(p.died);
      } else ends[r] = p.died;
      row.set(p.id, r);
    }
    rows.set(school, ends.length);
  }
  return { row, rows };
}

/** 影响线两端取哪一年：被影响者成年后（出生 + 25），影响者那头不晚于其去世 */
export function influenceYears(from, to) {
  const yb = Math.min(to.died, Math.max(to.born, to.born + 25));
  const ya = Math.max(from.born, Math.min(yb, from.died));
  return [ya, yb];
}
