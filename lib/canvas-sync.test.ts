import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  afterRun,
  EMPTY_STORED_SYNC,
  parseStoredSync,
  retryFailed,
  runSync,
  summaryLine,
  type CanvasApi,
  type CoursePlan,
  type PlanItem,
} from './canvas-sync.ts';

const item = (id: number, kind: 'new' | 'updated' = 'new'): PlanItem => ({
  file_id: id,
  path: `Marketing/file${id}.pdf`,
  kind,
  modified_at: '2026-01-01T00:00:00Z',
  replace_ids: [],
});

function fakeApi(
  plans: Record<number, CoursePlan | Error>,
  outcome: (item: PlanItem) => 'done' | 'no_text' | Error = () => 'done',
): CanvasApi & { synced: number[] } {
  const synced: number[] = [];
  return {
    synced,
    courses: async () => Object.keys(plans).map((id) => ({ id: Number(id), name: `Course ${id}` })),
    plan: async (id) => {
      const plan = plans[id];
      if (plan instanceof Error) throw plan;
      return plan;
    },
    syncFile: async (it) => {
      synced.push(it.file_id);
      const result = outcome(it);
      if (result instanceof Error) throw result;
      return result;
    },
  };
}

const NOW = () => '2026-12-02T20:00:00.000Z';

test('new and updated files are added and counted apart; unchanged ones are only counted', async () => {
  const api = fakeApi({
    1: { course: 'Marketing', items: [item(1), item(2, 'updated')], unchanged: 5 },
  });
  const { summary } = await runSync(api, EMPTY_STORED_SYNC, () => {}, NOW);
  assert.deepEqual(summary.added, ['Marketing/file1.pdf']);
  assert.deepEqual(summary.updated, ['Marketing/file2.pdf']);
  assert.equal(summary.unchanged, 5);
  assert.equal(summary.failed.length, 0);
});

test('one file failing does not stop the others', async () => {
  const api = fakeApi({ 1: { course: 'Marketing', items: [item(1), item(2), item(3)] } }, (it) =>
    it.file_id === 2 ? new Error('Canvas could not be reached.') : 'done',
  );
  const { summary } = await runSync(api, EMPTY_STORED_SYNC, () => {}, NOW);
  assert.deepEqual(api.synced, [1, 2, 3]);
  assert.equal(summary.added.length, 2);
  assert.equal(summary.failed[0].message, 'Canvas could not be reached.');
  assert.equal(summary.failed[0].item.file_id, 2);
});

test('a course that cannot be checked is a failure, and the next course still runs', async () => {
  const api = fakeApi({
    1: new Error('Canvas could not be reached.'),
    2: { course: 'Finance', items: [item(9)] },
  });
  const { summary } = await runSync(api, EMPTY_STORED_SYNC, () => {}, NOW);
  assert.equal(summary.failed.length, 1);
  assert.equal(summary.failed[0].course, 'Course 1');
  assert.deepEqual(api.synced, [9]);
});

test('a file with no text is remembered and not read again until it changes', async () => {
  const api = fakeApi({ 1: { course: 'Marketing', items: [item(1)] } }, () => 'no_text');
  const first = await runSync(api, EMPTY_STORED_SYNC, () => {}, NOW);
  assert.deepEqual(first.summary.noText, ['Marketing/file1.pdf']);
  const stored = afterRun(EMPTY_STORED_SYNC, first);

  const again = fakeApi({ 1: { course: 'Marketing', items: [item(1)] } });
  await runSync(again, stored, () => {}, NOW);
  assert.deepEqual(again.synced, []);

  const changed = { ...item(1), modified_at: '2026-06-01T00:00:00Z' };
  const edited = fakeApi({ 1: { course: 'Marketing', items: [changed] } });
  await runSync(edited, stored, () => {}, NOW);
  assert.deepEqual(edited.synced, [1]);
});

test('locked files and courses Canvas will not list are reported', async () => {
  const api = fakeApi({
    1: { course: 'Marketing', items: [], locked: ['week3.pdf'] },
    2: { course: 'Python', items: [], unavailable: true },
  });
  const { summary } = await runSync(api, EMPTY_STORED_SYNC, () => {}, NOW);
  assert.deepEqual(summary.locked, ['Marketing/week3.pdf']);
  assert.deepEqual(summary.unavailableCourses, ['Course 2']);
});

test('retrying moves files that now work out of failed, and keeps the rest', async () => {
  const failing = fakeApi({ 1: { course: 'Marketing', items: [item(1), item(2)] } }, () =>
    new Error('nope'),
  );
  const first = await runSync(failing, EMPTY_STORED_SYNC, () => {}, NOW);
  assert.equal(first.summary.failed.length, 2);

  const api = fakeApi({}, (it) => (it.file_id === 1 ? 'done' : new Error('still no')));
  const retried = await retryFailed(api, first.summary, null, () => {}, NOW);
  assert.deepEqual(retried.summary.added, ['Marketing/file1.pdf']);
  assert.deepEqual(retried.summary.failed.map((f) => [f.item.file_id, f.message]), [[2, 'still no']]);
});

test('retrying one file leaves the other failures alone', async () => {
  const failing = fakeApi({ 1: { course: 'Marketing', items: [item(1), item(2)] } }, () =>
    new Error('nope'),
  );
  const first = await runSync(failing, EMPTY_STORED_SYNC, () => {}, NOW);
  const api = fakeApi({});
  const retried = await retryFailed(api, first.summary, first.summary.failed[1], () => {}, NOW);
  assert.deepEqual(api.synced, [2]);
  assert.deepEqual(retried.summary.failed.map((f) => f.item.file_id), [1]);
});

test('the success time moves only when nothing failed', async () => {
  const bad = await runSync(
    fakeApi({ 1: { course: 'M', items: [item(1)] } }, () => new Error('x')),
    EMPTY_STORED_SYNC,
    () => {},
    NOW,
  );
  const afterBad = afterRun(EMPTY_STORED_SYNC, bad);
  assert.equal(afterBad.lastSuccessAt, null);

  const good = await runSync(fakeApi({ 1: { course: 'M', items: [] } }), afterBad, () => {}, NOW);
  assert.equal(afterRun(afterBad, good).lastSuccessAt, '2026-12-02T20:00:00.000Z');
});

test('stored state that is missing or damaged reads as empty', () => {
  assert.deepEqual(parseStoredSync(null), EMPTY_STORED_SYNC);
  assert.deepEqual(parseStoredSync('{not json'), EMPTY_STORED_SYNC);
  assert.deepEqual(parseStoredSync('{"last":{"added":5}}').last, null);
});

test('the summary line counts added, updated and failed', () => {
  const summary = {
    finishedAt: '',
    added: ['a', 'b'],
    updated: ['c'],
    failed: [],
    unchanged: 0,
    noText: [],
    locked: [],
    unavailableCourses: [],
  };
  assert.equal(summaryLine(summary), '2 added · 1 updated · 0 failed');
});
