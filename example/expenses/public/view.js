/* @cell U3.3 HTML pieces: list, report, frequent, footer, toast
 * why:     M-4 the list rows; M-5 the report rows and the total; M-9 the toast text; M-11 the footer line
 * in:      data from the U2 response: expenses [{id, amount, category, date, note}], report {rows, total}, categories [...],
 *          backups {count, oldest}, deleted expense
 * out:     listHtml(expenses, month) → .row rows in the order received: date dd.mm, category, note (if any),
 *          amount, a "×" button with data-id and aria-label "Delete: 26.11 · Food · 350,50 ₽"; empty → "No expenses for november 2026";
 *          reportHtml(report) → "category — amount" rows and "Total"; chipsHtml(categories, chosen) → buttons with aria-pressed
 *          (chosen — matches the field ignoring case and edge spaces);
 *          footerText(backups) → "backups: 30, oldest: 28.10.2026" or "no backups yet";
 *          toastText(expense) → "Deleted: 450,00 ₽ · Food · 22.11"; escapeHtml(s) — & < > " ' into entities
 * links:   U3.4
 * test:    test/u3.3.test.mjs
 * decided: agent: everything the owner typed (category, note) goes through escapeHtml — "<b>" in a note stays text
 *          agent: the "×" has a label with the date, category and amount — a screen reader says which expense will be deleted
 *          agent: the footer and the toast are plain text (set via textContent), nothing to escape there
 */
import { rubles, dayMonth, fullDate, monthLower } from './format.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

const describe = (e) => `${rubles(e.amount)} · ${e.category} · ${dayMonth(e.date)}`;

export function listHtml(expenses, month) {
  if (!expenses.length) return `<p class="empty">No expenses for ${monthLower(month)}</p>`;
  return expenses.map((e) => {
    const day = dayMonth(e.date);
    const amount = rubles(e.amount);
    const note = e.note ? `<span class="note">${escapeHtml(e.note)}</span>` : '';
    const label = escapeHtml(`Delete: ${day} · ${e.category} · ${amount}`);
    return `<div class="row"><span class="date">${day}</span><span>${escapeHtml(e.category)}${note}</span>` +
      `<span class="amount">${amount}</span>` +
      `<button class="delete" type="button" aria-label="${label}" data-id="${escapeHtml(e.id)}">×</button></div>`;
  }).join('');
}

export function reportHtml(report) {
  const row = (name, amount, cls = 'r') => `<div class="${cls}"><span>${escapeHtml(name)}</span><span>${rubles(amount)}</span></div>`;
  return report.rows.map((r) => row(r.category, r.amount)).join('') + row('Total', report.total, 'r total');
}

export function chipsHtml(categories, chosen) {
  const key = String(chosen ?? '').trim().toLowerCase();
  return categories.map((c) => {
    const pressed = key !== '' && c.toLowerCase() === key;
    return `<button class="chip" type="button" aria-pressed="${pressed}">${escapeHtml(c)}</button>`;
  }).join('');
}

export function footerText(backups) {
  if (!backups.count) return 'no backups yet';
  return `backups: ${backups.count}, oldest: ${fullDate(backups.oldest)}`;
}

export function toastText(expense) {
  return `Deleted: ${describe(expense)}`;
}
