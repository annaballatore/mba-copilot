import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classify,
  displayName,
  needsTopic,
  prettySources,
  sectionsOf,
  sessionKey,
  sessionsOf,
  uniqueSessions,
  type BookFile,
} from './course-files.ts';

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

test('classify knows other professors\' naming: om_session_N, Lec NN, NN-2026S', () => {
  assert.equal(classify('A/om_session_3_queuing.pdf'), 'slides');
  assert.equal(classify('A/Lec+03+RV+Multiples.pdf'), 'slides');
  assert.equal(classify('A/Lec10Buckeye_dw.pdf'), 'slides');
  assert.equal(classify('A/01-2026S_annotated.pdf'), 'slides');
  assert.equal(classify('A/Course_at_a_Glance.pdf'), 'syllabus');
  assert.equal(classify('A/assignment-1-questions.pdf'), 'assignments');
});

test('sessionKey ignores the copies of a session', () => {
  assert.equal(sessionKey('A/01-2026S_annotated.pdf'), sessionKey('A/01-2026S.pdf'));
  assert.equal(sessionKey('A/Lec+03+RV+Multiples_before_class.pdf'), sessionKey('A/Lec+03+RV+Multiples.pdf'));
  assert.equal(sessionKey('A/om_session_1_intro_afterclass.pdf'), sessionKey('A/om_session_1_intro.pdf'));
  assert.notEqual(sessionKey('A/Lec+03.pdf'), sessionKey('A/Lec+04.pdf'));
});

test('uniqueSessions keeps the original of each session, in order', () => {
  const names = ['01-2026S_annotated.pdf', '01-2026S.pdf', '02-2026S.pdf', '02-2026S_annotated.pdf'];
  const kept = uniqueSessions(names.map((n) => ({ filename: `A/${n}` })));
  assert.deepEqual(
    kept.map((f) => f.filename),
    ['A/01-2026S.pdf', 'A/02-2026S.pdf'],
  );
});

test('needsTopic is true only for names with no topic in them', () => {
  assert.equal(needsTopic('01-2026S'), true);
  assert.equal(needsTopic('Lec 12'), true);
  assert.equal(needsTopic('om session 3'), true);
  assert.equal(needsTopic('Session 1_Intro & CLV'), false);
  assert.equal(needsTopic('Lec 03 RV Multiples'), false);
});

test('classify knows S1 - Case, TLV3 Topic, Week Three and dated class files', () => {
  assert.equal(classify('A/S10+-+Disney+-+Forti+2026.pdf'), 'slides');
  assert.equal(classify('A/TLV3+Public+Speaking.pdf'), 'slides');
  assert.equal(classify('A/Week+Three++The+Needs+Assessment-3.pdf'), 'slides');
  assert.equal(classify('A/9%3A8+F26+8579+Conflict+Management+.pdf'), 'slides');
});

test('a homework file is not mistaken for a session', () => {
  assert.equal(classify('A/Hwk4_solution.pdf'), 'assignments');
  assert.equal(classify('A/PS3+Solutions.pdf'), 'assignments');
});

test('classify knows "1 - Intro", "UXAI 2-2" and "Zuckerman 1. Topic"', () => {
  assert.equal(classify('A/10+-+Growth+%26+Scaling.pdf'), 'slides');
  assert.equal(classify('A/1+-+Intro+to+Entrepreneurship.pdf'), 'slides');
  assert.equal(classify('A/UXAI+2-2.pdf'), 'slides');
  assert.equal(classify('A/Zuckerman+1.+Product+Discovery.pdf'), 'slides');
});

test('numbers that are not sessions stay readings', () => {
  assert.equal(classify('A/50+Questions+for+Co-Founders+-+First+Round.pdf'), 'readings');
  assert.equal(classify('A/02.2+Blum%2C+M.+E.+Self-defined+leadership.pdf'), 'readings');
  assert.equal(classify('A/Exhibit+3.+Cash+flows.pdf'), 'readings');
});

test('a startup pitch deck is a reading, not class slides', () => {
  assert.equal(classify('A/Airbnb+Pitch+Deck.pdf'), 'readings');
  assert.equal(classify('A/Session+3+Deck.pdf'), 'slides');
});

test('weekly reading files numbered by year are readings, not sessions', () => {
  assert.equal(classify('A/1_2016-07+Stripping+treasuries.pdf'), 'readings');
  assert.equal(classify('A/02+2026+The+Altman+-+Spread+Thin.pdf'), 'readings');
  assert.equal(classify('A/01-2026S.pdf'), 'slides');
  assert.equal(classify('A/01-2026S_annotated.pdf'), 'slides');
});

test('templates, exercises and culture decks are not slides', () => {
  assert.equal(classify('A/Pyramid+Template.pptx'), 'assignments');
  assert.equal(classify('A/Ecosystem+Exercise+-+Examples.pdf'), 'assignments');
  assert.equal(classify('A/Netflix+Culture+Deck.pdf'), 'readings');
});

test('"3. Title" is not treated as a session, but "3 - Title" is', () => {
  assert.equal(classify('A/3.+GM.pdf'), 'readings');
  assert.equal(classify('A/3+-+Your+Customers.pdf'), 'slides');
});

test('source notes in an answer show the file name, not its whole path', () => {
  const text = 'CLV matters (Source: Marketing (Kristen Lane) SP2026/Session+1_Intro+%26+CLV.pdf). Also (Source: Notes.md).';
  assert.equal(prettySources(text), 'CLV matters (Source: Session 1_Intro & CLV). Also (Source: Notes).');
  assert.equal(prettySources('No sources here (see above).'), 'No sources here (see above).');
});

test('handouts and solution copies are not sessions of their own', () => {
  const names = [
    'Class 4_Segmented_Pricing_I - SLIDES_Corradini.pdf',
    'Class 4_Segmented_Pricing_I _handout_1P.pdf',
    'Lec01 - Introduction -ds.pdf',
    'Lec01 - Introduction -ds_withsolution.pdf',
    'Session 1 - Fall 2026.pptx',
    'Session 1 - Prompts.pdf',
    'Session 6 and 7 - Basic Procedures_Full.pdf',
    'Session 6 and 7_additional journal entry.pdf',
  ];
  const shown = sessionsOf(names.map((n) => file(n))).map((f) => displayName(f.filename));
  assert.deepEqual(shown, [
    'Class 4_Segmented_Pricing_I - SLIDES_Corradini',
    'Lec01 - Introduction -ds',
    'Session 1 - Fall 2026',
    'Session 6 and 7 - Basic Procedures_Full',
  ]);
});

test('a session that only has a handout-style file keeps it', () => {
  const names = ['AIDep_session_1_slides-handout-1up.pdf', 'AIDep_session_2_slides-handout-1up.pdf'];
  assert.equal(sessionsOf(names.map((n) => file(n))).length, 2);
});

test('numbered tracks in one class stay separate', () => {
  const names = ['eq1_stocks_intro.pdf', 'fi1_ts_fwd_swap.pdf', 'eff1_anomalies.pdf'];
  assert.equal(sessionsOf(names.map((n) => file(n))).length, 3);
});
