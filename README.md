> [!NOTE]
> Why this is published: to test this approach and to challenge its effectiveness.

# EFA 0.6.0

*Especially for Alexander - EFA*

A minimal version: about 0.1% of the main technology, cut out of it specifically for open access.

[![tests](https://github.com/secret-alien-technology/efa/actions/workflows/test.yml/badge.svg)](https://github.com/secret-alien-technology/efa/actions/workflows/test.yml) ![license: MIT](https://img.shields.io/badge/license-MIT-blue) ![node 18+](https://img.shields.io/badge/node-18%2B-blue) ![dependencies: none](https://img.shields.io/badge/dependencies-none-blue)

**Two methods that keep an AI agent from claiming "done" on paper.**

- **Reverse screens.** The product is built backward from its final screens. Before any code is written, the owner sees one frame per screen and says "yes". Each measure of done is a path on those screens, "I open, I press, I see", and acceptance walks the same path.
- **Cell spec.** The spec lives in the code. A short header on every file says which measures it closes, what goes in and out, what it uses, and where its test is. One script checks the headers against the real imports and runs the tests. The script sets the statuses, never the agent.

The screens fix what "done" means. The checker will not say "done" until every measure is closed by cells whose tests pass.

Swap a cell's tests for todo stubs and say "done". The checker disagrees:

```
$ node cells.mjs example/expenses --tests        # the example as shipped
cells: 14 cells, U0 in AGENTS.md, entry: server.js, tests run
No structural violations.
Measures closed: 12/12

$ node cells.mjs example/expenses --tests        # the report's tests replaced with two test.todo
cells: 14 cells, U0 in AGENTS.md, entry: server.js, tests run
No structural violations.
TEST FAILS test/u2.4.test.mjs: no real passing test in it (only todo or skip tests, or no node:test tests at all)
Measures closed: 11/12 (open: M-5)
Next: U2.4 Monthly report — test fails
```

Drop a dependency from a header while the code still uses it, and you get a `hidden link`. Break the code, and its failing tests reopen every measure they close. Try it yourself in two minutes: [Break it](#2-break-it-2-minutes).

## How it works

### Reverse screens: start from the end

When an AI agent builds from a description, the owner often sees the product for the first time at the end, and that is when the misunderstandings come out. EFA turns the order around. The first thing the agent makes is not code but the end result, on paper:

- **U0**, a short section in `AGENTS.md`, the instructions file that many coding agents read. It holds the owner's goal and a numbered list of **measures of done**, each one something the owner can check: "I open, I do, I see".
- **One frame per screen**: what is visible, which buttons there are, what happens on each press. Plain text or simple HTML. The example's frames are in [`example/expenses/screens`](example/expenses/screens).

The agent asks at most 5 questions, shows everything in one message, and stops at the gate **"Is this it?"** until the owner says "yes". Only then does the code begin. After that, every block of work the owner can see ends with a short gate of its own.

### Cell spec: the spec lives in the code

A spec in a separate document drifts: the agent stops reading it, and it reports "done" while half the requirements were never checked. So EFA puts the rest of the spec where the agent has to look anyway: **a header on every code file.** It says which measures the file closes, what goes in and out, which other files it uses, and where its test is.

The header of `example/expenses/src/report.js`, shortened:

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

A script, `cells.mjs`, reads U0 and the headers. It checks that every measure is closed by a cell, that every link in a header is a real import and every import is in a header, that every test exists and passes (a file of todo tests does not count). **The script sets the statuses, never the agent.** If the script says no, nobody says "done".

> This version keeps only the core of the main technology: the screens come first, the spec lives in the code, and one script checks it.

That is the whole idea: frames before code, one header per file, one script. The checker needs Node 18 or newer and no dependencies; its tests run on Node 18, 20, 22 and 24 on Linux, and on Node 24 on Windows and macOS. MIT.

## What you get

A complex product is mostly many simple parts plus the agreements between them. EFA makes those agreements explicit and checkable, so they survive many agent sessions.

- **"Done" that the agent cannot talk its way into.** A measure is closed only when every cell that claims it passes its own tests. A test file with only `todo` or `skip` tests does not count. `--strict` exits 1 until every measure is closed and every cell is `done`.
- **Fewer surprises at acceptance.** The owner approves the screens before any code. In our first small runs, the gate "Is this it?" cut the owner's corrections at acceptance from a median of 4 to 0, at a cost of 43.7% more agent actions. That was one product, 3 runs each way, with a simulated owner: a hint, not proof. See [TRY.md](TRY.md).
- **The owner's intent stays fixed.** The measures in U0 are the only list of requirements. When the owner changes their mind, U0 and the headers change first, then the code.
- **A map that cannot rot.** Every run compares the headers with the real imports. A link on paper, a hidden dependency or an orphan file is a violation, not a stale diagram.
- **Contracts next to the code.** Before editing a cell, the agent reads its header and the headers of the cells it links to. That is much shorter than the code, and it is what the agent needs to know.
- **Memory between sessions.** The "why" of each choice sits in the `decided` field of the cell it concerns, marked as the owner's or the agent's. Where the work stands sits in `docs/NOW.md`, 30 lines at most.
- **A check that costs nothing and gives the same answer every time.** The checker is a plain script, not a model, so it spends no tokens. It is one file of about 800 lines, with no dependencies.
- **Any agent.** It works with any coding agent that reads [`AGENTS.md`](https://agents.md). Links are read from JavaScript, TypeScript, Python, HTML and CSS. Node's built-in tests run as they are; other tests run through a command you set in `cells.json`.

## What it does not do

- **It checks structure, not meaning.** It cannot tell that code does something other than its header says. In our test, an earlier version of the checker caught 19 of 20 planted structural lies and none of 6 semantic ones ([TRY.md](TRY.md)).
- **It cannot judge a test.** It rejects a file of `todo` tests, but a real test that checks nothing still passes. Good tests are still the agent's job, and the last check is always the owner's own hands.
- **It does not look at the screen.** In our runs, cell tests caught 3 of 10 visual breakages. Looking at the product is the owner's job.
- **It costs more on a small project.** On a 14-file project, cells took 37.5% more agent actions than plain work, for the same accuracy.
- **It is early.** All these numbers come from the very first tests: one product, one author, one model.

## Try it

### 1. See it work (1 minute)

```
git clone https://github.com/secret-alien-technology/efa
cd efa
node cells.mjs example/expenses --tests
```

`example/expenses` is a small expense tracker that an AI agent built with both methods, up to the acceptance step: a Node server, a browser page, 12 measures, 14 cells. It was built on Node 24, and its tests need Node 24 (the checker itself runs on 18 or newer). If Edge or Chrome is installed, three of its tests also open the page in a headless browser; without one they are skipped. The owner's part (answering questions, saying "yes" at the gates) was played by a second AI agent. The checker prints a short summary: violations, failing tests, which measures are closed, and the next cell to work on. Add `--json` to see every cell's status, or `--graph` for a Mermaid diagram of the links (GitHub shows Mermaid in Markdown). Run it with `--strict` instead of `--tests`, and it becomes the acceptance check: exit 1 until every measure is closed and every cell is `done`.

### 2. Break it (2 minutes)

Make the code lie, and watch the checker catch it. Each time, run the command from step 1 again.

- In `example/expenses/src/report.js`, change `total += e.amount;` to `total += 1;`. The checker prints the failing tests: the report's own, and the test of the API that uses it. Every measure those cells close is open again, and the checker exits 1.
- Undo that. Now, on the `why:` line of the same file, change `M-5` to `M-13`. The checker reports a measure that is not in U0, and exits 1.
- Undo that. In `example/expenses/src/api.js`, remove `U2.4, ` from the `links:` line. The code still imports the report, so the checker reports a hidden link. Until it is fixed, the API cell is a violation and its measures do not count as closed.
- Undo that. Replace everything in `example/expenses/test/u2.4.test.mjs` with tests that test nothing:
  ```js
  import { test } from 'node:test';
  import '../src/report.js';
  test.todo('sums by category');
  test.todo('the total');
  ```
  The checker says the file has no real passing test, and M-5 is open again.
- Undo that too: `git checkout example` restores the folder, if you cloned with git.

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

## How is this different from Spec Kit or Kiro?

[Spec Kit](https://github.github.com/spec-kit/) and [Kiro](https://kiro.dev/docs/specs/) are spec-driven too. They keep the spec in separate Markdown documents (in Kiro: `requirements.md`, `design.md` and `tasks.md`), and the agent turns them into a plan, tasks and code.

EFA does a narrower job:
- **The spec is in the code.** One header per file. The agent reads it every time it opens the file, and changes it together with the code.
- **A plain script checks it, not a model.** `cells.mjs` compares the headers with the real imports and runs the tests. The same project gives the same answer every time, and no tokens are spent on it.
- **The script decides "done".** A measure closes only when every cell that claims it passes its tests.

It is one file with no dependencies, and it works with any agent that reads [`AGENTS.md`](https://agents.md). The tools do not exclude each other: you can write the U0 measures from a spec you already have.

## What is in this repo

| File | What |
|---|---|
| [cells.mjs](cells.mjs) | the checker, one file |
| [CELL.md](CELL.md) | the exact format: U0, the header, links, statuses, violations |
| [METHOD.md](METHOD.md) | both methods, written for the AI agent: screens first, then cells |
| [GROW.md](GROW.md) | growing a product with cells |
| [TRY.md](TRY.md) | comparing with and without cells, and our early numbers |
| [template/](template) | `AGENTS.md`, `NOW.md` and the first prompt for a new project |
| [example/expenses](example/expenses) | an example product built with both methods; its screen frames are in `screens/` |
| [test/](test) | tests of the checker: `npm test` |
| [.github/ISSUE_TEMPLATE](.github/ISSUE_TEMPLATE) | the template for reporting the results of your run |
| [.github/workflows/test.yml](.github/workflows/test.yml) | on every push: the checker's tests on Node 18–24, the example under `--strict` on Linux, Windows and macOS |

## Status

EFA 0.6.0 is a minimal version: about 0.1% of the main technology, cut out of it specifically for open access. It is an idea to test, not a proven method, and the format may still change.

The most useful thing you can send is the result of your own run, good or bad. Open an issue with the "Results of a run" template. It asks for the same things as [TRY.md](TRY.md).

## For investors

We are looking for an investor for a crypto exchange built on about 1% of the main technology (EFA is about 0.1% of it). Security goes into its spec from the first day and is checked, not taken on trust. Investment from $100,000; terms are discussed in person. To get in touch, open an issue with "Investor" in the title, and we will reply with a private contact.

## License

MIT. See [LICENSE](LICENSE).
