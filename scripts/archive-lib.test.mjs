import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  linkTo,
  markdownToHtml,
  visualToHtml,
  planClass,
  renderClassPage,
  renderLibraryPage,
  safeName,
  uniqueName,
} from './archive-lib.mjs';

test('safeName removes characters a file system or Drive rejects', () => {
  assert.equal(safeName('What: is "this"? a/b'), 'What is this a b');
  assert.equal(safeName('...hidden. '), 'hidden');
  assert.equal(safeName(''), 'file');
});

test('uniqueName numbers a repeat, ignoring case', () => {
  const taken = new Set();
  assert.equal(uniqueName('Case.pdf', taken), 'Case.pdf');
  assert.equal(uniqueName('case.pdf', taken), 'case (2).pdf');
  assert.equal(uniqueName('Case.pdf', taken), 'Case (3).pdf');
});

test('planClass sorts files into sections with readable names', () => {
  const plan = planClass('Marketing (A) SP2026', [
    'Session+10_Pricing.pdf',
    'Session+2_STP.pdf',
    'Apple+vs+Samsung+The+%242+Billion+Case.pdf',
    'B6601+Marketing+Syllabus+Lane_SP2026.pdf',
    'Quick Review.md',
  ]);
  assert.deepEqual(
    plan.map((p) => p.dest),
    [
      'Readings/Apple vs Samsung The $2 Billion Case.pdf',
      'Syllabus/B6601 Marketing Syllabus Lane_SP2026.pdf',
      'Slides/Session 2_STP.pdf',
      'Slides/Session 10_Pricing.pdf',
      'Other/Quick Review.md',
    ].sort((a, b) => plan.findIndex((p) => p.dest === a) - plan.findIndex((p) => p.dest === b)),
  );
  assert.equal(plan.find((p) => p.source === 'Session+2_STP.pdf').section, 'slides');
});

test('planClass never gives two files the same destination', () => {
  const plan = planClass('A (B) SP2026', ['Same+Name.pdf', 'Same%20Name.pdf']);
  assert.equal(new Set(plan.map((p) => p.dest.toLowerCase())).size, 2);
});

test('linkTo encodes each part but keeps the slashes', () => {
  assert.equal(linkTo('Slides/Case #1 & more.pdf'), 'Slides/Case%20%231%20%26%20more.pdf');
});

test('markdownToHtml handles headings, lists, bold and escapes html', () => {
  const html = markdownToHtml('## Big ideas\n- **Pricing**: <b>x</b>\n- Segmentation\n\n1. Why?\n2. How?\nPlain.');
  assert.match(html, /<h3>Big ideas<\/h3>/);
  assert.match(html, /<ul>\n<li><strong>Pricing<\/strong>: &lt;b&gt;x&lt;\/b&gt;<\/li>/);
  assert.match(html, /<ol>\n<li>Why\?<\/li>\n<li>How\?<\/li>\n<\/ol>/);
  assert.match(html, /<p>Plain\.<\/p>/);
});

test('class page links its files and shows the review', () => {
  const entries = planClass('Marketing (Kristen Lane) SP2026', ['Session+1_Intro.pdf']);
  const html = renderClassPage('Marketing (Kristen Lane) SP2026', entries, '## What this class was about\nPricing.');
  assert.match(html, /href="Slides\/Session%201_Intro\.pdf"/);
  assert.match(html, /Kristen Lane/);
  assert.match(html, /What this class was about/);
  assert.match(html, /href="\.\.\/index\.html"/);
});

test('class page without a review has no review section', () => {
  const html = renderClassPage('Marketing (A) SP2026', [], null);
  assert.doesNotMatch(html, /Quick review/);
});

test('library page links each class book', () => {
  const html = renderLibraryPage(
    [
      {
        folder: 'Marketing (A) SP2026',
        title: 'Marketing',
        instructor: 'A',
        term: 'SP2026',
        documentIds: ['1', '2'],
        color: { cover: '#2563eb', spine: '#1e40af', tint: '#eff6ff' },
      },
    ],
    '2026-12-03',
  );
  assert.match(html, /href="Marketing%20\(A\)%20SP2026\/index\.html"/);
  assert.match(html, /Spring 2026/);
});

test('a visual block in a review becomes a diagram, and a broken one disappears', () => {
  const flow = '{"type":"flow","title":"STP","steps":[{"label":"Segment","detail":"Split"},{"label":"Target"}]}';
  const html = markdownToHtml(`Intro\n\n\`\`\`visual\n${flow}\n\`\`\`\n\nAfter`, '#2563eb', '#eff6ff');
  assert.match(html, /<figure/);
  assert.match(html, /Segment/);
  assert.match(html, /<p>After<\/p>/);
  assert.doesNotMatch(markdownToHtml('```visual\nnot json\n```', '#000', '#fff'), /figure|not json/);
});

test('other code blocks are kept, escaped', () => {
  assert.match(markdownToHtml('```\n<b>x</b>\n```'), /<pre>&lt;b&gt;x&lt;\/b&gt;<\/pre>/);
});

test('visuals draw tables and matrices too', () => {
  const table = visualToHtml({ type: 'table', title: 'T', columns: ['A', 'B'], rows: [['1', '<2>']] });
  assert.match(table, /<th[^>]*>A<\/th>/);
  assert.match(table, /&lt;2&gt;/);
  const matrix = visualToHtml({
    type: 'matrix',
    title: 'M',
    xAxis: 'X',
    yAxis: 'Y',
    quadrants: [1, 2, 3, 4].map((n) => ({ label: `q${n}`, detail: '' })),
  });
  assert.match(matrix, /q4/);
});

test('every new diagram type is drawn', () => {
  const three = [{ label: 'a', detail: 'x' }, { label: 'b', detail: 'y' }, { label: 'c', detail: 'z' }];
  const html = [
    { type: 'cycle', title: 'C', steps: three },
    { type: 'funnel', title: 'F', layers: three },
    { type: 'venn', title: 'V2', sets: three.slice(0, 2), overlap: 'shared' },
    { type: 'venn', title: 'V3', sets: three, overlap: '' },
    { type: 'compare', title: 'K', left: { title: 'L', points: ['p'] }, right: { title: 'R', points: ['q'] } },
    { type: 'formula', title: 'M', equation: 'A = B x C', variables: three },
    { type: 'stats', title: 'S', items: three },
  ].map((visual) => visualToHtml(visual));
  for (const part of html) assert.match(part, /<figure/);
  assert.match(html[2], /Where they overlap/);
  assert.match(html[5], /A = B x C/);
});
