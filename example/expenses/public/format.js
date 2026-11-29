/* @cell U3.4 Formats: rubles, dates, month
 * why:     M-4 dates in the list; M-5 amounts in the report and the month name
 * in:      kopecks as an integer; dates 'YYYY-MM-DD'; month 'YYYY-MM'
 * out:     rubles(1234000) → "12 340,00 ₽" (a non-breaking space between digit groups and before ₽); dayMonth('2026-11-26') → "26.11";
 *          fullDate('2026-10-28') → "28.10.2026"; monthName('2026-11') → "November 2026"; monthLower('2026-11') → "november 2026";
 *          adjacentMonth('2026-12', 1) → '2027-01'; monthOfDate('2026-11-26') → '2026-11'
 * links:   —
 * test:    test/u3.4.test.mjs
 * decided: owner: rubles ₽, one currency
 *          agent: our own format, no Intl — the same in any browser and in tests
 */
const NB = String.fromCharCode(0xa0); // non-breaking space
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const two = (n) => String(n).padStart(2, '0');

export function rubles(kopecks) {
  const whole = String(Math.floor(kopecks / 100)).replace(/\B(?=(\d{3})+$)/g, NB);
  return `${whole},${two(kopecks % 100)}${NB}₽`;
}

export function dayMonth(date) {
  const [, m, d] = date.split('-');
  return `${d}.${m}`;
}

export function fullDate(date) {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

export function monthName(month) {
  const [y, m] = month.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

export function monthLower(month) {
  return monthName(month).toLowerCase();
}

export function adjacentMonth(month, step) {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + step;
  return `${Math.floor(total / 12)}-${two((total % 12) + 1)}`;
}

export function monthOfDate(date) {
  return date.slice(0, 7);
}
