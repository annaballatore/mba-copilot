import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCanvasPush } from './canvas-env-lib.mjs';

test('the address is cut down to the site, whatever page was pasted', () => {
  const { values, problems } = planCanvasPush(
    'CANVAS_URL=https://canvas.example.edu/users/1/external_tools/2\nCANVAS_TOKEN=abc\n',
    '',
  );
  assert.equal(values.CANVAS_URL, 'https://canvas.example.edu');
  assert.deepEqual(problems, []);
});

test('empty values are reported by name, without showing them', () => {
  const { values, problems } = planCanvasPush('CANVAS_URL=\nCANVAS_TOKEN=\n', '');
  assert.deepEqual(values, {});
  assert.deepEqual(problems, ['CANVAS_URL is empty', 'CANVAS_TOKEN is empty']);
});

test('an address that is not https is refused', () => {
  const { problems } = planCanvasPush('CANVAS_URL=http://canvas.example.edu\nCANVAS_TOKEN=abc', '');
  assert.deepEqual(problems, ['CANVAS_URL must start with https://']);
});

test('excluded course words are trimmed and joined', () => {
  const { values } = planCanvasPush(
    'CANVAS_URL=https://c.example.edu\nCANVAS_TOKEN=abc',
    ' Python, Pre-MBA ,,Career Management',
  );
  assert.equal(values.CANVAS_EXCLUDE_COURSES, 'Python,Pre-MBA,Career Management');
});
