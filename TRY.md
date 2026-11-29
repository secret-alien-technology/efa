# TRY: compare it yourself

Do not take our word for it. This is a protocol for comparing building with cells against building without them, with your own agent and your own product idea. It needs no special tools: an AI coding agent, a stopwatch, and a notebook.

## What you compare

Two ways of building the same small product with the same agent and model:
- **Plain:** you describe the product and let the agent work its usual way.
- **Cells:** you copy this repo into the project as `efa/`, add `template/AGENTS.md` and `template/NOW.md`, and start with `template/FIRST-PROMPT.md`.

## 1. Prepare

1. Pick a small product that you can check by hand in ten minutes: 3–6 screens or commands, something with data that must survive a restart.
2. Write the owner's description once, in plain words, in a text file. Use **the same text** for both runs.
3. Write 5–10 acceptance checks for yourself, in the form "I open, I do, I see". Keep them private. Do not show them to the agent in either run.
4. Write down a second, later wish: one change the owner will ask for after the first version, such as "add a category filter". You will use it in step 3.

## 2. Run

For each run:
- start in an empty folder, with a fresh agent session, the same model and the same settings;
- answer the agent's questions the same way in both runs. Keep a short list of your answers and reuse it;
- let the agent work until it says it is done.

Then repeat both runs at least three times, or more if you can. One run proves nothing: agents vary a lot from run to run.

## 3. Measure

For each run, write down:

| What | How |
|---|---|
| **False "done"** | The agent said "done", and at least one of your private checks fails. Count yes or no. |
| **Checks passed** | How many of your 5–10 private checks pass when you try them by hand. |
| **Corrections at acceptance** | How many things you had to send back before you would accept the product. |
| **Effort** | Agent actions (tool calls) or tokens, if your agent shows them. Also the wall-clock time. |
| **Second wish** | Give the later wish in a new session. Did the change break any check that passed before? |

In the cells runs, also note whether `cells.mjs --strict` agreed with your hand checks. When it said a measure was closed, did your check for it pass?

## 4. Read the results honestly

- Compare medians, not the best run.
- With 3 runs per side, only a large and consistent difference means anything. Say "we could not tell" when you cannot.
- Expect cells to cost more effort on a small product. The question is what you get for it.
- Report the model, the agent, the product and the number of runs with every number.

## What we have seen so far

These are early numbers from small internal runs: one product, one author, one model. They are the very first tests, not proof. Whether EFA is worth its cost can only be settled by more people running the protocol above on their own products, agents and models. That is a large part of why it is open.

- **The gate "Is this it?"** In 3 runs with the gate and 3 without, on one product with a simulated owner, the gate cut the owner's corrections at acceptance from a median of 4 to 0, at a cost of 43.7% more agent actions. Verdict: promising, not settled.
- **The checker.** On one test project with 20 planted structural lies (a link only on paper, a measure no cell closes, a missing test, and so on), an earlier version of the checker, run without tests, caught 19. The one it missed, measures read from outside U0, is fixed in this version. It caught none of 6 semantic lies, where the code does something other than its header says. Catching those is the job of tests and of the owner. It raised no false alarms on 5 clean cases.
- **Cost.** On a 14-file project, cells cost 37.5% more agent actions than plain work, for the same accuracy.
- **Tests and looks.** Cell tests caught 3 of 10 visual breakages. Looking at the screen is still the owner's job.

If your numbers differ from ours, we would like to know: open an issue with the "Results of a run" template.
