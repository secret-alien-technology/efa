# My expenses — map for the agent

We work by EFA: `../../METHOD.md`, with the exact format in `../../CELL.md`.
The specification is cell U0 below and the `@cell` headers in the code files. Check: `node ../../cells.mjs .`.

## Start of every session
1. Read `docs/NOW.md`: the step, what is done, what is next, what waits for the owner's answer.
2. Continue from the recorded step. Do not pass a gate without the owner's "yes".

## U0 My expenses
Goal: tracking personal expenses — I open a page in the browser on my own computer, add an expense, see the list and the monthly report by category, export to CSV; for me alone, the data is mine, no clouds.

Measures of done (each closed by at least one cell):
- M-1 Started `node server.js`, opened `http://localhost:3000` in the browser — I see the "My expenses" page: the form, the list and the report for the current month, the footer below.
- M-2 Typed an amount, chose a category from the frequent row (or typed my own), a date and a note, pressed "Add" — the expense is at once visible in the list and counted in the report.
- M-3 Typed it wrong (amount empty, 0, less than 0 or not a number; no category; no date) and pressed "Add" — I see what is wrong, the expense was not saved.
- M-4 I see the list of expenses of the chosen month: date, category, amount, note; the newest dates on top.
- M-5 Switched the month with the arrows — I see the report for that month: the sum for each category (descending) and the total; the total equals the sum of the list rows.
- M-6 Pressed "Export CSV" — a file with all expenses was downloaded; it must open in Excel and in Google Sheets: the columns are in place, the letters are readable. The live check is in "Owner acceptance by hand".
- M-7 Stopped the server and started it again (or restarted the computer) — all expenses are in place.
- M-8 The page works with the internet off and does not open from another device on the network: the data is only on this computer.
- M-9 Pressed "×" next to an expense — the expense is at once gone from the list and the report, a toast "Undo" at the bottom for 10 seconds; pressed "Undo" — the expense is back. Deleted a second one — only it can be undone, the first is deleted for good.
- M-10 The data file is corrupted — instead of the page I see "The file can't be read — restore from backup <date, time>"; pressed it — the expenses as of the backup are back, the corrupted file lies next to it, not deleted.
- M-11 At the bottom of the page I see "backups: N, oldest: <date>"; in `data/backups` there is one backup a day, no more than 30; the program deletes only its own old backups, it does not touch the data file.
- M-12 Narrowed the window to 375 px — the list is right under the form, the first row of the list is visible without scrolling; the frequent categories go in one row that scrolls sideways.

