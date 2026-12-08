import assert from 'node:assert/strict';
import { test } from 'node:test';
import { driveSearchUrl, joinPassages, slideCards } from './slide-text.ts';

test('keeps slide numbers and turns lines into bullets', () => {
  const cards = slideCards(['--- Slide 1 ---\nPricing\nCost plus\nValue based\n\n--- Slide 2 ---\nDemand']);
  assert.deepEqual(cards, [
    { number: 1, title: 'Pricing', bullets: ['Cost plus', 'Value based'] },
    { number: 2, title: 'Demand', bullets: [] },
  ]);
});

test('rejoins broken sentences and lone bullet dots', () => {
  const [card] = slideCards(['Good marketing?\n•\nJared weighed 425 lbs and lived \nin a complex.\n•\nHe lost weight.\n25']);
  assert.deepEqual(card.bullets, ['Jared weighed 425 lbs and lived in a complex.', 'He lost weight.']);
  assert.equal(card.number, null);
});

test('drops repeated slides and overlapping passage text', () => {
  const shared = 'this sentence is shared by both';
  assert.equal(joinPassages([`Start ${shared}`, `${shared} end`]), `Start ${shared} end`);
  assert.equal(slideCards(['Good marketing?\n\nGood marketing?']).length, 1);
});

test('searches Drive by the file’s own name', () => {
  assert.equal(
    driveSearchUrl('Brand (Hafen)/Class+1+Columbia+%282%29.pdf'),
    'https://drive.google.com/drive/search?q=Class%201%20Columbia%20(2)',
  );
});
