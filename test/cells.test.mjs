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
    'test/test_x.py': 'from main import add\nimport store\n\ndef test_x():\n    assert add(1) == 2\n',
  }));
  assert.deepEqual(r.violations, []);
  assert.deepEqual(r.cells.find((c) => c.id === 'P1').linksActual, ['P2']);
});

test('tests with no runner are not run: the cell stays built and a note says how to add one', () => {
  const r = check(project({
    'AGENTS.md': U0,
    'main.py': '"""@cell P1 Main\nwhy: M-1 M-2 entry\ntest: test/test_x.py\n"""\ndef add(x):\n    return x + 1\n',
    'test/test_x.py': 'from main import add\n\ndef test_x():\n    assert add(1) == 2\n',
  }), { tests: true });
  assert.equal(r.cells[0].status, STATUS.built);
  assert.ok(r.notes.some((n) => /\.py tests are not run .*"runners" in cells\.json/.test(n.text)));
  assert.ok(r.measures.every((m) => !m.closed));
});

// A test that checks nothing must not close a measure.
test('an empty test file is not a passing test: "test fails", exit 1', () => {
  // it imports the cell, so it is linked; it just checks nothing (a truly empty file is also test-unlinked)
  const r = check(good({ 'test/u2.test.mjs': "import '../store.mjs';\n" }), { tests: true });
  assert.equal(r.cells.find((c) => c.id === 'U2').status, STATUS.fails);
  assert.equal(r.measures.find((m) => m.id === 'M-1').closed, false);
  assert.equal(r.failing[0].state, 'empty');
  assert.match(report(r), /TEST FAILS test\/u2\.test\.mjs: no real passing test/);
  assert.equal(exitCode(r), 1);
});

test('a test file with only todo and skip tests is not a passing test', () => {
  const t = "import test from 'node:test';\nimport { add } from '../store.mjs';\ntest.todo('adds');\ntest.skip('later', () => add(1));\n";
  const r = check(good({ 'test/u2.test.mjs': t }), { tests: true });
  assert.equal(r.cells.find((c) => c.id === 'U2').status, STATUS.fails);
  assert.equal(exitCode(r), 1);
});

test('a stub with a todo test that touches nothing yet stays a stub, exit 0 (the METHOD skeleton)', () => {
  const r = check(good({
    'store.mjs': STORE.replace('x + 1', 'x + 1; // STUB'),
    'test/u2.test.mjs': "import test from 'node:test';\ntest.todo('adds one');\n",
  }), { tests: true });
  assert.deepEqual(r.violations, []);
  assert.deepEqual(r.failing, []);
  assert.equal(r.cells.find((c) => c.id === 'U2').status, STATUS.stub);
  assert.equal(exitCode(r), 0);
});

test('a test that never touches its cell file is a violation', () => {
  const t = "import test from 'node:test';\nimport assert from 'node:assert';\ntest('u2', () => assert.equal(1 + 2, 3));\n";
  const r = check(good({ 'test/u2.test.mjs': t }));
  assert.deepEqual(kinds(r), ['test-unlinked']);
  assert.equal(r.violations[0].cell, 'U2');
  // through a file the test uses does not count: u1's test imports server.mjs, which imports store.mjs
  const r2 = check(good({ 'store.mjs': STORE.replace('test/u2.test.mjs', 'test/u1.test.mjs') }));
  assert.deepEqual(kinds(r2), ['test-unlinked']);
  assert.equal(r2.violations[0].cell, 'U2');
  // naming the file in a string is touching it
  const r3 = check(good({ 'test/u2.test.mjs': t.replace("test('u2'", "const src = '../store.mjs';\ntest('u2'") }));
  assert.deepEqual(r3.violations, []);
});

