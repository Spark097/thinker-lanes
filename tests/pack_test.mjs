import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { assignRows } from '../web/engine/people.js';
import { prepare } from '../web/engine/ideas.js';

const root = new URL('..', import.meta.url).pathname;
const packsDir = join(root, 'web/packs');
const packs = readdirSync(packsDir).map((id) => JSON.parse(readFileSync(join(packsDir, id, 'pack.json'), 'utf8')));
const packIds = new Set(packs.map((p) => p.id));

for (const pack of packs) {
  test(`${pack.id}: 数据互相对得上`, () => {
    for (const k of ['next', 'prev']) if (pack[k]) assert.ok(packIds.has(pack[k].id), `${k} 指向的包不存在`);
    for (const p of pack.persons || []) if (p.died == null) p.died = pack.range[1]; // 在世
    const ids = new Set();
    const uniq = (id) => {
      assert.ok(!ids.has(id), `id 重复: ${id}`);
      ids.add(id);
    };
    const fam = new Set(pack.families.map((f) => (uniq(f.id), f.id)));
    const sch = new Set(pack.schools.map((s) => (uniq(s.id), assert.ok(fam.has(s.family), s.id), s.id)));
    for (const s of pack.schools) for (const line of s.short.split('|')) assert.ok([...line].length <= 4, `短名每行不超过 4 字: ${s.short}`);
    const per = new Map();
    for (const p of pack.persons || []) {
      uniq(p.id);
      assert.ok(sch.has(p.school), `${p.id} 泳道不存在`);
      assert.ok(p.born < p.died, `${p.id} 生卒年`);
      if (p.origin) assert.ok(p.died < pack.range[0], `${p.id} 标了源头却活进了范围`);
      else assert.ok(p.died >= pack.range[0] && p.born <= pack.range[1], `${p.id} 不在范围内`);
      for (const w of p.works || []) assert.ok(w.year >= p.born + 10 && w.year <= p.died + 2, `${p.id} 著作年份 ${w.title}`);
      per.set(p.id, p);
    }
    for (const e of pack.events || []) {
      uniq(e.id);
      assert.ok(!e.near || fam.has(e.near), `${e.id} near`);
      assert.ok(e.year >= pack.range[0] && e.year <= pack.range[1], `${e.id} 年份`);
    }
    const sets = new Set((pack.problemSets || []).map((s) => s.id));
    const probs = new Set();
    for (const q of pack.problems || []) {
      uniq(q.id);
      probs.add(q.id);
      if (sets.size) assert.ok(sets.has(q.set), `${q.id} set`);
    }
    const evs = new Set((pack.events || []).map((e) => e.id));
    const ideas = new Map();
    for (const i of pack.ideas || []) {
      uniq(i.id);
      ideas.set(i.id, i);
      const p = per.get(i.person);
      assert.ok(p, `${i.id} 人物不存在`);
      assert.ok(i.year >= p.born + 15 && i.year <= p.died + 2, `${i.id} 年份不在生卒年内`);
      assert.ok([...i.text].length <= 12, `观点一句话不超过 12 字: ${i.text}`);
      for (const q of i.problems || []) assert.ok(probs.has(q), `${i.id} 问题 ${q}`);
      assert.ok(!i.event || evs.has(i.event), `${i.id} 事件 ${i.event}`);
    }
    for (const i of pack.ideas || []) {
      for (const r of i.replies || []) {
        const t = ideas.get(r.idea);
        assert.ok(t, `${i.id} 回应的 ${r.idea} 不存在`);
        assert.ok(['inherit', 'oppose', 'affinity'].includes(r.kind), `${i.id} 关系类型`);
        assert.ok(t.year <= i.year, `${i.id} 回应了更晚的 ${r.idea}`);
      }
    }
    for (const p of pack.persons || []) assert.ok((pack.ideas || []).some((i) => i.person === p.id), `${p.id} 没有观点`);
    prepare(pack);
    for (const q of pack.problems || []) assert.ok(q.members.length >= 3, `${q.id} 成员太少`);
    if (pack.defaultProblem) assert.ok(pack.problems.some((q) => q.id === pack.defaultProblem), `默认问题线 ${pack.defaultProblem} 不存在`);
  });

  test(`${pack.id}: 同一行的人生命条不重叠`, () => {
    const { row } = assignRows(pack.persons || []);
    const byRow = new Map();
    for (const p of pack.persons || []) {
      const k = `${p.school}#${row.get(p.id)}`;
      for (const q of byRow.get(k) || []) assert.ok(p.died < q.born || q.died < p.born, `${p.id} 与 ${q.id} 重叠`);
      byRow.set(k, [...(byRow.get(k) || []), p]);
    }
  });
}
