// Test of cell U3 Page: screen 1 and screen 2 — by the "in"/"out" fields of the header of public/index.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const noHeader = html.replace(/<!--[\s\S]*?-->/g, '');

// The opening tag of the element with the given id (or a test error if there is none).
function tag(id) {
  const m = noHeader.match(new RegExp(`<[a-z0-9]+[^>]*\\sid="${id}"[^>]*>`));
  assert.ok(m, `no element id="${id}"`);
  return m[0];
}
// The text inside the element with the given id (up to its closing tag, without nested tags).
function text(id) {
  const t = tag(id);
  const name = t.match(/^<([a-z0-9]+)/)[1];
  const start = noHeader.indexOf(t) + t.length;
  const end = noHeader.indexOf(`</${name}>`, start);
  return noHeader.slice(start, end).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
}
const pos = (id) => noHeader.indexOf(tag(id));

test('document: doctype, English language, utf-8, a narrow window, the title "My expenses"', () => {
  assert.match(html, /^<!doctype html>/i);
  assert.match(noHeader, /<html lang="en">/);
  assert.match(noHeader, /<meta charset="utf-8">/);
  assert.match(noHeader, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(noHeader, /<title>My expenses<\/title>/);
});

test('header: h1 "My expenses" and "Export CSV" — a link to /api/csv with a download, hidden in the markup (owner: until CSV works)', () => {
  assert.match(noHeader, /<h1>My expenses<\/h1>/);
  const a = tag('export');
  assert.match(a, /^<a /);
  assert.match(a, /href="\/api\/csv"/);
  assert.match(a, /\sdownload[\s>]/);
  assert.match(a, /\shidden[\s>]/, 'U3.2 shows the button when the export works');
  assert.equal(text('export'), 'Export CSV');
});

test('form: Amount, Date, Category, the row of frequent, Note, "Add", the error line', () => {
  assert.match(tag('form'), /^<form [^>]*novalidate/);
  const amount = tag('amount');
  assert.match(amount, /inputmode="decimal"/);
  assert.match(amount, /\sautofocus[\s>]/);
  assert.match(tag('date'), /type="date"/);
  assert.match(tag('category'), /placeholder="or type your own"/);
  assert.match(tag('note'), /^<input /);
  for (const label of ['Amount, ₽', 'Date', 'Category', 'Note']) {
    assert.match(noHeader, new RegExp(`<span>${label}</span>`), label);
  }
  const add = tag('add');
  assert.match(add, /type="submit"/);
  assert.match(add, /class="add"/);
  assert.equal(text('add'), 'Add');
  const err = tag('error');
  assert.match(err, /role="alert"/);
  assert.match(err, /\shidden[\s>]/);
  assert.ok(pos('error') > pos('add') && pos('error') < pos('list'), 'the error is under the form, above the list');
});

test('the row of frequent: before the first expenses — the starter categories in order, none is chosen', () => {
  assert.match(tag('chips'), /role="group"/);
  const chips = [...noHeader.matchAll(/<button class="chip" type="button" aria-pressed="false">([^<]+)<\/button>/g)].map((m) => m[1]);
  assert.deepEqual(chips, ['Food', 'Transport', 'Home', 'Health', 'Entertainment', 'Other']);
});

test('the order in the markup: form → list → report → footer (M-12)', () => {
  const p = ['form', 'prev', 'month', 'next', 'list', 'report', 'footer'].map(pos);
  assert.deepEqual([...p].sort((a, b) => a - b), p);
});

test('the first start without expenses: an empty list, the total 0,00 ₽, no backups — without ellipses', () => {
  assert.equal(text('list'), 'No expenses yet');
  assert.equal(text('report-rows'), 'Total0,00 ₽');
  assert.equal(text('footer'), 'no backups yet');
  assert.equal(text('month'), 'This month');
  assert.equal(text('report-title'), 'Report for this month');
  assert.doesNotMatch(noHeader.replace(/<[^>]+>/g, ''), /…|\.\.\./);
});

test('the "Undo" toast and screen 2 "The file can\'t be read" are hidden, screen 1 is visible', () => {
  assert.doesNotMatch(tag('screen-main'), /\shidden[\s>]/);
  const toast = tag('toast');
  assert.match(toast, /\shidden[\s>]/);
  assert.match(toast, /role="status"/);
  assert.equal(text('toast-text'), '');
  assert.match(tag('undo'), /type="button"/);
  assert.match(tag('screen-broken'), /\shidden[\s>]/);
});

test('screen 2: the frame texts, the button "Restore from backup", the "no backups" state is hidden (M-10)', () => {
  const start = pos('screen-broken');
  const screen2 = noHeader.slice(start, noHeader.indexOf('</main>', start));
  assert.match(screen2, /<h2>The file can't be read<\/h2>/);
  assert.match(screen2, /The expenses file is corrupted: <code>data\/expenses\.json<\/code>/);
  assert.match(screen2, /The program has not changed or deleted it\. While it can't be read, adding and deleting expenses is blocked — so that what is left in it is not overwritten\./);
  assert.match(screen2, /Your expenses will be back as of this backup\. Anything added later is not in the backup\./);
  assert.match(screen2, /The corrupted file will stay next to it: <code>data\/expenses\.broken-&lt;date-time&gt;\.json<\/code>/);
  assert.match(tag('restore'), /type="button"/);
  assert.equal(text('restore'), 'Restore from backup');
  assert.match(tag('backup-when'), /^<span /);
  assert.match(tag('has-backup'), /^<div /);
  assert.match(tag('no-backup'), /\shidden[\s>]/);
  assert.match(text('no-backup'), /^There are no backups\. The program does not touch the file data\/expenses\.json — open it in Notepad or rename it yourself; without the file the program will start with an empty list\.$/);
});

test('ids do not repeat, every button has a type', () => {
  const ids = [...noHeader.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'a repeated id');
  for (const b of noHeader.matchAll(/<button[^>]*>/g)) assert.match(b[0], /\stype="(button|submit)"/, b[0]);
});

test('no external links and no inline code: only its own style.css and the app.js module (M-8)', () => {
  assert.doesNotMatch(noHeader, /(src|href)="(https?:)?\/\//);
  assert.doesNotMatch(noHeader, /\son[a-z]+="/, 'handlers in attributes are forbidden by the CSP');
  assert.doesNotMatch(noHeader, /\sstyle="/, 'styles in attributes are forbidden by the CSP');
  assert.doesNotMatch(noHeader, /<style/);
  const scripts = [...noHeader.matchAll(/<script[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(scripts, ['<script type="module" src="app.js">']);
  const styles = [...noHeader.matchAll(/<link[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(styles, ['<link rel="stylesheet" href="style.css">']);
});