test('an import of a file the checker skips is a violation; one skipped by cells.json is a note', () => {
  const hide = (spec) => good({ 'store.mjs': STORE.replace('export const add', `import { more } from '${spec}';\nexport const add`) });
  for (const [spec, file, why] of [
    ['./test/helper.mjs', 'test/helper.mjs', 'skips test/'],
    ['./.hidden/x.mjs', '.hidden/x.mjs', 'hidden'],
    ['./more.spec.mjs', 'more.spec.mjs', 'test file'],
    ['../outside.mjs', null, 'outside the project'],
  ]) {
    const root = hide(spec);
    const target = file ? path.join(root, file) : path.join(root, '..', 'outside.mjs');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'export const more = 1;\n');
    const r = check(root);
    assert.deepEqual(kinds(r), ['skipped-import'], spec);
    assert.equal(r.violations[0].cell, 'U2');
    assert.match(r.violations[0].text, new RegExp(why));
    if (!file) fs.rmSync(target);
  }
  // .mts and .cts files are code files now: a cell must have a header there too
  const r2 = check(good({ 'extra.mts': 'export const x = 1;\n' }));
  assert.ok(kinds(r2).includes('no-header'));
  // skipped by cells.json: the owner chose that, so a note, not a violation
  const root = hide('./vendor/lib.mjs');
  fs.mkdirSync(path.join(root, 'vendor'));
  fs.writeFileSync(path.join(root, 'vendor/lib.mjs'), 'export const more = 1;\n');
  fs.writeFileSync(path.join(root, 'cells.json'), '{"skip": ["vendor"]}');
  const r3 = check(root);
  assert.deepEqual(r3.violations, []);
  assert.ok(r3.notes.some((n) => /imports vendor\/lib\.mjs, which cells\.json skips vendor/.test(n.text)));
  assert.ok(r3.notes.some((n) => /cells\.json is in use: skip vendor\. Only the owner changes it\./.test(n.text)));
});

