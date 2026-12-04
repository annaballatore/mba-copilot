import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accentFor, darken } from './colors.ts';

test('darken moves toward black', () => {
  assert.equal(darken('#ffffff', 0), '#ffffff');
  assert.equal(darken('#ffffff', 1), '#000000');
  assert.equal(darken('#2563eb', 0.5), '#133276');
});

test('accentFor gives valid, different colours for neighbouring items', () => {
  const colors = [0, 1, 2, 3].map((i) => accentFor('#2563eb', i));
  for (const color of colors) assert.match(color, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(colors).size, 4);
});

test('accentFor is steady for the same item and wraps after eight', () => {
  assert.equal(accentFor('#dc2626', 2), accentFor('#dc2626', 2));
  assert.equal(accentFor('#dc2626', 1), accentFor('#dc2626', 9));
});

test('accentFor copes with grey and short hex', () => {
  assert.match(accentFor('#888888', 3), /^#[0-9a-f]{6}$/);
  assert.match(accentFor('#f00', 0), /^#[0-9a-f]{6}$/);
});
