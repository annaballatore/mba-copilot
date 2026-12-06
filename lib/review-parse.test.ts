import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuiz, sourceIdOf, splitBlocks, splitSections, stripEchoes } from './review-parse.ts';

test('a pipe table becomes a real table, with short rows filled in', () => {
  const blocks = splitBlocks('Before\n\n| Stage | Goal |\n| --- | --- |\n| Plan | Aim |\n| Build |\n\nAfter');
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ['md', 'table', 'md'],
  );
  const table = blocks[1];
  assert.ok(table.kind === 'table');
  assert.deepEqual(table.header, ['Stage', 'Goal']);
  assert.deepEqual(table.rows, [
    ['Plan', 'Aim'],
    ['Build', ''],
  ]);
});

test('a table inside a code fence is left as it is', () => {
  const blocks = splitBlocks('```\n| a | b |\n| - | - |\n```');
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ['md'],
  );
});

test('diagram JSON that lost its fence is drawn, or dropped when invalid', () => {
  const good = '{"type":"flow","title":"T","steps":[{"label":"a"},{"label":"b"}]}';
  assert.equal(splitBlocks(good)[0].kind, 'visual');
  assert.deepEqual(splitBlocks('{"type": "flow", "broken'), []);
});

test('instructions the AI echoed are removed', () => {
  assert.equal(stripEchoes('Key terms (use exactly this heading, then 12 terms)'), 'Key terms');
  assert.equal(stripEchoes('Plain heading'), 'Plain heading');
});

test('a review splits at its headings, ignoring # inside code', () => {
  const { lead, sections } = splitSections('Intro\n\n## One\nA\n\n```\n## not a heading\n```\n\n## Two\nB');
  assert.equal(lead, 'Intro');
  assert.deepEqual(
    sections.map((s) => s.title),
    ['One', 'Two'],
  );
  assert.ok(sections[0].body.includes('## not a heading'));
});

test('quiz questions and answers are kept apart', () => {
  const quiz = parseQuiz(
    '1. What is CLV?\nAnswer: Value of a customer over time.\n\n**2. Why segment?**\n**Answer:** To target.\n3. No answer here',
  );
  assert.equal(quiz.length, 3);
  assert.equal(quiz[0].question, 'What is CLV?');
  assert.equal(quiz[0].answer, 'Value of a customer over time.');
  assert.equal(quiz[1].question, 'Why segment?');
  assert.equal(quiz[1].answer, 'To target.');
  assert.equal(quiz[2].answer, '');
});

test('only source links give a document id', () => {
  assert.equal(sourceIdOf('source:abc-123'), 'abc-123');
  assert.equal(sourceIdOf('https://example.com'), null);
  assert.equal(sourceIdOf('source:a b'), null);
  assert.equal(sourceIdOf(undefined), null);
});
