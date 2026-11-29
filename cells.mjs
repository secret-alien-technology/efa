#!/usr/bin/env node
// cells.mjs — checks that the cell headers in your code files match the code itself.
// One file, no dependencies, Node 18+. MIT licence.
//
// A cell is a header comment at the top of a code file:
//   /* @cell U2.1 Save an expense
//    * why:     M-2 I add an expense
//    * in:      {sum > 0, category, date}
//    * out:     {id} | error SUM_BAD
//    * links:   U3.1
//    * test:    test/u2.1.test.mjs
//    * decided: amount kept as integer cents, so no rounding errors
//    */
// The measures of done (M-1, M-2 …) are read from the U0 section of AGENTS.md:
// list lines like "- M-1 …" under a heading that starts with "U0".
// A link in code is an import, require, <script src>, <link href>, CSS @import,
// or a project file name in quotes inside code. Comments never count as links.
//
// Usage: node cells.mjs [project-folder] [--tests] [--print] [--graph] [--json]
//   --tests  run each cell's tests; a cell is "done" only when its tests pass
//   --print  write the cell table into the U0 file between <!-- cells:start --> and <!-- cells:end -->
//   --graph  print the link graph as mermaid
//   --json   print the full report as JSON
// Exit code: 0 no violations and no failing tests; 1 violations or failing tests; 2 broken setup.
// Optional cells.json in the project folder:
//   {"entry": ["server.js"], "skip": ["vendor"], "runners": {".py": "python -m pytest -q {test}"}}

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CODE = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.py', '.html', '.htm', '.css'];
const JS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx'];
const MARKUP = ['.html', '.htm', '.css'];
const NODE_TESTS = ['.js', '.mjs', '.cjs'];
const SKIP = ['node_modules', 'docs', 'screens', 'test', 'tests', '__tests__', 'dist', 'build', 'coverage', '__pycache__', 'venv'];
const FIELDS = {
  why: 'why', in: 'in', input: 'in', out: 'out', output: 'out',
  links: 'links', test: 'test', tests: 'test', decided: 'decided',
};
const RE_ID = /(?<![\p{L}\d.])\p{Lu}{1,3}\d+(?:\.\d+)*(?![\p{L}\d])/gu;
const RE_MEASURE = /(?<![\p{L}\d-])M-(\d+)(?!\d)/g;
const RE_STUB = /\bSTUB\b/;
const START = '<!-- cells:start';
const END = '<!-- cells:end -->';
const SELF = fileURLToPath(import.meta.url);
const SELF_DIR = path.dirname(SELF); // a copy of EFA inside the project (efa/) is not part of the product

export const STATUS = { stub: 'stub', built: 'built', done: 'done', fails: 'test fails', violation: 'violation' };

const posix = (p) => p.split(path.sep).join('/');
const byId = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const isTestFile = (name) => /\.(test|spec)\.[^.]+$/.test(name) || /^test_.+\.py$/.test(name) || /_test\.py$/.test(name);
const sameFile = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
function read(f) { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } }

export function walk(root, skip = []) {
  const skipSet = new Set([...SKIP, ...skip]);
  const out = [];
  const go = (dir) => {
    let items;
    try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      if (it.name.startsWith('.')) continue;
      const full = path.join(dir, it.name);
      const rel = posix(path.relative(root, full));
      if (skipSet.has(rel)) continue;
      if (it.isDirectory()) { if (!skipSet.has(it.name) && !sameFile(path.resolve(full), SELF_DIR)) go(full); continue; }
      if (!it.isFile() || isTestFile(it.name) || sameFile(path.resolve(full), SELF)) continue;
      if (CODE.includes(path.extname(it.name).toLowerCase())) out.push(rel);
    }
  };
  go(root);
  return out.sort();
}

