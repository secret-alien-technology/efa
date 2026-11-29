# The cell: specification

EFA 0.6.0. This is the format that `cells.mjs` reads. If this file and the checker ever disagree, the checker is right and this file is a bug.

The whole spec of a product lives in two places:
- **U0**, the product cell: a section in `AGENTS.md`;
- **cells**: a header at the top of every code file.

There are no other spec documents.

## 1. U0, the product cell

U0 lives in `AGENTS.md` at the project root. It is the section under a heading whose text starts with `U0`, for example `## U0 Expenses`. The section runs until the next heading of the same or a higher level. Subheadings inside it belong to it.

Inside U0:
- **Goal.** One sentence, in the owner's words.
- **Measures of done.** One per list line, for example `- M-1 I add an expense in under 3 seconds`. The forms `* M-1`, `1. M-1` and a table row `| M-1 |` also work. A measure is something the owner can check: open, do, see. A line outside the U0 section is not a measure, even if it starts with `M-`.
- **Not doing.** The boundaries.
- **Owner's words, verbatim.**
- **Product-wide decisions**, each with its "why".

Measures are the only list of requirements. At least one cell must close each measure.

## 2. The cell

A cell is one code file with a header near the top, within the first 80 lines:

```js
/* @cell U2.1 Save an expense
 * why:     M-2 I add an expense in under 3 seconds
 * in:      {amount > 0, category, date}
 * out:     {id} | error AMOUNT_BAD
 * links:   U3.1
 * test:    test/u2.1.test.js
 * decided: amount kept as integer cents, so there are no rounding errors
 */
```

| Field | Required | Meaning |
|---|---|---|
| `@cell <ID> <name>` | yes | The ID is 1–3 capital letters and a number, with dots allowed: `U1`, `U2.1`, `API3`. The name is in plain words. |
| `why` | yes | The measures `M-n` this cell closes, plus a few words. Empty is a violation. |
| `in` / `out` | no | What the cell takes and what it returns, errors included. This is its contract with the cells that use it. |
| `links` | when it has any | IDs of the cells this file uses in code (see §3). |
| `test` | yes, except `.html` / `.css` | Path(s) to the test file(s), relative to the project root. |
| `decided` | no | Decisions with their "why", one per line. Mark the owner's as `owner: …` and the agent's own as `agent: …`. |

Comment styles:
- JS, TS, CSS: `/* … */`, or `//` lines;
- HTML: `<!-- … -->`;
- Python: `#` lines, or a `"""…"""` docstring.

A field may continue on the next line. A field written twice is joined, but one line is clearer: `why: M-1 add; M-3 input errors`.

While a cell is not written yet, its file contains the word `STUB`.

## 3. What counts as a link

A link is a use you can see in the code:
- JS / TS: `import … from`, `export … from`, `import()`, `require()` of a project file;
- Python: `import x`, `from x import y`, `from . import y`;
- HTML: `<script src>`, `<link href>`, `import` in an inline module;
- CSS: `@import`;
- a project file name in quotes in code, such as `'index.html'` served by a server.

These are not links:
- **Comments.** A file name mentioned in a comment or in the header is not a link.
- **Network calls**, such as `fetch('/api/expenses')`. Describe the API path in the `in` and `out` of both cells instead.

## 4. Statuses

Only the checker sets statuses. The agent never sets one.

| Status | When |
|---|---|
| `stub` | the file contains `STUB` |
| `built` | no violations, and tests were not run or the cell has no test |
| `done` | no violations, and all of the cell's tests pass. Only with `--tests` |
| `test fails` | one of the cell's tests fails |
| `violation` | the checker found a violation in this cell |

A measure is **closed** when every cell that claims it is `done`.

There are two exceptions:
- An `.html` or `.css` cell without a test does not block a measure. It cannot close one on its own, though: at least one cell with passing tests must claim the same measure.
- Without `--tests`, no measure is closed.

## 5. Violations

| Violation | Meaning |
|---|---|
| no header | a code file has no `@cell` header |
| duplicate | two files use the same ID |
| empty why | the `why` field is empty |
| measure not in U0 | `why` names a measure that is not in the U0 section |
| measure not closed | no cell names a measure from U0 in its `why` |
| no test | a JS / TS / Python cell has an empty `test` field, or a test file listed there does not exist |
| unknown link | `links` names an ID that no cell has |
| link on paper | `links` names a cell that the code never uses |
| hidden link | the code uses a cell that `links` does not name |
| unreachable | the entry point cannot reach the cell through links |
| no entry | there is no entry point, or the configured one does not exist |

Exit code 1 means: fix it before anyone says "done".

## 6. The checker

```
node cells.mjs [project-folder] [--tests] [--print] [--graph] [--json]
```

| Flag | Effect |
|---|---|
| (none) | structure only: headers, links, measures |
| `--tests` | also run each cell's tests. This is the only way a cell becomes `done` |
| `--print` | write the cell table into the U0 file between `<!-- cells:start -->` and `<!-- cells:end -->`, or append a `## Cells` section if the markers are missing |
| `--graph` | print the link graph as a mermaid diagram, to show the owner |
| `--json` | print the full report as JSON |

Exit codes:
- `0`: no violations and no failing tests;
- `1`: violations or failing tests;
- `2`: broken setup, such as no U0, U0 in both files, U0 without measures, or a broken `cells.json`.

**Code files:** `.js .mjs .cjs .jsx .ts .tsx .py .html .htm .css`.

**Skipped:**
- dotfiles and dot-folders;
- `node_modules docs screens test tests __tests__ dist build coverage __pycache__ venv`;
- the folder that holds `cells.mjs`, when it sits inside the project (such as `efa/`);
- test files (`*.test.*`, `*.spec.*`, `test_*.py`, `*_test.py`);
- `cells.mjs` itself.

**Entry point:** `entry` in `cells.json` if it is set. Otherwise `main` from `package.json`. Otherwise the first of these that exists: `server.js server.mjs index.js index.mjs main.js main.py app.py index.html app.js`.

**Tests:** `.js .mjs .cjs` tests run with `node --test`. Other kinds need a runner. Without one, the cell stays `built`.

Optional `cells.json` in the project folder:

```json
{
  "entry": ["server.js"],
  "skip": ["vendor"],
  "runners": { ".py": "python -m pytest -q {test}" }
}
```
