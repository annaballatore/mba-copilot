import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailsIn, flashcardsFrom } from './flashcards.ts';

const REVIEW = `# Class: Quick Review
## Key terms
- **NPV**: Today's value of future cash flows.
- **WACC**: the blended cost of a firm's funding.
- plain line without a term

## Test yourself
1. Question?
`;

test('makes one card per key term', () => {
  assert.deepEqual(flashcardsFrom(REVIEW), [
    { term: 'NPV', definition: "Today's value of future cash flows." },
    { term: 'WACC', definition: "the blended cost of a firm's funding." },
  ]);
});

test('gives no cards when there are no key terms', () => {
  assert.deepEqual(flashcardsFrom('## The big picture\nText'), []);
});

test('finds email addresses once each', () => {
  assert.deepEqual(emailsIn('Write to Bruce.Usher@gsb.columbia.edu or bruce.usher@gsb.columbia.edu.'), [
    'bruce.usher@gsb.columbia.edu',
  ]);
});
