// Test of cell U2.7 Categories — by the "in"/"out" fields of the header of src/categories.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTER, frequent, ownCategory } from '../src/categories.js';

const r = (...k) => k.map((category) => ({ category }));

test("the starter ones — the owner's words, in order", () => {
  assert.deepEqual(STARTER, ['Food', 'Transport', 'Home', 'Health', 'Entertainment', 'Other']);
});

test('no expenses — the starter ones in order', () => {
  assert.deepEqual(frequent([]), STARTER);
  assert.notEqual(frequent([]), STARTER, "a copy is returned — the starter ones can't be spoiled from outside");
});

test('the frequent first, on a tie the starter order, then alphabetical', () => {
  const k = frequent(r('Home', 'Cafe', 'Cafe', 'Cafe', 'Home', 'Transport', 'Drugstore', 'Health'));
  assert.deepEqual(k, ['Cafe', 'Home', 'Transport', 'Health', 'Drugstore', 'Food', 'Entertainment', 'Other']);
  assert.deepEqual(frequent(r('Yacht', 'Fuel')).slice(0, 2), ['Fuel', 'Yacht'], 'own ones with equal frequency — alphabetical');
});

test('the starter ones are always there, own ones are added, no repeats', () => {
  const k = frequent(r('Cafe', 'Cafe'));
  for (const s of STARTER) assert.ok(k.includes(s), s);
  assert.equal(k.length, 7);
  assert.equal(new Set(k).size, k.length);
});

test('ownCategory: "food" → "Food"', () => {
  const known = ['Food', 'Transport', 'Cafe'];
  assert.equal(ownCategory('food', known), 'Food');
  assert.equal(ownCategory('  CAFE ', known), 'Cafe');
  assert.equal(ownCategory('  Fuel ', known), 'Fuel', 'a new one — as typed, without edge spaces');
  assert.equal(ownCategory('Food', []), 'Food');
});