Owner acceptance by hand (scripts and tests don't replace this):
- CSV in Excel: double-click the downloaded file — four columns Date, Category, Amount, Note, the letters are readable, the amounts are numbers (measure 6).
- CSV in Google Sheets: File → Import → Upload the same file — the same result (measure 6).
- The date field on the owner's Windows: the date is shown and typed in his usual form, the expense lands on the chosen day (measure 2).

Not doing: the cloud and sync; login, passwords, several users; access from a phone and other devices; income (expenses only); editing an expense (delete and type again); several currencies; budgets, limits, charts, reminders; import from a bank.

Owner's words (translated from Russian; verbatim in the original). In this example the owner was played by a second AI agent:
- "The product: tracking personal expenses — I open a page in the browser on my own computer, add an expense (amount, category, date, note), see the list, the monthly report by category, I can export to CSV. For me alone, I keep the data on my own computer, no clouds whatsoever. The server is on Node.js."
- Gate "Is this it?", answer 1: "Yes, with corrections". "I need black #030303 with no white backing". "Amber #E8B04A — only on 'Add' and on the focus ring. The '×' and the chosen category without yellow". "Put the list right after the form, the first row visible without scrolling". "The frequent categories — in one row that scrolls sideways". "deletion at once, an 'Undo' toast for 10 seconds; a second deletion makes the first final, 'Undo' acts only on the last one". "The file can't be read — restore from backup <date, time>". "30 daily backups, once a day, in a separate folder inside the data folder"; "the program deletes only its own backups, it does not touch the data file itself"; "in the footer the line 'backups: 30, oldest: <date>'". "Food, Transport, Home, Health, Entertainment, Other". "it must open in Excel and Google Sheets". "We do not do editing: delete and type again". "rubles ₽, one currency". "all expenses".
- Gate "Is this it?", answer 2: "Yes, with corrections. Next — after corrections 1–3." "375 px — a check of the window width, not a phone. We do not open it from a phone: 'for me alone', from other devices is not needed. Leave M-8 as it is."
- Block 5 gate: "Yes, with corrections". "Do corrections 1–3 before acceptance, 4–5 can be in the same pass." "The toast at 375 — in two lines, so that the date is visible. The first line 'Deleted: 450,00 ₽ · Food · 22.11', under it the button 'Undo · 10'." "The date is needed to understand which expense was deleted." "The cross '×' without yellow (P7)." "If it is about focus, the cross must have no yellow at all." "The yellow focus ring on the field 'Amount, ₽' touches the label (screenshot 8). Give the label a margin so that the ring does not touch it." "Before acceptance check on the live page that at 375 the page width is no more than 375 and nothing sticks out sideways." "Attach the 375 screenshots in the same order as in the report." "Acceptance by hand (P12, do not pass CSV off as 'readable'): double-click the CSV in Excel, import into Google Sheets, the date field on the owner's Windows."

Product decisions (with why):
- owner: the server is on Node.js; the data is on his own computer, no clouds.
- owner: one currency — rubles ₽.
- owner: starter categories Food, Transport, Home, Health, Entertainment, Other; you can type your own.
- owner: deletion at once, "Undo" for 10 seconds, acts only on the last deletion; there is no editing.
- owner: CSV — all expenses, UTF-8 with a mark and the separator ";"; it must open in Excel and in Google Sheets.
- owner: 30 daily backups in `data/backups`, one a day; the program deletes only its own backups, it does not touch the data file; in the footer "backups: N, oldest: <date>".
- owner: style — background black #030303 with no white backing; amber #E8B04A only on "Add" and on the focus ring; the font is the system one; the interface is in Russian in the original (translated into English here).
- owner: at 375 px the list is right after the form, the first row is visible without scrolling.
- owner: 375 px is a check of the window width, not a phone; we do not open it from a phone or other devices (measure 8 as it is).
- agent: only built-in Node.js modules, no npm packages — there is nothing to install, nothing is pulled from the internet, it works offline.
- agent: the data is one file `data/expenses.json`; it is written through a temporary file and a rename — the file does not get damaged if the power goes off mid-write.
- agent: the program does not overwrite or delete a corrupted data file: while it can't be read, adding and deleting are blocked; on restore it is set aside next to it as `expenses.broken-<date-time>.json`.
- agent: a backup is made only from a readable file — a corrupted file will not push out the good backups; "its own backup" is a file `data/backups/expenses-YYYY-MM-DD.json`, other files in the folder the program does not touch.
- agent: the server listens only on `127.0.0.1` — "for me alone"; there is no login and no passwords, because there are no outsiders.
- agent: amounts are stored as a whole number of kopecks — there are no rounding errors in the report.
- agent: everything is on one page (form, list, report, footer) — one screen; the second screen is only for a corrupted file.
- agent: from the best expense trackers we take — input in one touch (the amount in focus, frequent categories first, category and date stay after "Add"), undo instead of "Are you sure?", regular backups and restoring from a backup; we do not take — banks, sync, budgets, charts, several currencies: they are not in the owner's words.

## Cells
<!-- cells:start written by: node cells.mjs --tests --print; do not edit by hand -->
Measures closed: 12/12 · cells 14: done 14, built 0, stub 0, test fails 0, violation 0

| Cell | What | File | Measures | Links | Status |
|---|---|---|---|---|---|
| U1 | Server: start and serving the page | `server.js` | M-1, M-8 | U2, U3 | done |
| U2 | API: the /api/… paths | `src/api.js` | M-2, M-3, M-4, M-5, M-6, M-9, M-10, M-11 | U2.3, U2.4, U2.5, U2.6, U2.7 | done |
| U2.1 | Input validation | `src/validate.js` | M-3 | — | done |
| U2.2 | Data file | `src/store.js` | M-7, M-10 | U2.1 | done |
| U2.3 | Expenses: add, month, delete, undo | `src/expenses.js` | M-2, M-4, M-7, M-9 | U2.1, U2.2, U2.7 | done |
| U2.4 | Monthly report | `src/report.js` | M-5 | — | done |
| U2.5 | CSV export | `src/csv.js` | M-6 | — | done |
| U2.6 | Backups and restore | `src/backups.js` | M-10, M-11 | U2.2 | done |
| U2.7 | Categories: starter and frequent | `src/categories.js` | M-2 | — | done |
| U3 | Page: screen 1 and screen 2 | `public/index.html` | M-1, M-6, M-10, M-12 | U3.1, U3.2 | done |
| U3.1 | Look: black background, amber, narrow window | `public/style.css` | M-12 | — | done |
| U3.2 | Page behaviour | `public/app.js` | M-1, M-2, M-3, M-4, M-5, M-6, M-9, M-10, M-11 | U3.3, U3.4 | done |
| U3.3 | HTML pieces: list, report, frequent, footer, toast | `public/view.js` | M-4, M-5, M-9, M-11 | U3.4 | done |
| U3.4 | Formats: rubles, dates, month | `public/format.js` | M-4, M-5 | — | done |
<!-- cells:end -->

## Entry point and commands
- start: `node server.js` → `http://localhost:3000` (the port is changed with the PORT variable, the data folder with EXPENSES_DATA)
- tests: `npm test` or `node --test "test/*.test.mjs"`
- check the cells: `node ../../cells.mjs . --tests`
- acceptance: `node ../../cells.mjs . --strict`

## Traps
What is easy to break and is not visible from the file name. Add to this after every mistake found.
- `node --test test/` fails in Node 24 (Cannot find module … test): it does not accept a folder. Run tests by a mask `node --test "test/*.test.mjs"` (that is what `npm test` does).
- A class with `display: flex/grid` (the toast, the rows) overrides the `hidden` attribute: in `public/style.css` the rule `[hidden] { display: none !important; }` — do not remove it, otherwise a hidden toast and screen 2 are visible.
- The server answers 403 to a foreign Host/Origin: open the page by `localhost` or `127.0.0.1`, not by the computer's name and not by an address on the network.
- The height calculation from the CSS does not see what sticks out sideways: check the look on the live page — `test/window.mjs` (Edge/Chrome without a window, over DevTools). Set the width by substituting the size (`resize`), not `--window-size=375,667`: the browser does not allow a window narrower than about 500 px (Edge 496, Chrome 504), a screenshot of such a window is a cut-off page 500 wide.
- A long word without spaces (a category up to 40 characters) pushes flex/grid apart: the text column has `min-width: 0` and `overflow-wrap: anywhere`.
