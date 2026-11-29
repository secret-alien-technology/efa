// Tests for cells.mjs. Each test builds a small project in a temp folder and checks it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check, exitCode, parseHeader, stripComments, u0Section, measuresOf, tableBlock, writeTable, report, graph, STATUS } from '../cells.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cells.mjs');

const U0 = `# Demo

## U0 Demo
Goal: count things.
- M-1 I can add a thing
- M-2 I can see the total

## Later
- M-9 not a measure, outside U0
`;

const SERVER = `/* @cell U1 Server
 * why:   M-1 M-2 the entry point
 * links: U2
 * test:  test/u1.test.mjs
 */
import { add } from './store.mjs';
export const run = () => add(1);
`;

const STORE = `/* @cell U2 Store
 * why:  M-1 keeps the count
 * test: test/u2.test.mjs
 */
export const add = (x) => x + 1;
`;

const T1 = `import test from 'node:test';
import assert from 'node:assert';
import { run } from '../server.mjs';
test('u1', () => assert.equal(run(), 2));
`;

const T2 = `import test from 'node:test';
import assert from 'node:assert';
import { add } from '../store.mjs';
test('u2', () => assert.equal(add(2), 3));
`;

function project(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cells-'));
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(root, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  return root;
}

const good = (extra = {}) => project({ 'AGENTS.md': U0, 'server.mjs': SERVER, 'store.mjs': STORE, 'test/u1.test.mjs': T1, 'test/u2.test.mjs': T2, ...extra });
const kinds = (r) => r.violations.map((v) => v.kind).sort();

test('header: block comment with fields and a continued line', () => {
  const c = parseHeader(`/* @cell U3.1 Save an expense\n * why: M-2 I add\n *   an expense\n * links: U2, U4\n * test: test/a.test.mjs\n */\ncode`);
  assert.equal(c.id, 'U3.1');
  assert.equal(c.name, 'Save an expense');
  assert.equal(c.why, 'M-2 I add an expense');
  assert.equal(c.links, 'U2, U4');
  assert.equal(c.test, 'test/a.test.mjs');
});

test('header: line comments, HTML and Python', () => {
  assert.equal(parseHeader('// @cell A1 One\n// why: M-1 x\nconst a = 1;').why, 'M-1 x');
  assert.equal(parseHeader('<!-- @cell H1 Page\n  why: M-3 page\n-->\n<p>').why, 'M-3 page');
  assert.equal(parseHeader('"""@cell P1 Py\nwhy: M-4 py\n"""\nx = 1').why, 'M-4 py');
  assert.equal(parseHeader('# @cell P2 Py2\n# why: M-5 py\nx = 1').why, 'M-5 py');
  assert.equal(parseHeader('const a = 1;'), null);
});

test('header: lines after the comment closes are not fields', () => {
  const c = parseHeader('// @cell A1 One\n// why: M-1 x\nconst test = "why: no";');
  assert.equal(c.test, '');
});

test('comments are stripped, strings and regex literals stay', () => {
  const s = stripComments(`// see 'store.mjs'\n/* 'app.js' */\nconst re = /['"]/; const u = 'index.html'; // tail\nconst d = a / b / c;`, '.mjs');
  assert.ok(!s.includes('store.mjs'));
  assert.ok(!s.includes('app.js'));
  assert.ok(s.includes("'index.html'"));
  assert.ok(s.includes(`/['"]/`));
  assert.ok(s.includes('a / b / c'));
  assert.ok(!stripComments('<!-- <script src="x.js"> -->', '.html').includes('x.js'));
  assert.ok(!stripComments('# import store\nx = 1', '.py').includes('store'));
});

test('U0 section ends at the next heading of the same level; measures only from it', () => {
  const s = u0Section(U0);
  assert.deepEqual(measuresOf(s), ['M-1', 'M-2']);
  assert.deepEqual(measuresOf(u0Section('## U0 X\n* M-1 a\n1. M-2 b\n| M-3 | c |\n### sub\n- M-4 d\n## Next\n- M-5')), ['M-1', 'M-2', 'M-3', 'M-4']);
  assert.equal(u0Section('# nothing here'), null);
});

test('setup: no U0 → exit 2', () => {
  const r = check(project({ 'AGENTS.md': '# Hi\n- M-1 x\n', 'a.mjs': 'x' }));
  assert.match(r.setupError, /no U0/);
  assert.equal(exitCode(r), 2);
});

test('setup: U0 outside AGENTS.md does not count → exit 2', () => {
  const r = check(project({ 'README.md': U0 }));
  assert.match(r.setupError, /no U0/);
  assert.equal(exitCode(r), 2);
});

test('setup: U0 without measures → exit 2; AGENTS.md works', () => {
  assert.equal(exitCode(check(project({ 'AGENTS.md': '## U0 Empty\nnothing\n' }))), 2);
  const r = check(project({ 'AGENTS.md': U0 }));
  assert.equal(r.u0File, 'AGENTS.md');
  assert.equal(r.noCode, true);
  assert.equal(exitCode(r), 0);
});

test('setup: broken cells.json → exit 2', () => {
  assert.equal(exitCode(check(good({ 'cells.json': '{oops' }))), 2);
});

test('clean project without --tests: no violations, but no measure is closed', () => {
  const r = check(good());
  assert.deepEqual(r.violations, []);
  assert.equal(exitCode(r), 0);
  assert.ok(r.cells.every((c) => c.status === STATUS.built));
  assert.ok(r.measures.every((m) => !m.closed));
  assert.match(report(r), /Tests not run — measures are not verified/);
});

test('clean project with --tests: cells done, measures closed', () => {
  const r = check(good(), { tests: true });
  assert.deepEqual(r.violations, []);
  assert.deepEqual(r.cells.map((c) => c.status), [STATUS.done, STATUS.done]);
  assert.deepEqual(r.measures.map((m) => m.closed), [true, true]);
  assert.equal(exitCode(r), 0);
});

test('a failing test: status "test fails", measure stays open, exit 1', () => {
  const r = check(good({ 'test/u2.test.mjs': T2.replace('3));', '4));') }), { tests: true });
  assert.equal(r.cells.find((c) => c.id === 'U2').status, STATUS.fails);
  assert.equal(r.measures.find((m) => m.id === 'M-1').closed, false);
  assert.equal(r.failing.length, 1);
  assert.equal(exitCode(r), 1);
});

test('hidden link: code imports a cell the header does not name', () => {
  const r = check(good({ 'server.mjs': SERVER.replace(' * links: U2\n', '') }));
  assert.deepEqual(kinds(r), ['hidden-link']);
  assert.equal(exitCode(r), 1);
});

test('link on paper: header names a cell the code never uses', () => {
  const r = check(good({ 'server.mjs': SERVER.replace("import { add } from './store.mjs';\nexport const run = () => add(1);", "export const run = () => 2;") }));
  assert.ok(kinds(r).includes('paper-link'));
  assert.ok(kinds(r).includes('unreachable'));
});

test('a file name in a comment is not a link', () => {
  const s = SERVER.replace(' * links: U2\n', '').replace("import { add } from './store.mjs';", "// we used to import './store.mjs'\nconst add = (x) => x + 1;");
  const r = check(good({ 'server.mjs': s }));
  assert.ok(!kinds(r).includes('hidden-link'));
  assert.ok(kinds(r).includes('unreachable'));
});

test('a project file name in a string is a link (a server serving a page)', () => {
  const page = '<!-- @cell H1 Page\n  why: M-2 the page\n-->\n<p>hi</p>\n';
  const s = SERVER.replace(' * links: U2', ' * links: U2, H1').replace('export const run', "export const PAGE = 'index.html';\nexport const run");
  const r = check(good({ 'server.mjs': s, 'index.html': page }));
  assert.deepEqual(r.violations, []);
  assert.equal(r.cells.find((c) => c.id === 'H1').status, STATUS.built);
});

test('unknown link, duplicate id, empty why, measure outside U0, open measure, missing test', () => {
  const r = check(good({
    'server.mjs': SERVER.replace('links: U2', 'links: U2, U7'),
    'store.mjs': STORE.replace('why:  M-1 keeps the count', 'why:  M-9 keeps the count').replace('test/u2.test.mjs', 'test/none.test.mjs'),
    'zdup.mjs': '/* @cell U2 Again\n * why:\n */\n',
    'extra.mjs': '/* @cell U5 Extra\n * why:\n * test: test/u1.test.mjs\n */\n',
  }));
  const k = kinds(r);
  for (const x of ['link', 'duplicate', 'why', 'measure', 'test', 'unreachable']) assert.ok(k.includes(x), x);
  assert.ok(r.violations.some((v) => /M-9 is not in U0/.test(v.text)));
  assert.ok(!r.violations.some((v) => /M-1 is not closed/.test(v.text)), 'M-1 is still claimed by U1');
  assert.ok(r.violations.some((v) => /not found: test\/none\.test\.mjs/.test(v.text)));
});

test('a measure claimed by no cell is a violation', () => {
  const r = check(good({ 'AGENTS.md': U0.replace('- M-2 I can see the total', '- M-2 I can see the total\n- M-3 export') }));
  assert.ok(r.violations.some((v) => /M-3 is not closed by any cell/.test(v.text)));
});

test('a file without a header is a violation; test folders and dotfiles are skipped', () => {
  const r = check(good({ 'loose.mjs': 'export const x = 1;', 'tests/helper.mjs': 'x', '.hidden/a.mjs': 'x', 'node_modules/p/i.js': 'x' }));
  assert.deepEqual(r.violations.map((v) => v.file), ['loose.mjs']);
});

test('STUB marks a stub; the next cell points at it', () => {
  const r = check(good({ 'store.mjs': STORE.replace('x + 1', 'x + 1; // STUB') }), { tests: true });
  const u2 = r.cells.find((c) => c.id === 'U2');
  assert.equal(u2.status, STATUS.stub);
  assert.equal(r.next.id, 'U2');
  assert.equal(r.measures.find((m) => m.id === 'M-1').closed, false);
});

test('an HTML cell may have no test but cannot close a measure on its own', () => {
  const page = '<!-- @cell H1 Page\n  why: M-3 the page\n-->\n<p>hi</p>\n';
  const r = check(good({
    'AGENTS.md': U0.replace('- M-2 I can see the total', '- M-2 I can see the total\n- M-3 a page'),
    'server.mjs': SERVER.replace(' * links: U2', ' * links: U2, H1').replace('export const run', "export const PAGE = 'index.html';\nexport const run"),
    'index.html': page,
  }), { tests: true });
  assert.deepEqual(r.violations, []);
  assert.equal(r.measures.find((m) => m.id === 'M-3').closed, false);
});

test('entry from cells.json; an entry that does not exist is a violation', () => {
  assert.ok(kinds(check(good({ 'cells.json': '{"entry": ["nope.mjs"]}' }))).includes('no-entry'));
  const r = check(good({ 'cells.json': '{"entry": ["store.mjs"]}' }));
  assert.ok(r.violations.some((v) => v.cell === 'U1' && v.kind === 'unreachable'));
});

test('Python: relative and plain imports are links', () => {
  const r = check(project({
    'AGENTS.md': U0,
    'main.py': '"""@cell P1 Main\nwhy: M-1 M-2 entry\nlinks: P2\ntest: test/test_x.py\n"""\nfrom store import add\n',
    'store.py': '# @cell P2 Store\n# why: M-1 store\n# test: test/test_x.py\ndef add(x):\n    return x + 1\n',
    'test/test_x.py': 'def test_x():\n    assert True\n',
  }));
  assert.deepEqual(r.violations, []);
  assert.deepEqual(r.cells.find((c) => c.id === 'P1').linksActual, ['P2']);
});

test('--print writes the table between the markers, or appends a Cells section', () => {
  const root = good();
  const r = check(root, { tests: true });
  writeTable(root, 'AGENTS.md', tableBlock(r));
  let t = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(t, /## Cells\n<!-- cells:start/);
  assert.match(t, /Measures closed: 2\/2/);
  assert.match(t, /\| U1 \| Server \| `server.mjs` \| M-1, M-2 \| U2 \| done \|/);
  const before = t.length;
  writeTable(root, 'AGENTS.md', tableBlock(r));
  t = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.equal(t.length, before, 'second write replaces, does not append');
});

test('graph prints mermaid edges from code links', () => {
  const g = graph(check(good()));
  assert.match(g, /^graph LR/);
  assert.match(g, /U1 --> U2/);
});

test('header: a field written twice is joined, not overwritten', () => {
  const c = parseHeader(`/* @cell U1 Page\n * why: M-1 add\n * why: M-3 errors\n * test: test/u1.test.mjs\n */`);
  assert.equal(c.why, 'M-1 add; M-3 errors');
  const root = good({ 'server.mjs': SERVER.replace(' * why:   M-1 M-2 the entry point', ' * why:   M-1 the entry point\n * why:   M-2 too') });
  const run = spawnSync(process.execPath, [CLI, root, '--tests'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /Measures closed: 2\/2/);
});

test('a copy of EFA inside the project (efa/) is skipped', () => {
  const root = good({ 'efa/cells.mjs': fs.readFileSync(CLI, 'utf8'), 'efa/example/x.mjs': '/* @cell U9 Other\n * why: M-77 not ours\n */\nexport {};\n' });
  const run = spawnSync(process.execPath, [path.join(root, 'efa', 'cells.mjs'), root, '--tests'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /2 cells/);
});

test('CLI: exit codes and --json', () => {
  const ok = spawnSync(process.execPath, [CLI, good(), '--tests'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /Measures closed: 2\/2/);
  const bad = spawnSync(process.execPath, [CLI, good({ 'loose.mjs': 'x' })], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  const broken = spawnSync(process.execPath, [CLI, project({ 'AGENTS.md': '# no' })], { encoding: 'utf8' });
  assert.equal(broken.status, 2);
  const j = spawnSync(process.execPath, [CLI, good(), '--json'], { encoding: 'utf8' });
  assert.equal(JSON.parse(j.stdout).cells.length, 2);
  assert.equal(spawnSync(process.execPath, [CLI, '--nope'], { encoding: 'utf8' }).status, 2);
});
