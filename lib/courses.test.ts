import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BOOK_COLORS,
  buildCourses,
  buildShelves,
  colorFor,
  courseFolderOf,
  parseCourseFolder,
  termLabel,
} from './courses.ts';

test('reads title, instructor and term from a course folder', () => {
  assert.deepEqual(parseCourseFolder('Marketing (Kristen Lane) SP2026'), {
    title: 'Marketing',
    instructor: 'Kristen Lane',
    term: 'SP2026',
  });
});

test('keeps a parenthesis that belongs to the title', () => {
  const parsed = parseCourseFolder('Corporate Finance (Half-Term) (Daniel Wolfenzon) SP2026');
  assert.equal(parsed.title, 'Corporate Finance (Half-Term)');
  assert.equal(parsed.instructor, 'Daniel Wolfenzon');
});

test('tidies an underscore left by a Canvas name', () => {
  assert.equal(
    parseCourseFolder('Lead_ People, Teams, Organizations (Rebecca Ponce de Leon) SP2026').title,
    'Lead: People, Teams, Organizations',
  );
});

test('a folder with no term or instructor keeps its name', () => {
  assert.deepEqual(parseCourseFolder('DROMB8162_001_2026_3 - AI Deployment_ From Feasibility to ROI'), {
    title: 'DROMB8162_001_2026_3 - AI Deployment: From Feasibility to ROI',
    instructor: null,
    term: null,
  });
});

test('a term with no instructor still reads', () => {
  const parsed = parseCourseFolder('Statistics FA2025');
  assert.equal(parsed.title, 'Statistics');
  assert.equal(parsed.term, 'FA2025');
});

test('termLabel spells the season out', () => {
  assert.equal(termLabel('SP2026'), 'Spring 2026');
  assert.equal(termLabel('FA2026'), 'Fall 2026');
});

test('courseFolderOf is the first part of the path', () => {
  assert.equal(courseFolderOf('Marketing (A) SP2026/Week 1/slides.pdf'), 'Marketing (A) SP2026');
  assert.equal(courseFolderOf('loose.pdf'), 'Other documents');
});

test('colorFor is stable and from the palette', () => {
  assert.deepEqual(colorFor('Marketing (A) SP2026'), colorFor('Marketing (A) SP2026'));
  assert.ok(BOOK_COLORS.includes(colorFor('anything')));
});

test('buildCourses groups documents by course and orders newest first', () => {
  const courses = buildCourses([
    { id: '1', filename: 'Marketing (A) SP2026/Week 1/a.pdf' },
    { id: '2', filename: 'Marketing (A) SP2026/b.pdf' },
    { id: '3', filename: 'Digital Wars (B) FA2026/c.pdf' },
    { id: '4', filename: 'Operations (C) SU2026/d.pdf' },
    { id: '5', filename: 'loose.pdf' },
  ]);
  assert.deepEqual(
    courses.map((c) => c.title),
    ['Digital Wars', 'Operations', 'Marketing', 'Other documents'],
  );
  assert.deepEqual(courses[2].documentIds, ['1', '2']);
});

test('buildShelves makes one shelf per term, with no-term courses last', () => {
  const shelves = buildShelves(
    buildCourses([
      { id: '1', filename: 'Marketing (A) SP2026/a.pdf' },
      { id: '2', filename: 'Finance (B) SP2026/b.pdf' },
      { id: '3', filename: 'Digital Wars (C) FA2026/c.pdf' },
      { id: '4', filename: 'loose.pdf' },
    ]),
  );
  assert.deepEqual(
    shelves.map((s) => [s.label, s.courses.length]),
    [
      ['Fall 2026', 1],
      ['Spring 2026', 2],
      ['Other', 1],
    ],
  );
});
