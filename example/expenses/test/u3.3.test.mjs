// Test of cell U3.3 HTML pieces — by the "in"/"out" fields of the header of public/view.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listHtml, reportHtml, chipsHtml, footerText, toastText, escapeHtml } from '../public/view.js';

const NB = String.fromCharCode(0xa0); // non-breaking space
const r = (id, amount, category, date, note = '') => ({ id, amount, category, date, note });
// The .row rows in order.
const rows = (html) => html.match(/<div class="row">[\s\S]*?<\/div>/g) || [];

test('list rows: date, category, note, amount, "×" with data-id — in the order that came', () => {
  const html = listHtml([
    r('a1', 35050, 'Food', '2026-11-26', 'lunch'),
    r('b2', 900000, 'Home', '2026-11-01'),
  ], '2026-11');
  const [s1, s2] = rows(html);
  assert.equal(rows(html).length, 2);
  assert.match(s1, /^<div class="row"><span class="date">26\.11<\/span><span>Food<span class="note">lunch<\/span><\/span>/);
  assert.match(s1, new RegExp(`<span class="amount">350,50${NB}₽</span>`));
  assert.match(s1, /<button class="delete" type="button" aria-label="Delete: 26\.11 · Food · 350,50.₽" data-id="a1">×<\/button><\/div>$/);
  assert.match(s2, /<span class="date">01\.11<\/span><span>Home<\/span>/, 'no note — no empty span');
  assert.match(s2, new RegExp(`9${NB}000,00${NB}₽`));
  assert.match(s2, /data-id="b2"/);
  assert.doesNotMatch(html, /empty/);
});

test('an empty month: "No expenses for november 2026"', () => {
  assert.equal(listHtml([], '2026-11'), '<p class="empty">No expenses for november 2026</p>');
  assert.equal(listHtml([], '2027-01'), '<p class="empty">No expenses for january 2027</p>');
});

test('report: the rows "category — amount" in the order that came, and "Total"', () => {
  const html = reportHtml({ rows: [{ category: 'Home', amount: 900000 }, { category: 'Food', amount: 275050 }], total: 1175050 });
  assert.equal(html,
    `<div class="r"><span>Home</span><span>9${NB}000,00${NB}₽</span></div>` +
    `<div class="r"><span>Food</span><span>2${NB}750,50${NB}₽</span></div>` +
    `<div class="r total"><span>Total</span><span>11${NB}750,50${NB}₽</span></div>`);
  assert.equal(reportHtml({ rows: [], total: 0 }), `<div class="r total"><span>Total</span><span>0,00${NB}₽</span></div>`);
});

test('frequent: the buttons in order, the chosen one — aria-pressed="true" (case and edge spaces are ignored)', () => {
  const html = chipsHtml(['Food', 'Transport', 'Home'], 'Transport');
  assert.equal(html,
    '<button class="chip" type="button" aria-pressed="false">Food</button>' +
    '<button class="chip" type="button" aria-pressed="true">Transport</button>' +
    '<button class="chip" type="button" aria-pressed="false">Home</button>');
  assert.match(chipsHtml(['Food', 'Home'], '  food '), /aria-pressed="true">Food</);
  assert.doesNotMatch(chipsHtml(['Food', 'Home'], ''), /"true"/, 'an empty field — nothing is chosen');
});

test('footer: "backups: N, oldest: date" or "no backups yet"', () => {
  assert.equal(footerText({ count: 30, oldest: '2026-10-28' }), 'backups: 30, oldest: 28.10.2026');
  assert.equal(footerText({ count: 1, oldest: '2026-11-26' }), 'backups: 1, oldest: 26.11.2026');
  assert.equal(footerText({ count: 0, oldest: null }), 'no backups yet');
});

test('toast: "Deleted: amount · category · dd.mm"', () => {
  assert.equal(toastText(r('x', 45000, 'Food', '2026-11-22')), `Deleted: 450,00${NB}₽ · Food · 22.11`);
});

test('escaping: & < > " \' into entities; the category and note from the list, report and frequent stay text', () => {
  assert.equal(escapeHtml(`<b a="1" b='2'>&</b>`), '&lt;b a=&quot;1&quot; b=&#39;2&#39;&gt;&amp;&lt;/b&gt;');
  const evil = '<img src=x onerror=alert(1)>';
  const list = listHtml([r('"><i>', 100, evil, '2026-11-26', '<b>bold</b>')], '2026-11');
  assert.doesNotMatch(list, /<img|<b>|<i>/);
  assert.match(list, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(list, /data-id="&quot;&gt;&lt;i&gt;"/);
  assert.match(list, /<span class="note">&lt;b&gt;bold&lt;\/b&gt;<\/span>/);
  assert.doesNotMatch(reportHtml({ rows: [{ category: evil, amount: 100 }], total: 100 }), /<img/);
  assert.doesNotMatch(chipsHtml([evil], ''), /<img/);
});
