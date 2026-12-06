import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCourses } from './courses.ts';
import { addRecent, ago, findByName, parseRecent } from './library-search.ts';

const docs = [
  { id: 'a', filename: 'Marketing (Kristen Lane) SP2026/Session 3 - Pricing.pptx' },
  { id: 'b', filename: 'Marketing (Kristen Lane) SP2026/Syllabus.pdf' },
  { id: 'c', filename: 'Corporate Finance (Daniel Wolfenzon) SP2026/Capital structure.pdf' },
];
const courses = buildCourses(docs);

test('recent classes: newest first, no repeats, capped, bad data ignored', () => {
  let list = addRecent([], 'A', 1);
  list = addRecent(list, 'B', 2);
  list = addRecent(list, 'A', 3);
  assert.deepEqual(
    list.map((r) => r.folder),
    ['A', 'B'],
  );
  assert.equal(addRecent(Array.from({ length: 9 }, (_, i) => ({ folder: `c${i}`, at: i })), 'z', 99).length, 6);
  assert.deepEqual(parseRecent('not json'), []);
  assert.deepEqual(parseRecent('[{"folder":1}]'), []);
  assert.equal(parseRecent(JSON.stringify(list)).length, 2);
});

test('time since opening reads in plain words', () => {
  const now = 10_000_000_000;
  assert.equal(ago(now - 30_000, now), 'Just now');
  assert.equal(ago(now - 5 * 60_000, now), '5 minutes ago');
  assert.equal(ago(now - 3 * 3_600_000, now), '3 hours ago');
  assert.equal(ago(now - 25 * 3_600_000, now), 'Yesterday');
  assert.equal(ago(now - 4 * 86_400_000, now), '4 days ago');
});

test('search finds classes and files by name, every word required', () => {
  const byClass = findByName('market', courses, docs);
  assert.equal(byClass.classes.length, 1);
  const byFile = findByName('pricing session', courses, docs);
  assert.deepEqual(
    byFile.files.map((f) => f.id),
    ['a'],
  );
  assert.equal(byFile.files[0].course, 'Marketing');
  assert.deepEqual(findByName('   ', courses, docs), { classes: [], files: [] });
  assert.equal(findByName('zzz', courses, docs).files.length, 0);
});
