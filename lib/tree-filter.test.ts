import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterTree, nameMatches, type FilterableNode } from './tree-filter.ts';

type Node = FilterableNode & { path: string; children: Node[] };

const file = (path: string, id: string): Node => ({
  name: path.split('/').pop() ?? path,
  path,
  type: 'file',
  children: [],
  documentIds: [id],
});
const folder = (path: string, children: Node[]): Node => ({
  name: path.split('/').pop() ?? path,
  path,
  type: 'folder',
  children,
  documentIds: children.flatMap((c) => c.documentIds),
});

const root = folder('', [
  folder('Marketing', [file('Marketing/Pricing.pdf', 'p'), file('Marketing/Brands.pdf', 'b')]),
  folder('Finance', [file('Finance/Pricing notes.docx', 'n'), file('Finance/Bonds.pdf', 'o')]),
]);

test('names match whatever the case', () => {
  assert.equal(nameMatches('Pricing.PDF', 'pricing'), true);
  assert.equal(nameMatches('Bonds.pdf', 'pricing'), false);
});

test('an empty search returns the tree unchanged', () => {
  assert.equal(filterTree(root, ''), root);
});

test('a folder keeps only its matching files, and its ids shrink to match', () => {
  const found = filterTree(root, 'pricing');
  assert.deepEqual(
    found?.children.map((c) => [c.name, c.documentIds]),
    [
      ['Marketing', ['p']],
      ['Finance', ['n']],
    ],
  );
});

test('a folder whose own name matches stays whole', () => {
  const found = filterTree(root, 'finance');
  assert.deepEqual(found?.children.map((c) => c.name), ['Finance']);
  assert.deepEqual(found?.children[0].documentIds, ['n', 'o']);
});

test('nothing matching gives null', () => {
  assert.equal(filterTree(root, 'zzz'), null);
});
