import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasEmailsFor, canvasTeachersFor, isProfessor, professorNames } from './contacts.ts';

test('splits professors named in a class', () => {
  assert.deepEqual(professorNames('Marc de Kuyper and Gaia Marchisio'), ['Marc de Kuyper', 'Gaia Marchisio']);
  assert.deepEqual(professorNames('Jeremy Korst, Malek Ben Sliman'), ['Jeremy Korst', 'Malek Ben Sliman']);
  assert.deepEqual(professorNames(null), []);
});

test('matches a Canvas teacher to a professor by surname and first initial', () => {
  assert.equal(isProfessor('Gaia Marchisio', ['Gaia Marchisio']), true);
  assert.equal(isProfessor('Marchisio, Gaia'.split(', ').reverse().join(' '), ['Gaia Marchisio']), true);
  assert.equal(isProfessor('Pat Marchisio', ['Gaia Marchisio']), false);
});

test('finds only the class professors among a course’s teachers', () => {
  const courses = [{ name: 'M', teachers: [{ name: 'Kristen Lane', email: 'k@x.edu' }, { name: 'Pat Ta', email: null }] }];
  assert.deepEqual(canvasTeachersFor('Kristen Lane', courses), [{ name: 'Kristen Lane', email: 'k@x.edu' }]);
});

test('takes emails from the Canvas course with the class’s name', () => {
  const courses = [
    { name: 'AI in the Private Firm (Marc de Kuyper and Gaia Marchisio) FA2026', teachers: [], emails: ['md4721@columbia.edu'] },
    { name: 'Marketing', teachers: [], emails: ['x@y.edu'] },
  ];
  assert.deepEqual(canvasEmailsFor('AI in the Private Firm (Marc de Kuyper and Gaia Marchisio) FA2026', courses), [
    'md4721@columbia.edu',
  ]);
});

test('adds the emails the student asked for to each class the professor teaches', async () => {
  const { addedEmailsFor } = await import('./contacts.ts');
  assert.deepEqual(addedEmailsFor('Marc de Kuyper and Gaia Marchisio'), ['md4721@columbia.edu', 'gm3055@gsb.columbia.edu']);
  assert.deepEqual(addedEmailsFor('Gaia Marchisio'), ['gm3055@gsb.columbia.edu']);
  assert.deepEqual(addedEmailsFor('Tom Hafen'), []);
});
