// 观点：数据包里的 ideas 是最小单位；问题线的成员由观点上的 problems 标签推出来。纯函数。

/** 给数据包补上派生字段：每人的观点列表、每个问题的成员。返回同一个对象。 */
export function prepare(pack) {
  // 在世的人 died 写 null：画到范围末尾，年份只写生年加“–”
  for (const p of pack.persons || []) {
    if (p.died == null) {
      p.alive = true;
      p.died = pack.range[1];
    }
  }
  const ideas = pack.ideas || [];
  const byPerson = new Map();
  const byId = new Map();
  for (const i of ideas) {
    byId.set(i.id, i);
    if (!byPerson.has(i.person)) byPerson.set(i.person, []);
    byPerson.get(i.person).push(i); // 第一条是代表观点
  }
  for (const q of pack.problems || []) {
    const seen = new Set();
    q.members = ideas
      .filter((i) => (i.problems || []).includes(q.id))
      .filter((i) => !seen.has(i.person) && seen.add(i.person))
      .map((i) => ({ person: i.person, year: i.year, idea: i.id }))
      .sort((a, b) => a.year - b.year);
  }
  pack._ideas = { byPerson, byId };
  return pack;
}

/** 当前要给这个人显示哪条观点：选了问题就显示该问题下的那条，否则显示代表观点 */
export function shownIdea(pack, personId, problem) {
  const list = pack._ideas?.byPerson.get(personId) || [];
  if (problem) {
    const m = problem.members.find((x) => x.person === personId);
    if (m) return pack._ideas.byId.get(m.idea);
  }
  return list[0] || null;
}
