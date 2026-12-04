import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, displayName, sectionsOf, type BookFile } from './course-files.ts';

const file = (filename: string, id = filename): BookFile => ({
  id,
  filename,
  chunks: 1,
  uploaded_at: '2026-01-01T00:00:00Z',
});

test('displayName reads like a title', () => {
  assert.equal(
    displayName('Marketing (A) SP2026/Apple+vs+Samsung+The+%242+Billion+Case.pdf'),
    'Apple vs Samsung The $2 Billion Case',
  );
});

test('displayName survives a stray percent sign', () => {
  assert.equal(displayName('A/100%+Done.pdf'), '100% Done');
});

test('classify finds the syllabus', () => {
  assert.equal(classify('A/B6601+Marketing+Syllabus+Lane_SP2026.pdf'), 'syllabus');
});

test('classify treats a pptx, or a name with slides in it, as slides', () => {
  assert.equal(classify('A/Week3.pptx'), 'slides');
  assert.equal(classify('A/Session+4+Slides.pdf'), 'slides');
  assert.equal(classify('A/Lecture+2+Pricing.pdf'), 'slides');
});

test('classify treats Session N and Review N files as session material', () => {
  assert.equal(classify('A/Session+1_Intro+%26+CLV.pdf'), 'slides');
  assert.equal(classify('A/Review+2_Conjoint+Analysis.pdf'), 'slides');
});

test('classify finds assignments', () => {
  assert.equal(classify('A/Problem+Set+3.pdf'), 'assignments');
  assert.equal(classify('A/CLV+%2B+STP+Practice+Questions.pdf'), 'assignments');
});

test('classify leaves cases and articles as readings', () => {
  assert.equal(classify('A/Chase+Sapphire+Creating+a+Millennial+Cult+Brand.pdf'), 'readings');
});

test('classify sets seating charts aside', () => {
  assert.equal(classify('A/Cluster+W_SeatingChart_Marketing.pdf'), 'other');
});

test('classify recognises the saved review', () => {
  assert.equal(classify('Marketing (A) SP2026/Quick Review.md'), 'review');
});

test('sectionsOf sorts each section in natural order and keeps the review apart', () => {
  const sections = sectionsOf([
    file('A/Session+10+Slides.pdf'),
    file('A/Session+2+Slides.pdf'),
    file('A/Quick Review.md'),
    file('A/Some+Article.pdf'),
  ]);
  assert.deepEqual(
    sections.slides.map((f) => displayName(f.filename)),
    ['Session 2 Slides', 'Session 10 Slides'],
  );
  assert.equal(sections.review?.filename, 'A/Quick Review.md');
  assert.equal(sections.readings.length, 1);
});

test('sectionsOf puts Review handouts after the numbered sessions', () => {
  const sections = sectionsOf([
    file('A/Review+1_CLV.pdf'),
    file('A/Session+2_STP.pdf'),
    file('A/Session+1_Intro.pdf'),
  ]);
  assert.deepEqual(
    sections.slides.map((f) => displayName(f.filename)),
    ['Session 1_Intro', 'Session 2_STP', 'Review 1_CLV'],
  );
});
