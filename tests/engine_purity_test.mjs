import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const engineDir = join(root, 'web/engine');
const files = readdirSync(engineDir).filter((f) => f.endsWith('.js'));

// 黑名单从所有数据包里读，不在测试里手写
const packsDir = join(root, 'web/packs');
const names = new Set();
for (const id of readdirSync(packsDir)) {
  const pack = JSON.parse(readFileSync(join(packsDir, id, 'pack.json'), 'utf8'));
  for (const list of [pack.schools, pack.families, pack.periods, pack.persons, pack.events, pack.problems, pack.problemSets, pack.ideas]) {
    for (const it of list || []) {
      for (const s of [it.name, it.short, it.full, it.text]) if (s) for (const part of String(s).split('|')) names.add(part);
      for (const wk of it.works || []) names.add(wk.title);
    }
  }
  names.add(pack.name);
}

test('engine 里没有 4 位年份常量（1500–2099）', () => {
  for (const f of files) {
    const src = readFileSync(join(engineDir, f), 'utf8');
    const m = src.match(/(?<![\d.#])(1[5-9]\d\d|20\d\d)(?![\d%])/g);
    assert.equal(m, null, `${f} 含年份常量: ${m}`);
  }
});

test('engine 里没有流派、大类、时期名', () => {
  for (const f of files) {
    const src = readFileSync(join(engineDir, f), 'utf8');
    for (const n of names) assert.ok(!src.includes(n), `${f} 含名字: ${n}`);
  }
});
