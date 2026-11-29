# EFA 0.6.0

*Especially for Alexander.*

**Specs that live in the code, so an AI agent cannot claim "done" on paper.**

> This is a minimal version of EFA, cut out of the main technology specifically for open access. It keeps only the core: the spec lives in the code, and one script checks it.

When an AI agent builds software, the spec usually lives in a separate document. The agent drifts from it, and it reports "done" while half the requirements were never checked. EFA keeps the spec in two places the agent has to touch anyway:

- **U0**, a short section in `AGENTS.md`, the instructions file that most coding agents read. It holds the owner's goal and a numbered list of **measures of done**, each one something the owner can check: "I open, I do, I see".
- **A header on every code file.** It says which measures the file closes, what goes in and out, which other files it uses, and where its test is.

```js
/* @cell U2.4 Monthly report
 * why:     M-5 the sum for each category, largest first, and a total
 * in:      buildReport(expenses), an array of {amount (kopecks), category}
 * out:     {rows: [{category, amount}], total}
 * links:   —
 * test:    test/u2.4.test.mjs
 * decided: agent: the total is counted over the expenses, not over the rows
 */
```

A script, `cells.mjs`, reads both. It checks that every measure is closed by a cell, that every link in a header is a real import and every import is in a header, that every test exists and passes (a file of todo tests does not count). **The script sets the statuses, never the agent.** If the script says no, nobody says "done".

That is the whole idea: one file per cell, one header per file, one script. Node 18 or newer (tested on Node 24), no dependencies, MIT.

## Try it

### 1. See it work (1 minute)

```
git clone https://github.com/secret-alien-technology/efa
cd efa
node cells.mjs example/expenses --tests
```

`example/expenses` is a small expense tracker that an AI agent built with this method, up to the acceptance step: a Node server, a browser page, 12 measures, 14 cells. The owner's part (answering questions, saying "yes" at the gates) was played by a second AI agent. The checker prints a short summary: violations, failing tests, which measures are closed, and the next cell to work on. Add `--json` to see every cell's status, or `--graph` for a Mermaid diagram of the links (GitHub shows Mermaid in Markdown). Run it with `--strict` instead of `--tests`, and it becomes the acceptance check: exit 1 until every measure is closed and every cell is `done`.

### 2. Break it (2 minutes)

Make the code lie, and watch the checker catch it. Each time, run the command from step 1 again.

- In `example/expenses/src/report.js`, change `total += e.amount;` to `total += 1;`. The checker prints the failing tests: the report's own, and the test of the API that uses it. Every measure those cells close is open again, and the checker exits 1.
- Undo that. Now, on the `why:` line of the same file, change `M-5` to `M-13`. The checker reports a measure that is not in U0, and exits 1.
- Undo that. In `example/expenses/src/api.js`, remove `U2.4, ` from the `links:` line. The code still imports the report, so the checker reports a hidden link. Until it is fixed, the API cell is a violation and its measures do not count as closed.
- Undo that too (`git checkout example`).

### 3. Build your own small product (an evening)

1. Make a new folder for your product. Copy this repo into it as `efa/`, without its `.git` folder. The checker skips its own folder.
2. Copy `efa/template/AGENTS.md` to the folder's root, and `efa/template/NOW.md` to `docs/NOW.md` (make the `docs` folder first). If your agent reads its instructions from a different file, put one line there: `Read AGENTS.md.`
3. Open your AI agent in that folder. Send it `efa/template/FIRST-PROMPT.md`, with your product described in your own words.

The agent follows `METHOD.md`, in four steps:
1. **The gate "Is this it?"** The agent writes U0 and one frame per screen, asks you at most 5 questions, and stops until you say "yes".
2. **The skeleton.** Every cell file appears with its header and a `STUB` body, and the checker exits 0.
3. **Blocks of 1–3 cells.** For each cell: the test first, then the code, then the checker. After each block you can see, the agent stops for your "yes".
4. **Acceptance.** `node efa/cells.mjs --strict` exits 0: every measure is closed, every cell is `done`. Then you check it by hand.

Between sessions the agent keeps `docs/NOW.md`, 30 lines at most: where it is, what you said, what comes next.

Start small: 3–6 screens, one person's tool. Work up from there.

### 4. Grow it

When the product gets bigger: [GROW.md](GROW.md).

### 5. Compare it yourself

A protocol to run the same product with and without cells, and measure the difference: [TRY.md](TRY.md). It also lists the early numbers we have, with their caveats. They come from the very first tests on one product. Whether the method is worth its cost is for wider testing to decide, and your runs are part of that.

## How it helps you build something complex

A complex product is mostly many simple parts plus the agreements between them. EFA makes those agreements explicit and checkable, so they survive many agent sessions:

- **The owner's intent stays fixed.** The measures in U0 are the only list of requirements. When the owner changes their mind, U0 and the headers change first, then the code.
- **The contracts sit next to the code.** Before editing a cell, the agent reads its header and the headers of the cells it links to. That is much shorter than the code, and it is what the agent needs to know.
- **The map cannot rot.** The checker compares the headers with the real imports on every run. A link on paper, a hidden dependency or an orphan file is a violation, not a stale diagram.
- **"Done" means something.** A measure is closed only when every cell that claims it passes its tests. The agent cannot mark it closed by itself.
- **Decisions stay where they apply.** The "why" of each choice sits in the `decided` field of the cell it concerns, marked as the owner's or the agent's.

What it does not do: the checker sees structure, not meaning. It cannot tell that code does something other than its header says, and a test that checks nothing still passes. That is what real tests and the owner's own hands are for: the last step is always yours. And on a small project, the extra structure costs more agent effort. See [TRY.md](TRY.md).

## What is in this repo

| File | What |
|---|---|
| [cells.mjs](cells.mjs) | the checker, one file |
| [CELL.md](CELL.md) | the exact format: U0, the header, links, statuses, violations |
| [METHOD.md](METHOD.md) | the method, written for the AI agent |
| [GROW.md](GROW.md) | growing a product with cells |
| [TRY.md](TRY.md) | comparing with and without cells, and our early numbers |
| [template/](template) | `AGENTS.md`, `NOW.md` and the first prompt for a new project |
| [example/expenses](example/expenses) | an example product built with the method |
| [test/](test) | tests of the checker: `npm test` |
| [.github/ISSUE_TEMPLATE](.github/ISSUE_TEMPLATE) | the template for reporting the results of your run |

## Status

EFA 0.6.0 is a minimal version, cut out of the main technology specifically for open access. It is an idea to test, not a proven method, and the format may still change.

The most useful thing you can send is the result of your own run, good or bad. Open an issue with the "Results of a run" template. It asks for the same things as [TRY.md](TRY.md).

## License

MIT. See [LICENSE](LICENSE).
