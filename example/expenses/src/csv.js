/* @cell U2.5 CSV export
 * why:     M-6 a file with all the expenses opens in Excel and in Google Sheets
 * in:      toCsv(expenses) — {amount (kopecks), category, date:'YYYY-MM-DD', note}, in the order to write them; fileName(day: Date)
 * out:     toCsv → a string: the UTF-8 mark (BOM), the header "Date;Category;Amount;Note", rows like "26.11.2026;Food;350,50;lunch",
 *          every row ends with CRLF; a field with ; " or a line break is in quotes, quotes are doubled;
 *          a category or note that starts with = + - @ gets an apostrophe in front ("'-lunch");
 *          fileName → "expenses-YYYY-MM-DD.csv" by the local date
 * links:   —
 * test:    test/u2.5.test.mjs
 * decided: owner: all expenses, UTF-8 with the mark and the ";" separator — so Excel splits the columns by itself
 *          agent: the amount with a comma and no spaces between digit groups — Excel and Sheets with these regional settings read it as a number
 *          agent: an apostrophe before = + - @ — otherwise Excel takes the note "-lunch" for a formula and shows an error; the text stays readable
 */
const two = (n) => String(n).padStart(2, '0');

function field(text) {
  let s = String(text ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const date = (s) => s.split('-').reverse().join('.');
const amount = (kop) => `${Math.floor(kop / 100)},${two(kop % 100)}`;

export function toCsv(expenses) {
  const rows = ['Date;Category;Amount;Note'];
  for (const e of expenses) rows.push([date(e.date), field(e.category), amount(e.amount), field(e.note)].join(';'));
  return '﻿' + rows.map((s) => s + '\r\n').join('');
}

export function fileName(day) {
  return `expenses-${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.csv`;
}
