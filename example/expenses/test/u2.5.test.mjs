// Test of cell U2.5 CSV — by the "in"/"out" fields of the header of src/csv.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, fileName } from '../src/csv.js';

const r = (amount, category, date, note) => ({ id: 'x', amount, category, date, note, created: '2026-11-26T00:00:00.000Z' });

test('BOM, header, ";", CRLF', () => {
  const t = toCsv([r(35050, 'Food', '2026-11-26', 'lunch')]);
  assert.ok(t.startsWith('﻿Date;Category;Amount;Note\r\n'), 'the UTF-8 mark and the header');
  assert.equal(t, '﻿Date;Category;Amount;Note\r\n26.11.2026;Food;350,50;lunch\r\n');
  assert.equal(t.replace(/\r\n/g, '').includes('\n'), false, 'no single \\n');
  assert.equal(toCsv([]), '﻿Date;Category;Amount;Note\r\n', 'no expenses — only the header');
});

test('date DD.MM.YYYY, amount "350,50" without spaces between digit groups', () => {
  const t = toCsv([r(1, 'Food', '2026-01-05', ''), r(123456789, 'Home', '2026-12-31', ''), r(100, 'Home', '2026-12-31', '')]);
  assert.deepEqual(t.split('\r\n').slice(1, 4), ['05.01.2026;Food;0,01;', '31.12.2026;Home;1234567,89;', '31.12.2026;Home;1,00;']);
});

test('the order of rows is as they came, all expenses', () => {
  const t = toCsv([r(1, 'A', '2026-01-01', ''), r(2, 'B', '2025-01-01', ''), r(3, 'C', '2027-01-01', '')]);
  assert.equal(t.split('\r\n').length, 5, 'the header, three rows and an empty tail after the last CRLF');
});

test('quotes for ; " and a line break', () => {
  const t = toCsv([r(100, 'Food; cafe', '2026-11-26', 'said "hello"'), r(100, 'Home', '2026-11-26', 'two\nlines')]);
  const [, a, b] = t.split(/\r\n(?=\d\d\.)/);
  assert.equal(a, '26.11.2026;"Food; cafe";1,00;"said ""hello"""');
  assert.equal(b, '26.11.2026;Home;1,00;"two\nlines"\r\n');
});

test('text that looks like a formula, Excel does not calculate: an apostrophe in front', () => {
  const t = toCsv([r(100, '=1+1', '2026-11-26', '-lunch'), r(100, '@cafe', '2026-11-26', '+5 tip')]);
  assert.deepEqual(t.split('\r\n').slice(1, 3), ["26.11.2026;'=1+1;1,00;'-lunch", "26.11.2026;'@cafe;1,00;'+5 tip"]);
});

test('the name expenses-YYYY-MM-DD.csv by the local date', () => {
  assert.equal(fileName(new Date(2026, 10, 26, 23, 59)), 'expenses-2026-11-26.csv');
  assert.equal(fileName(new Date(2027, 0, 5, 0, 1)), 'expenses-2027-01-05.csv');
});
