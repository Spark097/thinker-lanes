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
    const hasOrigin = []; // 源头徽章都画在同一栏，同一行只能有一个源头
    for (const p of [...list].sort((a, b) => a.born - b.born || a.died - b.died)) {
      let r = ends.findIndex((e, i) => e + gapYears <= p.born && !(p.origin && hasOrigin[i]));
      if (r < 0) {
        r = ends.length;
        ends.push(p.died);
      } else ends[r] = p.died;
      if (p.origin) hasOrigin[r] = true;
      row.set(p.id, r);
    }
    rows.set(school, ends.length);
  }
  return { row, rows };
}