function clean(s) {
  return s
    .replace(/^\s*(?:\/\*+|\*(?!\/)|\/\/+|#+|<!--|"""|''')?\s*/, '')
    .replace(/\s*(?:\*\/|-->|"""|''')\s*$/, '')
    .trim();
}

// The header: the first line with @cell within the first 80 lines, plus the field lines after it.
export function parseHeader(text) {
  const lines = text.split(/\r?\n/).slice(0, 80);
  const i = lines.findIndex((l) => /@cell\s+\S/.test(l));
  if (i < 0) return null;
  const m = lines[i].match(/@cell\s+(\S+)\s*(.*)$/);
  const c = { id: m[1], name: clean(m[2]), why: '', in: '', out: '', links: '', test: '', decided: '' };
  const at = lines[i].indexOf('@');
  const before = lines.slice(0, i).join('\n') + '\n' + lines[i].slice(0, at);
  let close = null;
  if (before.lastIndexOf('/*') > before.lastIndexOf('*/')) close = '*/';
  else if (before.lastIndexOf('<!--') > before.lastIndexOf('-->')) close = '-->';
  else for (const q of ['"""', "'''"]) if ((before.split(q).length - 1) % 2 === 1) close = q;
  if (close && lines[i].slice(at).includes(close)) return c;
  const lineComments = !close && /^\s*(?:\/\/|#)/.test(lines[i]);
  if (!close && !lineComments) return c;
  let last = null;
  for (let j = i + 1; j < lines.length; j++) {
    const raw = lines[j];
    if (lineComments && !/^\s*(?:\/\/|#)/.test(raw)) break;
    const end = close ? raw.indexOf(close) : -1;
    const s = clean(end >= 0 ? raw.slice(0, end) : raw);
    if (s) {
      const f = s.match(/^(\p{L}+)\s*:\s*(.*)$/u);
      const key = f && FIELDS[f[1].toLowerCase()];
      if (key) {
        const v = f[2].trim(); // a field written twice is joined, not overwritten
        c[key] = c[key] && v ? c[key] + '; ' + v : c[key] || v;
        last = key;
      } else if (last) c[last] = (c[last] + ' ' + s).trim();
    }
    if (end >= 0) break;
  }
  return c;
}

// Code without comments, so a file name mentioned in a comment or in the header is not a link.
// Strings stay, because file names in strings are real references ('index.html' served by a server).
export function stripComments(text, ext) {
  ext = ext.toLowerCase();
  if (ext === '.html' || ext === '.htm') return text.replace(/<!--[\s\S]*?-->/g, ' ');
  if (ext === '.css') return text.replace(/\/\*[\s\S]*?\*\//g, ' ');
  if (ext === '.py') return text.replace(/^\s*(?:"""[\s\S]*?"""|'''[\s\S]*?''')/m, ' ').replace(/(^|\s)#.*$/gm, '$1');
  let out = '';
  let i = 0;
  let prev = '';
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    const nx = text[i + 1];
    if (ch === '/' && nx === '/') { while (i < n && text[i] !== '\n') i++; continue; }
    if (ch === '/' && nx === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; out += ' '; continue; }
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < n && text[j] !== ch) { if (text[j] === '\\') j++; else if (ch !== '`' && text[j] === '\n') break; j++; }
      out += text.slice(i, j + 1); i = j + 1; prev = ch; continue;
    }
    if (ch === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /\b(?:return|typeof|case|of|in)\s*$/.test(out))) {
      let j = i + 1;
      let cls = false;
      while (j < n && text[j] !== '\n') {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === '[') cls = true; else if (text[j] === ']') cls = false; else if (text[j] === '/' && !cls) break;
        j++;
      }
      if (text[j] === '/') { out += text.slice(i, j + 1); i = j + 1; prev = '/'; continue; }
    }
    out += ch;
    if (!/\s/.test(ch)) prev = ch;
    i++;
  }
  return out;
}

function references(rel, code) {
  const ext = path.extname(rel).toLowerCase();
  const res = [];
  const reImport = /\bimport\s+(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"\n]+)['"]/g;
  if (JS.includes(ext)) {
    for (const re of [reImport, /\bexport\s+[\w*{}\s,$]+?\s+from\s+['"]([^'"\n]+)['"]/g,
      /\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g, /\brequire\(\s*['"]([^'"\n]+)['"]\s*\)/g]) {
      for (const m of code.matchAll(re)) res.push(m[1]);
    }
  } else if (ext === '.py') {
    for (const m of code.matchAll(/^\s*from\s+(\.*[\w.]*)\s+import\s+([\w*, ()]+)/gm)) res.push({ py: m[1], names: m[2] });
    for (const m of code.matchAll(/^\s*import\s+([\w.]+(?:\s*,\s*[\w.]+)*)/gm)) for (const x of m[1].split(',')) res.push({ py: x.trim() });
  } else if (ext === '.html' || ext === '.htm') {
    for (const m of code.matchAll(/<script\b[^>]*\bsrc\s*=\s*['"]([^'"]+)['"]/gi)) res.push(m[1]);
    for (const m of code.matchAll(/<link\b[^>]*\bhref\s*=\s*['"]([^'"]+)['"]/gi)) res.push(m[1]);
    for (const m of code.matchAll(reImport)) res.push(m[1]);
  } else if (ext === '.css') {
    for (const m of code.matchAll(/@import\s+(?:url\()?\s*['"]?([^'")\s;]+)/g)) res.push(m[1]);
  }
  return res;
}

function resolveJs(fromRel, spec, files) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(spec) || spec.startsWith('//')) return null;
  spec = spec.split(/[?#]/)[0];
  if (!spec) return null;
  const dir = path.posix.dirname(fromRel);
  const bases = [];
  if (spec.startsWith('./') || spec.startsWith('../')) bases.push(path.posix.join(dir, spec));
  else if (spec.startsWith('/')) bases.push(path.posix.join(dir, spec.slice(1)), spec.slice(1));
  else if (/\.(html?|css)$/.test(fromRel)) bases.push(path.posix.join(dir, spec));
  else return null;
  for (const b of bases) {
    const n = path.posix.normalize(b);
    const cands = [n, ...JS.map((e) => n + e), ...['index.js', 'index.mjs', 'index.ts'].map((f) => n + '/' + f)];
    for (const c of cands) if (files.has(c)) return c;
  }
  return null;
}

function resolvePy(fromRel, mod, names, files) {
  const out = [];
  const dots = mod.match(/^\.*/)[0].length;
  const rest = mod.slice(dots);
  let bases;
  if (dots > 0) {
    let d = path.posix.dirname(fromRel);
    for (let t = 1; t < dots; t++) d = path.posix.dirname(d);
    bases = [d];
  } else bases = ['.', path.posix.dirname(fromRel)];
  for (const b of bases) {
    const base = path.posix.normalize(path.posix.join(b, rest ? rest.split('.').join('/') : '.'));
    for (const c of [base + '.py', base + '/__init__.py']) if (files.has(c)) out.push(c);
    if (names) {
      for (const x of names.replace(/[()]/g, '').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
        const c = path.posix.normalize(path.posix.join(base, x)) + '.py';
        if (files.has(c)) out.push(c);
      }
    }
    if (out.length) break;
  }
  return out;
}

// A project file name in quotes inside code ('index.html', "/app.js") is a link too: that is how a server serves a page.
function mentions(code, rel, all) {
  const out = [];
  for (const t of all) {
    if (t === rel) continue;
    const b = path.posix.basename(t);
    if (b.length < 4) continue;
    const re = new RegExp(`['"\`/]${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`);
    if (re.test(code)) out.push(t);
  }
  return out;
}

// The U0 section: from a heading whose text starts with "U0" to the next heading of the same or higher level.
export function u0Section(md) {
  const lines = md.split(/\r?\n/);
  const i = lines.findIndex((l) => /^#{1,6}\s+U0\b/.test(l));
  if (i < 0) return null;
  const level = lines[i].match(/^#+/)[0].length;
  let j = i + 1;
  while (j < lines.length && !(lines[j].match(/^(#{1,6})\s/) && lines[j].match(/^#+/)[0].length <= level)) j++;
  return lines.slice(i, j).join('\n');
}

export function measuresOf(section) {
  return [...new Set([...section.matchAll(/^\s*(?:[-*|]|\d+[.)])\s*\**\s*M-(\d+)/gm)].map((m) => 'M-' + m[1]))];
}

// U0 lives in AGENTS.md at the project root.
export function findU0(root) {
  const found = [];
  for (const name of ['AGENTS.md']) {
    const t = read(path.join(root, name));
    if (t != null && u0Section(t) != null) found.push({ name, text: t });
  }
  return found;
}

export function check(root, opts = {}) {
  const r = { root, setupError: null, noCode: false, u0File: null, entry: [], testsRun: !!opts.tests, cells: [], violations: [], failing: [], measures: [], next: null };
  const u0 = findU0(root);
  if (!u0.length) { r.setupError = 'no U0: put a "## U0 <product>" section with measures "- M-1 …" into AGENTS.md in the project folder'; return r; }
  r.u0File = u0[0].name;
  const measures = measuresOf(u0Section(u0[0].text));
  if (!measures.length) { r.setupError = `the U0 section in ${r.u0File} has no measures: add list lines like "- M-1 …"`; return r; }
  let conf = {};
  const cj = read(path.join(root, 'cells.json'));
  if (cj != null) {
    try { conf = JSON.parse(cj); } catch (e) { r.setupError = 'cells.json is not valid JSON: ' + e.message; return r; }
  }
  const files = walk(root, [].concat(conf.skip || []));
  const fileSet = new Set(files);

  let entry = conf.entry ? [].concat(conf.entry).map((v) => posix(path.normalize(v))) : [];
  if (!entry.length) {
    let main = null;
    try { main = JSON.parse(read(path.join(root, 'package.json')) || '{}').main; } catch { /* no package.json */ }
    if (main) entry = [posix(path.normalize(main))];
    else {
      const c = ['server.js', 'server.mjs', 'index.js', 'index.mjs', 'main.js', 'main.py', 'app.py', 'index.html', 'app.js'].find((f) => fileSet.has(f));
      if (c) entry = [c];
    }
  }
  r.entry = entry;
  if (!files.length) {
    r.noCode = true;
    r.measures = measures.map((id) => ({ id, cells: [], closed: false }));
    return r;
  }

  const violate = (kind, text, cell = null, file = null) => r.violations.push({ kind, text, cell, file });
  const texts = new Map();
  const byFile = new Map();
  const byCellId = new Map();
  for (const f of files) {
    const t = read(path.join(root, f)) ?? '';
    texts.set(f, t);
    const c = parseHeader(t);
    if (!c) { violate('no-header', 'file has no @cell header', null, f); continue; }
    c.file = f;
    if (byCellId.has(c.id)) { violate('duplicate', `cell ${c.id} already exists in ${byCellId.get(c.id).file}`, c.id, f); continue; }
    byCellId.set(c.id, c);
    byFile.set(f, c);
  }

  const fileLinks = new Map();
  for (const f of files) {
    const code = stripComments(texts.get(f), path.extname(f));
    const s = new Set();
    for (const spec of references(f, code)) {
      if (typeof spec === 'object') for (const x of resolvePy(f, spec.py, spec.names, fileSet)) s.add(x);
      else { const x = resolveJs(f, spec, fileSet); if (x) s.add(x); }
    }
    for (const x of mentions(code, f, files)) s.add(x);
    s.delete(f);
    fileLinks.set(f, s);
  }

  const reached = new Set();
  const queue = [];
  if (!entry.length) violate('no-entry', 'no entry point: add {"entry": ["server.js"]} to cells.json');
  for (const v of entry) {
    if (fileSet.has(v)) { reached.add(v); queue.push(v); } else violate('no-entry', `entry point ${v} is not among the code files`);
  }
  while (queue.length) {
    const f = queue.shift();
    for (const g of fileLinks.get(f) || []) if (!reached.has(g)) { reached.add(g); queue.push(g); }
  }

  const measureSet = new Set(measures);
  const coverage = new Map(measures.map((m) => [m, []]));
  for (const c of byCellId.values()) {
    const f = c.file;
    const ext = path.extname(f).toLowerCase();
    if (!c.why) violate('why', 'empty "why" field', c.id, f);
    c.measures = [...new Set([...c.why.matchAll(RE_MEASURE)].map((m) => 'M-' + m[1]))];
    for (const m of c.measures) {
      if (measureSet.has(m)) coverage.get(m).push(c.id);
      else violate('measure', `measure ${m} is not in U0 (${r.u0File})`, c.id, f);
    }
    c.tests = c.test.split(/[\s,;]+/).filter((x) => /\.(?:mjs|cjs|js|jsx|ts|tsx|py)$/i.test(x)).map((x) => x.replace(/^\.\//, ''));
    if (!c.tests.length && !MARKUP.includes(ext)) violate('test', 'no test: the "test" field is empty', c.id, f);
    for (const t of c.tests) if (!fs.existsSync(path.join(root, t))) violate('test', `test file not found: ${t}`, c.id, f);

    const declared = new Set();
    for (const m of c.links.matchAll(RE_ID)) {
      if (m[0] === c.id || m[0] === 'U0') continue;
      if (byCellId.has(m[0])) declared.add(m[0]); else violate('link', `link to unknown cell ${m[0]}`, c.id, f);
    }
    const actual = new Map();
    for (const g of fileLinks.get(f)) { const cc = byFile.get(g); if (cc && cc.id !== c.id) actual.set(cc.id, g); }
    c.linksDeclared = [...declared].sort(byId);
    c.linksActual = [...actual.keys()].sort(byId);
    for (const id of declared) if (!actual.has(id)) violate('paper-link', `link on paper: ${id} is in the header, but the code never uses it`, c.id, f);
    for (const [id, g] of actual) if (!declared.has(id)) violate('hidden-link', `hidden link: the code uses ${id} (${g}), the header does not say so`, c.id, f);
    if (!reached.has(f)) violate('unreachable', `not reachable from the entry point (${entry.join(', ') || 'none'})`, c.id, f);
    c.stub = RE_STUB.test(texts.get(f));
  }
  for (const [m, ids] of coverage) if (!ids.length) violate('measure', `measure ${m} is not closed by any cell`);

  const results = new Map();
  if (opts.tests) {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const runners = conf.runners || {};
    for (const c of byCellId.values()) {
      for (const t of c.tests) {
        if (results.has(t) || !fs.existsSync(path.join(root, t))) continue;
        const ext = path.extname(t).toLowerCase();
        let p;
        if (runners[ext]) p = spawnSync(String(runners[ext]).replaceAll('{test}', JSON.stringify(t)), { cwd: root, encoding: 'utf8', timeout: 300000, env, shell: true });
        else if (NODE_TESTS.includes(ext)) p = spawnSync(process.execPath, ['--test', t], { cwd: root, encoding: 'utf8', timeout: 300000, env });
        else { results.set(t, 'not-run'); continue; }
        const ok = p.status === 0;
        results.set(t, ok ? 'ok' : 'fail');
        if (!ok) r.failing.push({ test: t, output: String((p.stdout || '') + (p.stderr || '') || p.error || '').slice(-2000) });
      }
    }
  }

  const perCell = new Map();
  for (const v of r.violations) if (v.cell) perCell.set(v.cell, (perCell.get(v.cell) || 0) + 1);
  for (const c of byCellId.values()) {
    if (perCell.get(c.id)) c.status = STATUS.violation;
    else if (c.stub) c.status = STATUS.stub;
    else if (!opts.tests || !c.tests.length) c.status = STATUS.built;
    else {
      const rs = c.tests.map((t) => results.get(t));
      c.status = rs.includes('fail') ? STATUS.fails : rs.includes('not-run') ? STATUS.built : STATUS.done;
    }
  }

  r.cells = [...byCellId.values()].sort((a, b) => byId(a.id, b.id)).map((c) => ({
    id: c.id, name: c.name, file: c.file, status: c.status, measures: c.measures,
    linksActual: c.linksActual, linksDeclared: c.linksDeclared, tests: c.tests,
    why: c.why, in: c.in, out: c.out, decided: c.decided,
  }));
  // A measure is closed only when every cell that claims it is done, which needs passing tests.
  // A cell without tests (HTML, CSS) cannot close a measure on its own, so it never counts as proof.
  r.measures = measures.map((m) => {
    const ids = coverage.get(m);
    const cs = ids.map((id) => byCellId.get(id));
    const closed = ids.length > 0 && cs.every((c) => c.status === STATUS.done || (c.status === STATUS.built && !c.tests.length && opts.tests))
      && cs.some((c) => c.status === STATUS.done);
    return { id: m, cells: ids, closed };
  });
  r.next = r.cells.find((c) => [STATUS.violation, STATUS.fails, STATUS.stub].includes(c.status)) || null;
  return r;
}

export function exitCode(r) {
  if (r.setupError) return 2;
  return r.violations.length || r.failing.length ? 1 : 0;
}

const esc = (s) => String(s).replace(/\|/g, '\\|');
const count = (r, s) => r.cells.filter((c) => c.status === s).length;

export function tableBlock(r) {
  const L = [`${START} written by: node cells.mjs --tests --print; do not edit by hand -->`];
  if (r.noCode) {
    L.push(`No code yet. Measures in U0: ${r.measures.length}.`);
  } else {
    const closed = r.measures.filter((m) => m.closed).length;
    L.push(`Measures closed: ${closed}/${r.measures.length}${r.testsRun ? '' : ' (tests not run, nothing verified)'} · cells ${r.cells.length}: done ${count(r, STATUS.done)}, built ${count(r, STATUS.built)}, stub ${count(r, STATUS.stub)}, test fails ${count(r, STATUS.fails)}, violation ${count(r, STATUS.violation)}`);
    L.push('', '| Cell | What | File | Measures | Links | Status |', '|---|---|---|---|---|---|');
    for (const c of r.cells) L.push(`| ${c.id} | ${esc(c.name)} | \`${c.file}\` | ${c.measures.join(', ') || '—'} | ${c.linksActual.join(', ') || '—'} | ${c.status} |`);
    const open = r.measures.filter((m) => !m.closed).map((m) => m.id);
    if (open.length) L.push('', `Open measures: ${open.join(', ')}`);
    if (r.next) L.push(`Next cell: ${r.next.id} ${esc(r.next.name)} — ${r.next.status}`);
  }
  L.push(END);
  return L.join('\n');
}

export function writeTable(root, file, block) {
  const f = path.join(root, file);
  const t = fs.readFileSync(f, 'utf8');
  const a = t.indexOf(START);
  const b = t.indexOf(END);
  const next = a >= 0 && b > a ? t.slice(0, a) + block + t.slice(b + END.length) : t.replace(/\s*$/, '') + '\n\n## Cells\n' + block + '\n';
  if (next !== t) fs.writeFileSync(f, next);
  return next !== t;
}

export function graph(r) {
  const nid = (id) => id.replace(/[^\p{L}\d]/gu, '_');
  const L = ['graph LR'];
  for (const c of r.cells) L.push(`  ${nid(c.id)}["${c.id} ${c.name.replace(/"/g, "'")}"]`);
  for (const c of r.cells) for (const t of c.linksActual) L.push(`  ${nid(c.id)} --> ${nid(t)}`);
  return L.join('\n');
}

export function report(r) {
  if (r.setupError) return 'cells: ' + r.setupError;
  if (r.noCode) return `cells: no code yet. Measures in U0: ${r.measures.length}.`;
  const L = [`cells: ${r.cells.length} cells, U0 in ${r.u0File}, entry: ${r.entry.join(', ') || 'none'}${r.testsRun ? ', tests run' : ''}`];
  if (r.violations.length) {
    L.push(`VIOLATIONS (${r.violations.length}):`);
    for (const v of r.violations) L.push(`  ${[v.cell, v.file].filter(Boolean).join(' ') || '—'}: ${v.text}`);
  } else L.push('No structural violations.');
  for (const p of r.failing) L.push(`TEST FAILS ${p.test}:`, ...p.output.split('\n').slice(-15).map((s) => '    ' + s));
  const closed = r.measures.filter((m) => m.closed).length;
  const open = r.measures.filter((m) => !m.closed).map((m) => m.id);
  L.push(`Measures closed: ${closed}/${r.measures.length}${open.length ? ` (open: ${open.join(', ')})` : ''}`);
  if (!r.testsRun) L.push('Tests not run — measures are not verified. Run with --tests.');
  const stubs = count(r, STATUS.stub);
  if (stubs) L.push(`Stubs: ${stubs}`);
  if (r.next) L.push(`Next: ${r.next.id} ${r.next.name} — ${r.next.status}`);
  return L.join('\n');
}

const HELP = `cells.mjs — checks cell headers against the code.
node cells.mjs [project-folder] [--tests] [--print] [--graph] [--json]
Exit code: 0 no violations; 1 violations or failing tests; 2 broken setup.`;

const isMain = (() => {
  if (!process.argv[1]) return false;
  return sameFile(path.resolve(process.argv[1]), SELF);
})();

if (isMain) {
  const a = process.argv.slice(2);
  if (a.includes('--help') || a.includes('-h')) {
    console.log(HELP);
  } else {
    const opts = { tests: a.includes('--tests'), print: a.includes('--print'), json: a.includes('--json'), graph: a.includes('--graph') };
    const unknown = a.filter((x) => x.startsWith('-') && !['--tests', '--print', '--json', '--graph'].includes(x));
    const pos = a.filter((x) => !x.startsWith('-'));
    if (unknown.length || pos.length > 1) {
      console.error(`cells: unknown argument ${[...unknown, ...pos.slice(1)].join(' ')}\n${HELP}`);
      process.exitCode = 2;
    } else {
      const root = path.resolve(pos[0] || process.cwd());
      const r = check(root, opts);
      if (opts.print && !r.setupError) writeTable(root, r.u0File, tableBlock(r));
      if (opts.json) console.log(JSON.stringify(r, null, 2));
      else {
        console.log(report(r));
        if (opts.graph && !r.setupError && !r.noCode) console.log('\n' + graph(r));
      }
      process.exitCode = exitCode(r);
    }
  }
}
