// Test of cell U2.4 Report — by the "in"/"out" fields of the header of src/report.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport } from '../src/report.js';

const r = (amount, category) => ({ amount, category });

test('sums by category, descending, the total', () => {
  const o = buildReport([r(35050, 'Food'), r(60000, 'Transport'), r(240000, 'Food'), r(900000, 'Home'), r(1, 'Cafe')]);
  assert.deepEqual(o, {
    rows: [{ category: 'Home', amount: 900000 }, { category: 'Food', amount: 275050 }, { category: 'Transport', amount: 60000 }, { category: 'Cafe', amount: 1 }],
    total: 1235051,
  });
});

test('equal sums — by name', () => {
  assert.deepEqual(buildReport([r(100, 'Transport'), r(100, 'Drugstore'), r(100, 'Food')]).rows.map((s) => s.category), ['Drugstore', 'Food', 'Transport']);
});

test('the total equals the sum of the list rows and the sum of the report rows', () => {
  const list = Array.from({ length: 50 }, (_, i) => r(i * 37 + 1, ['Food', 'Home', 'Cafe'][i % 3]));
  const o = buildReport(list);
  assert.equal(o.total, list.reduce((s, x) => s + x.amount, 0));
  assert.equal(o.total, o.rows.reduce((s, x) => s + x.amount, 0));
});

test('an empty month → no rows, the total is 0', () => {
  assert.deepEqual(buildReport([]), { rows: [], total: 0 });
});
