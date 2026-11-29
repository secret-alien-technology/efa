// Test of cell U3.4 Formats — by the "in"/"out" fields of the header of public/format.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rubles, dayMonth, fullDate, monthName, monthLower, adjacentMonth, monthOfDate } from '../public/format.js';

const NB = String.fromCharCode(0xa0); // non-breaking space

test('rubles with non-breaking spaces', () => {
  assert.equal(rubles(1234000), `12${NB}340,00${NB}₽`);
  assert.equal(rubles(35050), `350,50${NB}₽`);
  assert.equal(rubles(1), `0,01${NB}₽`);
  assert.equal(rubles(0), `0,00${NB}₽`);
  assert.equal(rubles(100000), `1${NB}000,00${NB}₽`);
  assert.equal(rubles(123456789), `1${NB}234${NB}567,89${NB}₽`);
  assert.equal(rubles(99999999999999), `999${NB}999${NB}999${NB}999,99${NB}₽`, '12 digits before the comma — the limit of the U2.1 check');
  assert.equal(rubles(1583050), `15${NB}830,50${NB}₽`, 'the total of the frame');
});

test('dates and month names', () => {
  assert.equal(dayMonth('2026-11-26'), '26.11');
  assert.equal(dayMonth('2026-01-05'), '05.01');
  assert.equal(fullDate('2026-10-28'), '28.10.2026');
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  names.forEach((name, i) => {
    const m = `2026-${String(i + 1).padStart(2, '0')}`;
    assert.equal(monthName(m), `${name} 2026`);
    assert.equal(monthLower(m), `${name.toLowerCase()} 2026`);
  });
  assert.equal(monthOfDate('2026-11-26'), '2026-11');
});

test('the adjacent month across a year', () => {
  assert.equal(adjacentMonth('2026-12', 1), '2027-01');
  assert.equal(adjacentMonth('2027-01', -1), '2026-12');
  assert.equal(adjacentMonth('2026-11', 1), '2026-12');
  assert.equal(adjacentMonth('2026-11', -1), '2026-10');
  assert.equal(adjacentMonth('2026-11', -12), '2025-11');
});
