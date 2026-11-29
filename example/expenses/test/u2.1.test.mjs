// Test of cell U2.1 Input validation — by the "in"/"out" fields of the header of src/validate.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../src/validate.js';

const GOOD = { amount: '350,50', category: 'Food', date: '2026-11-26', note: 'lunch' };
const s = (field) => validate({ ...GOOD, ...field });
const code = (field) => s(field).error;

test('amounts "350", "350,50", "350.50", "1 200,50" → kopecks as a whole number', () => {
  assert.equal(s({ amount: '350' }).expense.amount, 35000);
  assert.equal(s({ amount: '350,50' }).expense.amount, 35050);
  assert.equal(s({ amount: '350.50' }).expense.amount, 35050);
  assert.equal(s({ amount: '1 200,50' }).expense.amount, 120050);
  assert.equal(s({ amount: '1 200,5' }).expense.amount, 120050, 'a non-breaking space between digit groups, one digit after the comma');
  assert.equal(s({ amount: '  0,01 ' }).expense.amount, 1);
  assert.equal(s({ amount: '999999999999,99' }).expense.amount, 99999999999999, '12 digits before the comma — still an exact integer');
  assert.equal(s({ amount: 350.5 }).expense.amount, 35050, 'a number from JSON is accepted too');
});

test('valid input → ok and an expense: category and note without edge spaces', () => {
  const r = validate({ amount: '350,50', category: '  Food ', date: '2026-11-26', note: ' lunch ' });
  assert.deepEqual(r, { ok: true, expense: { amount: 35050, category: 'Food', date: '2026-11-26', note: 'lunch' } });
  assert.equal(validate({ amount: '1', category: 'Home', date: '2026-01-31' }).expense.note, '', 'no note → an empty string');
});

test('empty → AMOUNT_EMPTY; "abc", "1,234" → AMOUNT_NOT_NUMBER; 0 and minus → AMOUNT_NOT_POSITIVE', () => {
  for (const amount of ['', '   ', undefined, null]) assert.equal(code({ amount }), 'AMOUNT_EMPTY', String(amount));
  for (const amount of ['abc', '1,234', '12,3,4', '1e5', '350r', ',5', '5,', '1000000000000', 'Infinity', 'NaN'])
    assert.equal(code({ amount }), 'AMOUNT_NOT_NUMBER', amount);
  for (const amount of ['0', '0,00', '-5', '-0,01', 0, -3]) assert.equal(code({ amount }), 'AMOUNT_NOT_POSITIVE', String(amount));
  assert.deepEqual(s({ amount: '' }), { ok: false, error: 'AMOUNT_EMPTY', text: 'Enter the amount' });
  assert.equal(s({ amount: 'abc' }).text, 'The amount is a number, for example 350,50');
  assert.equal(s({ amount: '0' }).text, 'The amount must be more than 0');
});

test('no category → CAT_EMPTY; longer than 40 → CAT_TOO_LONG', () => {
  for (const category of ['', '   ', undefined]) assert.equal(code({ category }), 'CAT_EMPTY');
  assert.equal(s({ category: '' }).text, 'Choose or type a category');
  assert.equal(s({ category: 'z'.repeat(40) }).ok, true, '40 characters are allowed');
  assert.equal(code({ category: 'z'.repeat(41) }), 'CAT_TOO_LONG');
  assert.equal(s({ category: 'z'.repeat(41) }).text, 'The category is at most 40 characters');
});

test('no date → DATE_EMPTY; 2026-02-30 → DATE_BAD', () => {
  for (const date of ['', undefined]) assert.equal(code({ date }), 'DATE_EMPTY');
  assert.equal(s({ date: '' }).text, 'Enter the date');
  for (const date of ['2026-02-30', '2026-13-01', '2026-00-10', '26.11.2026', '2026-1-5', 'tomorrow', '2026-11-26T10:00'])
    assert.equal(code({ date }), 'DATE_BAD', date);
  assert.equal(s({ date: '2026-02-30' }).text, 'No such date');
  assert.equal(s({ date: '2028-02-29' }).ok, true, 'a leap year');
});

test('a note longer than 200 → NOTE_TOO_LONG', () => {
  assert.equal(s({ note: 'n'.repeat(200) }).ok, true);
  assert.equal(code({ note: 'n'.repeat(201) }), 'NOTE_TOO_LONG');
  assert.equal(s({ note: 'n'.repeat(201) }).text, 'The note is at most 200 characters');
});

test('the first error in field order: amount, category, date, note', () => {
  assert.equal(validate({ amount: '', category: '', date: '', note: 'n'.repeat(300) }).error, 'AMOUNT_EMPTY');
  assert.equal(validate({ amount: '5', category: '', date: '', note: '' }).error, 'CAT_EMPTY');
  assert.equal(validate({ amount: '5', category: 'Food', date: '', note: 'n'.repeat(300) }).error, 'DATE_EMPTY');
  assert.equal(validate({}).error, 'AMOUNT_EMPTY', 'an empty object does not crash');
});
