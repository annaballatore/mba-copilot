import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasTeachersFor, isProfessor, professorNames } from './contacts.ts';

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
