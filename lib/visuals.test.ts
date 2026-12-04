import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseVisual } from './visuals.ts';

test('reads a flow', () => {
  const visual = parseVisual(
    JSON.stringify({ type: 'flow', title: 'STP', steps: [{ label: 'Segment', detail: 'Split the market' }, { label: 'Target' }] }),
  );
  assert.equal(visual?.type, 'flow');
  assert.equal(visual?.type === 'flow' && visual.steps.length, 2);
});

test('reads a timeline and a matrix', () => {
  const timeline = parseVisual(
    JSON.stringify({ type: 'timeline', items: [{ label: 'Session 1' }, { label: 'Session 2' }] }),
  );
  assert.equal(timeline?.type, 'timeline');
  const matrix = parseVisual(
    JSON.stringify({
      type: 'matrix',
      title: 'Growth share',
      x_axis: 'Market share',
      y_axis: 'Growth',
      quadrants: [{ name: 'Question marks' }, { name: 'Stars' }, { name: 'Dogs' }, { name: 'Cash cows' }],
    }),
  );
  assert.equal(matrix?.type === 'matrix' && matrix.xAxis, 'Market share');
});

test('a table is padded and trimmed to its columns', () => {
  const visual = parseVisual(
    JSON.stringify({ type: 'table', columns: ['A', 'B'], rows: [['1'], ['1', '2', '3']] }),
  );
  assert.deepEqual(visual?.type === 'table' && visual.rows, [
    ['1', ''],
    ['1', '2'],
  ]);
});

test('refuses what is not a diagram', () => {
  assert.equal(parseVisual('not json'), null);
  assert.equal(parseVisual('{"type":"script"}'), null);
  assert.equal(parseVisual('{"type":"flow","steps":[{"label":"only one"}]}'), null);
  assert.equal(parseVisual('{"type":"matrix","quadrants":[{"name":"a"}]}'), null);
  assert.equal(parseVisual('{"type":"table","columns":["A"],"rows":[["1"]]}'), null);
  assert.equal(parseVisual('[]'), null);
});

test('long text is cut to a safe length', () => {
  const visual = parseVisual(
    JSON.stringify({ type: 'flow', steps: [{ label: 'x'.repeat(500) }, { label: 'y' }] }),
  );
  assert.equal(visual?.type === 'flow' && visual.steps[0].label.length, 80);
});

test('reads a cycle, funnel and venn', () => {
  const four = [{ label: 'a' }, { label: 'b' }, { label: 'c' }];
  assert.equal(parseVisual(JSON.stringify({ type: 'cycle', steps: four }))?.type, 'cycle');
  assert.equal(parseVisual(JSON.stringify({ type: 'funnel', layers: four }))?.type, 'funnel');
  const venn = parseVisual(JSON.stringify({ type: 'venn', sets: [{ label: 'A' }, { label: 'B' }], overlap: 'both' }));
  assert.equal(venn?.type === 'venn' && venn.overlap, 'both');
});

test('reads a comparison, a formula and stats', () => {
  const compare = parseVisual(
    JSON.stringify({ type: 'compare', left: { title: 'Pros', points: ['x'] }, right: { title: 'Cons', points: ['y', 'z'] } }),
  );
  assert.equal(compare?.type === 'compare' && compare.right.points.length, 2);
  const formula = parseVisual(
    JSON.stringify({ type: 'formula', equation: 'CLV = m x r', variables: [{ label: 'm', detail: 'margin' }] }),
  );
  assert.equal(formula?.type === 'formula' && formula.equation, 'CLV = m x r');
  const stats = parseVisual(JSON.stringify({ type: 'stats', items: [{ label: '90%', detail: 'renewal' }, { label: '$39k' }] }));
  assert.equal(stats?.type, 'stats');
});

test('the new types refuse bad shapes', () => {
  assert.equal(parseVisual('{"type":"cycle","steps":[{"label":"a"},{"label":"b"}]}'), null);
  assert.equal(parseVisual('{"type":"venn","sets":[{"label":"A"}]}'), null);
  assert.equal(parseVisual('{"type":"compare","left":{"title":"A","points":[]},"right":{"title":"B","points":["x"]}}'), null);
  assert.equal(parseVisual('{"type":"formula","equation":"","variables":[{"label":"m"}]}'), null);
  assert.equal(parseVisual('{"type":"stats","items":[{"label":"1"}]}'), null);
});
