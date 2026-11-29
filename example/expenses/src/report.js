/* @cell U2.4 Monthly report
 * why:     M-5 the sum for each category, largest first, and a total; the total equals the sum of the list rows
 * in:      buildReport(expenses) — an array of {amount (kopecks), category}
 * out:     {rows:[{category, amount}] — by amount descending, ties by name; total — the sum of all expenses}
 * links:   —
 * test:    test/u2.4.test.mjs
 * decided: agent: the total is counted over the expenses, not over the report rows — so it matches the list under any rounding (there is none: kopecks)
 */
export function buildReport(expenses) {
  const by = new Map();
  let total = 0;
  for (const e of expenses) {
    by.set(e.category, (by.get(e.category) || 0) + e.amount);
    total += e.amount;
  }
  const rows = [...by].map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category, 'en'));
  return { rows, total };
}