test('setup: cells.json of the wrong shape, unknown keys, or a runner for Node tests → exit 2', () => {
  for (const [json, why] of [
    ['[]', 'must be an object'],
    ['{"entries": ["server.mjs"]}', 'unknown key "entries"'],
    ['{"entry": 5}', '"entry" must be'],
    ['{"skip": [1]}', '"skip" must be'],
    ['{"runners": ["x"]}', '"runners" must be an object'],
    ['{"runners": {"py": "pytest {test}"}}', 'extension like'],
    ['{"runners": {".py": "pytest"}}', 'with {test}'],
    ['{"runners": {".mjs": "node -e 0 {test}"}}', 'not allowed'],
  ]) {
    const r = check(good({ 'cells.json': json }));
    assert.equal(exitCode(r), 2, json);
    assert.match(r.setupError, new RegExp(why.replace(/[{}"]/g, '\\$&')), json);
  }
  const ok = check(good({ 'cells.json': '{"entry": "server.mjs", "skip": [], "runners": {".py": "python -m pytest -q {test}"}}' }));
  assert.equal(ok.setupError, null);
  assert.deepEqual(ok.violations, []);
});

test('a cell id that is not an id, or U0, is a violation', () => {
  for (const id of ['foo', 'u2', 'ABCD1', 'U0']) {
    const r = check(good({ 'store.mjs': STORE.replace('@cell U2 Store', `@cell ${id} Store`).replace('links: U2', 'links:') }));
    assert.ok(kinds(r).includes('bad-id'), id);
  }
});

test('U0 in AGENTS.md: a heading or measure inside a fenced block does not count', () => {
  const md = '# Demo\n\n```md\n## U0 Example\n- M-7 example only\n```\n\n## U0 Demo\n- M-1 I can add a thing\n```\n- M-8 inside a fence\n## Not a heading\n```\n- M-2 I can see the total\n\n## Later\n';
  assert.deepEqual(measuresOf(u0Section(md)), ['M-1', 'M-2']);
});

test('a bare file name links only when it is unique; otherwise the path must be written', () => {
  const page = (file, cell) => `<!-- @cell ${cell} Page\n why: M-1 page\n -->\n<p>${cell}</p>\n`;
  const srv = (str) => SERVER.replace("import { add } from './store.mjs';", `import { add } from './store.mjs';\nconst page = '${str}';`).replace('links: U2', 'links: U2 U3');
  const two = { 'a/index.html': page('a', 'U3'), 'b/index.html': page('b', 'U4') };
  const r = check(good({ ...two, 'server.mjs': srv('index.html') }));
  assert.deepEqual(r.cells.find((c) => c.id === 'U1').linksActual, ['U2']);
  const r2 = check(good({ ...two, 'server.mjs': srv('/a/index.html') }));
  assert.deepEqual(r2.cells.find((c) => c.id === 'U1').linksActual, ['U2', 'U3']);
  // A file in the same folder is named as './name', even when the bare name is not unique.
  const three = { ...two, 'index.html': page('root', 'U5') };
  const r3 = check(good({ ...three, 'server.mjs': srv('./index.html').replace('links: U2 U3', 'links: U2 U5') }));
  assert.deepEqual(r3.cells.find((c) => c.id === 'U1').linksActual, ['U2', 'U5']);
  assert.ok(!kinds(r3).includes('paper-link'));
});

test('TypeScript import names: ./store.mjs finds store.mts, ./a.js finds a.ts', () => {
  const r = check(project({ 'AGENTS.md': U0, 'server.mjs': SERVER, 'store.mts': STORE, 'test/u1.test.mjs': T1, 'test/u2.test.mjs': T2 }));
  assert.deepEqual(kinds(r), []);
  assert.deepEqual(r.cells.find((c) => c.id === 'U1').linksActual, ['U2']);
  const srv = SERVER.replace("'./store.mjs'", "'./lib/store.js'");
  const t2 = T2.replace("'../store.mjs'", "'../lib/store.js'");
  const r2 = check(project({ 'AGENTS.md': U0, 'server.mjs': srv, 'lib/store.ts': STORE, 'test/u1.test.mjs': T1, 'test/u2.test.mjs': t2 }));
  assert.deepEqual(kinds(r2), []);
});

test('a failure names the test, the message, expected and actual, and the place', () => {
  const t = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../store.mjs';\ntest('adds two', () => {\n  assert.equal(add(2), 4);\n});\n";
  const r = check(good({ 'test/u2.test.mjs': t }), { tests: true });
  const out = report(r);
  assert.match(out, /TEST FAILS test\/u2\.test\.mjs:/);
  assert.match(out, /not ok: adds two/);
  assert.match(out, /expected: 4/);
  assert.match(out, /actual: {3}3/);
  assert.match(out, /at test\/u2\.test\.mjs:4:1/);
});

test('a test file that crashes at load shows the error', () => {
  const r = check(good({ 'test/u2.test.mjs': "import { add } from '../store.mjs';\nconst = 1;\n" }), { tests: true });
  assert.equal(r.failing[0].state, 'fail');
  assert.match(report(r), /SyntaxError/);
});

test('--strict: exit 1 while a measure is open or a cell is a stub; exit 0 when all is done', () => {
  const stub = spawnSync(process.execPath, [CLI, good({ 'store.mjs': STORE.replace('x + 1', 'x + 1; // STUB') }), '--strict'], { encoding: 'utf8' });
  assert.equal(stub.status, 1, stub.stdout);
  assert.match(stub.stdout, /STRICT: not accepted — open measures: M-1; cells not done: U2 \(stub\)/);
  const page = '<!-- @cell H1 Page\n  why: M-3 the page\n-->\n<p>hi</p>\n';
  const html = spawnSync(process.execPath, [CLI, good({
    'AGENTS.md': U0.replace('- M-2 I can see the total', '- M-2 I can see the total\n- M-3 a page'),
    'server.mjs': SERVER.replace(' * links: U2', ' * links: U2, H1').replace('export const run', "export const PAGE = 'index.html';\nexport const run"),
    'index.html': page,
  }), '--strict'], { encoding: 'utf8' });
  assert.equal(html.status, 1, html.stdout);
  assert.match(html.stdout, /open measures: M-3/);
  const ok = spawnSync(process.execPath, [CLI, good(), '--strict'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stdout);
  assert.match(ok.stdout, /STRICT: accepted/);
  const none = spawnSync(process.execPath, [CLI, project({ 'AGENTS.md': U0 }), '--strict'], { encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stdout, /no code yet[\s\S]*METHOD\.md, step 2/);
});

test('a code file outside any cell keeps every measure open', () => {
  const r = check(good({ 'loose.mjs': 'export const x = 1;' }), { tests: true });
  assert.deepEqual(r.cells.map((c) => c.status), [STATUS.done, STATUS.done]);
  assert.ok(r.measures.every((m) => !m.closed));
  assert.match(r.blocked, /1 violation outside any cell \(no-header\)/);
  assert.match(report(r), /Measures closed: 0\/2[\s\S]*No measure counts as closed/);
  assert.match(tableBlock(r), /No measure counts as closed/);
});

test('setup: a folder that does not exist, or a file instead of a folder → exit 2 with the reason', () => {
  const root = good();
  const gone = check(path.join(root, 'nope'));
  assert.match(gone.setupError, /^folder not found: /);
  assert.equal(exitCode(gone), 2);
  const file = check(path.join(root, 'server.mjs'));
  assert.match(file.setupError, /^not a folder: .*AGENTS\.md/);
  assert.equal(exitCode(file), 2);
});

test('--print runs the tests before it writes the table', () => {
  const root = good();
  const run = spawnSync(process.execPath, [CLI, root, '--print'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const t = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(t, /Measures closed: 2\/2 ·/);
  assert.ok(!t.includes('tests not run'));
});

test('a "status:" line in a header is ignored, and a note says so', () => {
  const c = parseHeader('/* @cell U1 One\n * why: M-1 x\n * status: done\n *   still the status line\n * test: test/a.test.mjs\n */');
  assert.equal(c.why, 'M-1 x');
  assert.equal(c.statusLine, 'status');
  const r = check(good({ 'store.mjs': STORE.replace(' * test:', ' * status: done\n * test:') }));
  assert.deepEqual(r.violations, []);
  assert.ok(r.notes.some((n) => n.cell === 'U2' && /only the checker sets statuses/.test(n.text)));
});

test('a duplicate id is one violation, not a cascade', () => {
  const r = check(good({ 'zdup.mjs': '/* @cell U2 Again\n * why: M-1 copy\n * test: test/u2.test.mjs\n */\nexport const y = 1;\n' }));
  assert.deepEqual(kinds(r).filter((k) => k !== 'unreachable'), ['duplicate']);
});

test('readTap: counts only real passing tests; names failures by their path', async () => {
  const { readTap } = await import('../cells.mjs');
  const src = [
    "import test, { describe, it } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "describe('s', () => {",
    "  it('a', () => {});",
    "  it.todo('b');",
    "  describe('in', () => { it('c', () => { assert.equal(1, 2); }); });",
    '});',
    "test('top # hash \\\\ slash', () => {});",
    "test.skip('sk', () => {});",
    "test.todo('td fails', () => { throw new Error('nope'); });",
    "describe('empty', () => {});",
    "test('parent', async (t) => { await t.test('child', () => {}); });",
  ].join('\n');
  const root = project({ 'test/n.test.mjs': src, 'test/e.test.mjs': '' });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // inside node --test a child would answer in the runner's own protocol, not TAP
  const tap = (f) => spawnSync(process.execPath, ['--test', '--test-reporter=tap', f], { cwd: root, encoding: 'utf8', env }).stdout;
  const n = readTap(tap('test/n.test.mjs'), 'test/n.test.mjs');
  assert.deepEqual(n.real, ['s > a', 'top # hash \\ slash', 'parent > child']);
  assert.deepEqual(n.failures.map((f) => f.name), ['s > in > c']);
  assert.match(n.failures[0].error, /Expected values to be strictly equal/);
  assert.equal(n.failures[0].expected, '2');
  assert.equal(n.failures[0].actual, '1');
  const e = readTap(tap('test/e.test.mjs'), 'test/e.test.mjs');
  assert.deepEqual(e.real, [], 'the stand-in test Node makes for an empty file does not count');
  assert.equal(readTap('plain output, not TAP'), null);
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

test('--print leaves markers inside a fenced example alone', () => {
  const example = '\n```md\n<!-- cells:start -->\nexample table\n<!-- cells:end -->\n```\n';
  const root = good({ 'AGENTS.md': U0 + example });
  const r = check(root, { tests: true });
  writeTable(root, 'AGENTS.md', tableBlock(r));
  const t = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.ok(t.includes(example), 'the example is untouched');
  assert.match(t, /## Cells\n<!-- cells:start/);
  assert.match(t, /Measures closed: 2\/2/);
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
  assert.equal(JSON.parse(j.stdout).graph, undefined);
  const jg = spawnSync(process.execPath, [CLI, good(), '--json', '--graph'], { encoding: 'utf8' });
  assert.match(JSON.parse(jg.stdout).graph, /^graph LR\n[\s\S]*U1 --> U2/);
  assert.equal(spawnSync(process.execPath, [CLI, '--nope'], { encoding: 'utf8' }).status, 2);
  assert.match(spawnSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' }).stdout, /--strict/);
});

test('CLI: the hidden flag plays a song, stays out of the help, and works only alone', () => {
  const song = spawnSync(process.execPath, [CLI, '--alexander'], { encoding: 'utf8' });
  assert.equal(song.status, 0);
  assert.equal(song.stdout.trim(), 'Especially for Alexander: https://youtu.be/OH63DZr4T5s');
  assert.doesNotMatch(spawnSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' }).stdout, /alexander/i);
  const mixed = spawnSync(process.execPath, [CLI, good(), '--alexander'], { encoding: 'utf8' });
  assert.equal(mixed.status, 2);
  assert.doesNotMatch(mixed.stderr, /youtu/);
});
