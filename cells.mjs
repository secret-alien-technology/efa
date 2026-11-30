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
// Usage: node cells.mjs [project-folder] [--tests] [--strict] [--print] [--graph] [--json]
//   --tests   run each cell's tests; a cell is "done" only when its tests pass
//             (a Node test file must have at least one real passing test: todo, skip and empty files do not count)
//   --strict  acceptance: like --tests, and exit 1 until every measure is closed and every cell is done
//   --print   run the tests and write the cell table into AGENTS.md between <!-- cells:start --> and <!-- cells:end -->
//   --graph   print the link graph as mermaid (with --json: as the "graph" field)
//   --json    print the full report as JSON
// Exit code: 0 no violations and no failing tests; 1 violations or failing tests
// (with --strict also: open measures, or cells not done); 2 broken setup.
// Optional cells.json in the project folder, changed only by the owner (the report always shows it):
//   {"entry": ["server.js"], "skip": ["vendor"], "runners": {".py": "python -m pytest -q {test}"}}
// No other keys; a runner must contain {test} and may not replace node --test for .js, .mjs, .cjs.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CODE = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.py', '.html', '.htm', '.css'];
const JS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts'];
const RE_ID_WHOLE = /^\p{Lu}{1,3}\d+(?:\.\d+)*$/u;
const CONF_KEYS = ['entry', 'skip', 'runners'];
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
// The path with symbolic links resolved (on macOS the temporary folder /var is a link to /private/var), or as given.
const realPath = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const SELF = realPath(fileURLToPath(import.meta.url));
const SELF_DIR = path.dirname(SELF); // a copy of EFA inside the project (efa/) is not part of the product

export const STATUS = { stub: 'stub', built: 'built', done: 'done', fails: 'test fails', violation: 'violation' };

const posix = (p) => p.split(path.sep).join('/');
const byId = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const isTestFile = (name) => /\.(test|spec)\.[^.]+$/.test(name) || /^test_.+\.py$/.test(name) || /_test\.py$/.test(name);
const sameFile = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
// p is the checker's own file or folder (target): as written, or through a symbolic link.
const isSelf = (p, target) => sameFile(path.resolve(p), target) || sameFile(realPath(p), target);
const SELF_NAME = path.basename(SELF).toLowerCase();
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
      if (it.isDirectory()) { if (!skipSet.has(it.name) && !isSelf(full, SELF_DIR)) go(full); continue; }
      if (!it.isFile() || isTestFile(it.name) || (it.name.toLowerCase() === SELF_NAME && isSelf(full, SELF))) continue;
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
      } else if (f && /^(?:status|state)$/i.test(f[1])) {
        c.statusLine = f[1]; // only the checker sets statuses; a status written in the header is ignored
        last = null;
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
  // TypeScript writes the output name: './a.js' may be a.ts or a.tsx, './a.mjs' a.mts, './a.cjs' a.cts.
  const TS_OF = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };
  for (const b of bases) {
    const n = path.posix.normalize(b);
    const ext = path.posix.extname(n);
    const ts = (TS_OF[ext] || []).map((e) => n.slice(0, -ext.length) + e);
    const cands = [n, ...ts, ...JS.map((e) => n + e), ...JS.map((e) => n + '/index' + e)];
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
// The bare name counts only when no other project file has the same name; otherwise the string must hold the path
// (from the project folder or from the file that names it).
function mentions(code, rel, all) {
  const out = [];
  const seen = new Map();
  for (const t of all) { const b = path.posix.basename(t); seen.set(b, (seen.get(b) || 0) + 1); }
  const quoted = (s) => new RegExp(`['"\`/]${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`).test(code);
  for (const t of all) {
    if (t === rel) continue;
    const b = path.posix.basename(t);
    const fromHere = path.posix.relative(path.posix.dirname(rel), t);
    const forms = new Set([t, fromHere].filter((s) => s.includes('/')));
    if (!fromHere.includes('/')) forms.add('./' + fromHere); // a file in the same folder: './index.js'
    if (seen.get(b) === 1 && b.length >= 4) forms.add(b);
    if ([...forms].some(quoted)) out.push(t);
  }
  return out;
}

// Lines inside ``` or ~~~ fences are examples, not the document: they are blanked before U0 is read.
function unfence(lines) {
  let fence = null;
  return lines.map((l) => {
    const m = l.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) { if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !l.trim().slice(m[1].length).trim()) fence = null; return ''; }
    if (m) { fence = m[1]; return ''; }
    return l;
  });
}

// The U0 section: from a heading whose text starts with "U0" to the next heading of the same or higher level.
// Fenced code blocks inside AGENTS.md are skipped: a heading or a measure in an example does not count.
export function u0Section(md) {
  const lines = unfence(md.split(/\r?\n/));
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

const unescapeTap = (s) => s.replace(/\\(.)/g, (_, ch) => (ch === 'n' ? '\n' : ch));
const slashes = (s) => s.replace(/\\/g, '/').replace(/^\.\//, '');

// Reads the TAP that `node --test` prints. Returns null when the output is not TAP.
// real: passing tests that count — not todo, not skip, not a suite, not a parent of subtests,
//       and not the stand-in test Node makes for a file that has no node:test tests at all (an empty file, a plain script).
// failures: failing tests with their message, expected/actual and place; diag: Node's "# …" lines (a crash at load shows there).
export function readTap(text, file = '') {
  const lines = String(text).split(/\r?\n/);
  if (!lines.some((l) => /^TAP version \d+/.test(l))) return null;
  const points = [];
  const diag = [];
  const names = [];
  for (let i = 0; i < lines.length; i++) {
    const sub = lines[i].match(/^(\s*)# Subtest: (.*)$/);
    if (sub) { const d = Math.floor(sub[1].length / 4); names.length = d; names[d] = unescapeTap(sub[2]); continue; }
    const m = lines[i].match(/^(\s*)(not ok|ok) \d+(?: - (.*))?$/);
    if (!m) {
      if (/^\s*# /.test(lines[i]) && !/^# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) /.test(lines[i])) diag.push(lines[i].replace(/^\s*# ?/, ''));
      continue;
    }
    const indent = m[1].length;
    let raw = m[3] || '';
    let directive = '';
    const d = raw.match(/^(.*?) # (TODO|SKIP)\b/i);
    if (d) { raw = d[1]; directive = d[2].toUpperCase(); }
    const p = { depth: Math.floor(indent / 4), indent, ok: m[2] === 'ok', name: unescapeTap(raw), directive, yaml: {} };
    p.path = [...names.slice(0, p.depth), p.name].join(' > ');
    if (lines[i + 1] !== undefined && lines[i + 1].trim() === '---') {
      const pad = indent + 2;
      let key = null;
      let j = i + 2;
      for (; j < lines.length && !(lines[j].trim() === '...' && lines[j].length - lines[j].trimStart().length === pad); j++) {
        const L = lines[j];
        const own = L.length - L.trimStart().length === pad && L.slice(pad).match(/^([A-Za-z_]\w*):(?: (.*))?$/);
        if (own) {
          key = own[1];
          let v = (own[2] || '').trim();
          if (/^[|>][-+]?$/.test(v)) v = '';
          else if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'").replace(/\\\\/g, '\\');
          else if (v === '~') v = '';
          p.yaml[key] = { v, more: [] };
        } else if (key) p.yaml[key].more.push(L.slice(Math.min(pad + 2, L.length - L.trimStart().length)));
      }
      i = j;
    }
    points.push(p);
  }
  const field = (p, k) => { const y = p.yaml[k]; if (!y) return ''; return [y.v, ...y.more].filter((s, n) => n > 0 || s).join('\n').replace(/\s+$/, ''); };
  const fileName = slashes(file);
  const standIn = (p) => p.depth === 0 && fileName && (slashes(p.name) === fileName || slashes(p.name).endsWith('/' + fileName));
  const real = [];
  const failures = [];
  points.forEach((p, k) => {
    const parent = k > 0 && points[k - 1].indent > p.indent;
    const suite = field(p, 'type') === 'suite';
    if (p.directive || parent || suite) {
      if (!p.ok && !p.directive && field(p, 'failureType') !== 'subtestsFailed') failures.push(p); // a hook that failed
      return;
    }
    if (p.ok) { if (!standIn(p)) real.push(p.path); return; }
    failures.push(p);
  });
  return {
    real,
    diag,
    failures: failures.map((p) => ({
      name: p.path,
      standIn: standIn(p),
      error: field(p, 'error'),
      expected: p.yaml.expected && !p.yaml.expected.more.length ? p.yaml.expected.v : '',
      actual: p.yaml.actual && !p.yaml.actual.more.length ? p.yaml.actual.v : '',
      location: field(p, 'location'),
    })),
  };
}

// node --test prints TAP when asked; the flag exists from Node 18.15 / 19.6. Older Node prints TAP to a pipe by itself.
const TAP_FLAG = (() => { const [a, b] = process.versions.node.split('.').map(Number); return a >= 20 || (a === 19 && b >= 6) || (a === 18 && b >= 15); })();

// cells.json must have the shape the docs describe; anything else is a broken setup, not a silent default.
// runners may add a way to run other tests, but never replace how Node test files are run.
function confProblem(conf) {
  if (!conf || typeof conf !== 'object' || Array.isArray(conf)) return 'it must be an object like {"entry": ["server.js"]}';
  const strings = (v) => typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string'));
  for (const k of Object.keys(conf)) if (!CONF_KEYS.includes(k)) return `unknown key "${k}" (known: ${CONF_KEYS.join(', ')})`;
  for (const k of ['entry', 'skip']) if (conf[k] !== undefined && !strings(conf[k])) return `"${k}" must be a file name or a list of them`;
  if (conf.runners !== undefined) {
    if (!conf.runners || typeof conf.runners !== 'object' || Array.isArray(conf.runners)) return '"runners" must be an object like {".py": "python -m pytest -q {test}"}';
    for (const [ext, cmd] of Object.entries(conf.runners)) {
      if (!/^\.\w+$/.test(ext)) return `runner key "${ext}" must be a file extension like ".py"`;
      if (typeof cmd !== 'string' || !cmd.includes('{test}')) return `runner for "${ext}" must be a command with {test} in it`;
      if (NODE_TESTS.includes(ext.toLowerCase())) return `a runner for "${ext}" is not allowed: Node test files are always run by node --test`;
    }
  }
  return null;
}

export function check(root, opts = {}) {
  if (opts.strict) opts = { ...opts, tests: true };
  const r = { root, setupError: null, noCode: false, u0File: null, entry: [], testsRun: !!opts.tests, strictRun: !!opts.strict, cells: [], violations: [], failing: [], notes: [], measures: [], blocked: null, strict: null, next: null };
  let st = null;
  try { st = fs.statSync(root); } catch { /* not there */ }
  if (!st) { r.setupError = `folder not found: ${root}`; return r; }
  if (!st.isDirectory()) { r.setupError = `not a folder: ${root} (give the project folder, the one with AGENTS.md)`; return r; }
  const u0 = findU0(root);
  if (!u0.length) { r.setupError = 'no U0: put a "## U0 <product>" section with measures "- M-1 …" into AGENTS.md in the project folder'; return r; }
  r.u0File = u0[0].name;
  const measures = measuresOf(u0Section(u0[0].text));
  if (!measures.length) { r.setupError = `the U0 section in ${r.u0File} has no measures: add list lines like "- M-1 …"`; return r; }
  let conf = {};
  const cj = read(path.join(root, 'cells.json'));
  if (cj != null) {
    try { conf = JSON.parse(cj); } catch (e) { r.setupError = 'cells.json is not valid JSON: ' + e.message; return r; }
    const bad = confProblem(conf);
    if (bad) { r.setupError = 'cells.json: ' + bad; return r; }
    // cells.json changes what the checker sees, so the report always shows it; only the owner changes it.
    const said = [];
    if (conf.skip !== undefined) said.push(`skip ${[].concat(conf.skip).join(', ') || '(empty)'}`);
    if (conf.entry !== undefined) said.push(`entry ${[].concat(conf.entry).join(', ') || '(empty)'}`);
    for (const [ext, cmd] of Object.entries(conf.runners || {})) said.push(`runner for ${ext}: ${cmd}`);
    r.notes.push({ text: `cells.json is in use${said.length ? ': ' + said.join('; ') : ' (no settings)'}. Only the owner changes it.` });
  }
  r.config = conf;
  const confSkip = [].concat(conf.skip || []);
  const files = walk(root, confSkip);
  const fileSet = new Set(files);
  // A code file the checker does not see (a skipped folder, a hidden folder, a test file, outside the project):
  // the reason it is skipped, or null when it is not a code file on disk at all.
  const onDisk = { has: (c) => { if (!CODE.includes(path.posix.extname(c).toLowerCase())) return false; try { return fs.statSync(path.join(root, c)).isFile(); } catch { return false; } } };
  const skipReason = (c) => {
    if (c === '..' || c.startsWith('../')) return { text: 'it is outside the project folder' };
    const full = path.resolve(root, c);
    if (isSelf(full, SELF) || isSelf(path.dirname(full), SELF_DIR)) return { text: 'it is the checker itself' };
    const parts = c.split('/');
    for (let k = 1; k <= parts.length; k++) {
      const p = parts.slice(0, k).join('/');
      if (confSkip.includes(p) || (k < parts.length && confSkip.includes(parts[k - 1]))) return { text: `cells.json skips ${p}`, conf: true };
    }
    for (const d of parts.slice(0, -1)) {
      if (d.startsWith('.')) return { text: `the folder ${d}/ is hidden` };
      if (SKIP.includes(d)) return { text: `the checker skips ${d}/ folders` };
    }
    if (parts.at(-1).startsWith('.')) return { text: 'it is a hidden file' };
    if (isTestFile(parts.at(-1))) return { text: 'it is named like a test file' };
    return { text: 'the checker skips it' };
  };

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
    if (opts.strict) r.strict = { ok: false, reasons: ['no code yet'] };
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
    if (c.id === 'U0') violate('bad-id', 'U0 is the product itself, in AGENTS.md: give this cell its own id, like U1', c.id, f);
    else if (!RE_ID_WHOLE.test(c.id)) violate('bad-id', `"${c.id}" is not a cell id: one to three capital letters and a number, like U2 or U2.1`, c.id, f);
    if (byCellId.has(c.id)) {
      violate('duplicate', `cell ${c.id} already exists in ${byCellId.get(c.id).file}`, c.id, f);
      byFile.set(f, { id: c.id, file: f }); // imports of this file still count as links to that id: one duplicate, one violation
      continue;
    }
    if (c.statusLine) r.notes.push({ cell: c.id, file: f, text: `the "${c.statusLine}:" line in the header is ignored: only the checker sets statuses` });
    byCellId.set(c.id, c);
    byFile.set(f, c);
  }

  const fileLinks = new Map();
  for (const f of files) {
    const code = stripComments(texts.get(f), path.extname(f));
    const s = new Set();
    const hidden = new Set();
    for (const spec of references(f, code)) {
      let got;
      if (typeof spec === 'object') {
        got = resolvePy(f, spec.py, spec.names, fileSet);
        if (!got.length) for (const x of resolvePy(f, spec.py, spec.names, onDisk)) hidden.add(x);
      } else {
        const x = resolveJs(f, spec, fileSet);
        got = x ? [x] : [];
        if (!x) { const y = resolveJs(f, spec, onDisk); if (y) hidden.add(y); }
      }
      for (const x of got) s.add(x);
    }
    // Code the product runs must be a cell the checker can see: an import of a file it skips hides that code.
    for (const x of hidden) {
      const why = skipReason(x);
      const cell = byFile.get(f)?.id ?? null;
      if (why.conf) r.notes.push({ cell, file: f, text: `imports ${x}, which ${why.text}: the checker does not see that code` });
      else violate('skipped-import', `imports ${x}, which the checker does not see (${why.text}): move that code into a cell`, cell, f);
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

  // The files a test touches itself: imports it, or names it in a string. Files reached through them do not count,
  // so a test of U1 that only imports U1 does not prove U2 under it.
  const reach = new Map();
  const testReach = (t) => {
    if (reach.has(t)) return reach.get(t);
    const text = read(path.join(root, t));
    let out = null;
    if (text != null) {
      const code = stripComments(text, path.extname(t));
      out = new Set();
      for (const spec of references(t, code)) {
        if (typeof spec === 'object') for (const x of resolvePy(t, spec.py, spec.names, fileSet)) out.add(x);
        else { const x = resolveJs(t, spec, fileSet); if (x) out.add(x); }
      }
      for (const x of mentions(code, t, files)) out.add(x);
    }
    reach.set(t, out);
    return out;
  };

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
    c.tests = c.test.split(/[\s,;]+/).filter((x) => /\.(?:mjs|cjs|js|jsx|ts|tsx|mts|cts|py)$/i.test(x)).map((x) => x.replace(/^\.\//, ''));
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
    // A test proves a cell only if it touches the cell's file itself: imports it or names it in a string.
    // A stub's skeleton test (test.todo) may not touch anything yet.
    if (!c.stub) {
      for (const t of c.tests) {
        const touched = testReach(t);
        if (touched && !touched.has(f)) violate('test-unlinked', `test ${t} never touches ${f}: the test must import the cell's file or name it in a string itself`, c.id, f);
      }
    }
  }
  for (const [m, ids] of coverage) if (!ids.length) violate('measure', `measure ${m} is not closed by any cell`);

  // Each test file runs once. state: ok | fail | empty (exit 0, but no real passing test) | not-run (no runner).
  const results = new Map();
  if (opts.tests) {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const runners = conf.runners || {};
    const noRunner = new Set();
    for (const c of byCellId.values()) {
      for (const t of c.tests) {
        if (results.has(t) || !fs.existsSync(path.join(root, t))) continue;
        const ext = path.extname(t).toLowerCase();
        let p;
        let tap = false;
        if (runners[ext]) p = spawnSync(String(runners[ext]).replaceAll('{test}', JSON.stringify(t)), { cwd: root, encoding: 'utf8', timeout: 300000, env, shell: true });
        else if (NODE_TESTS.includes(ext)) {
          p = spawnSync(process.execPath, TAP_FLAG ? ['--test', '--test-reporter=tap', t] : ['--test', t], { cwd: root, encoding: 'utf8', timeout: 300000, env });
          tap = true;
        } else {
          results.set(t, { state: 'not-run' });
          if (!noRunner.has(ext)) { noRunner.add(ext); r.notes.push({ text: `${ext} tests are not run (${t}): add a runner for "${ext}" to "runners" in cells.json` }); }
          continue;
        }
        const output = String((p.stdout || '') + (p.stderr || '') || p.error || '');
        const parsed = tap ? readTap(p.stdout || '', t) : null;
        let state = p.status === 0 ? 'ok' : 'fail';
        if (state === 'ok' && parsed && !parsed.real.length) state = 'empty';
        results.set(t, { state, output: output.slice(-4000), failures: parsed ? parsed.failures : [], diag: parsed ? parsed.diag : [], timedOut: !!(p.error && p.error.code === 'ETIMEDOUT') });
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
      const rs = c.tests.map((t) => results.get(t)?.state);
      c.status = rs.includes('fail') || rs.includes('empty') ? STATUS.fails : rs.includes('not-run') ? STATUS.built : STATUS.done;
    }
  }
  // A failing test file is listed always; a file with no real passing test only when a cell that is not a stub relies on it.
  for (const [t, res] of results) {
    const real = [...byCellId.values()].some((c) => !c.stub && c.tests.includes(t));
    if (res.state === 'fail' || (res.state === 'empty' && real)) {
      r.failing.push({ test: t, state: res.state, failures: res.failures, diag: res.diag, timedOut: res.timedOut, output: res.output });
    }
  }

  r.cells = [...byCellId.values()].sort((a, b) => byId(a.id, b.id)).map((c) => ({
    id: c.id, name: c.name, file: c.file, status: c.status, measures: c.measures,
    linksActual: c.linksActual, linksDeclared: c.linksDeclared, tests: c.tests,
    why: c.why, in: c.in, out: c.out, decided: c.decided,
  }));
  // A violation that belongs to no cell (a code file without a header, no entry point) means the map is not whole,
  // so no measure can be closed until it is fixed.
  const outside = r.violations.filter((v) => !v.cell && v.kind !== 'measure');
  if (outside.length) r.blocked = `${outside.length} violation${outside.length > 1 ? 's' : ''} outside any cell (${[...new Set(outside.map((v) => v.kind))].join(', ')})`;
  // A measure is closed only when every cell that claims it is done, which needs passing tests.
  // A cell without tests (HTML, CSS) cannot close a measure on its own, so it never counts as proof.
  r.measures = measures.map((m) => {
    const ids = coverage.get(m);
    const cs = ids.map((id) => byCellId.get(id));
    const closed = !r.blocked && ids.length > 0 && cs.every((c) => c.status === STATUS.done || (c.status === STATUS.built && !c.tests.length && opts.tests))
      && cs.some((c) => c.status === STATUS.done);
    return { id: m, cells: ids, closed };
  });
  r.next = r.cells.find((c) => [STATUS.violation, STATUS.fails, STATUS.stub].includes(c.status)) || null;
  if (opts.strict) {
    const reasons = [];
    if (r.violations.length) reasons.push(`${r.violations.length} violation${r.violations.length > 1 ? 's' : ''}`);
    if (r.failing.length) reasons.push(`${r.failing.length} test file${r.failing.length > 1 ? 's' : ''} failing`);
    const open = r.measures.filter((m) => !m.closed).map((m) => m.id);
    if (open.length) reasons.push(`open measures: ${open.join(', ')}`);
    const notDone = r.cells.filter((c) => !(c.status === STATUS.done || (c.status === STATUS.built && !c.tests.length)));
    if (notDone.length) reasons.push(`cells not done: ${notDone.map((c) => `${c.id} (${c.status === STATUS.built ? 'tests not run' : c.status})`).join(', ')}`);
    r.strict = { ok: !reasons.length, reasons };
  }
  return r;
}

export function exitCode(r) {
  if (r.setupError) return 2;
  if (r.violations.length || r.failing.length) return 1;
  return r.strict && !r.strict.ok ? 1 : 0;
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
    if (r.blocked) L.push(`No measure counts as closed: ${r.blocked}.`);
    if (r.next) L.push(`Next cell: ${r.next.id} ${esc(r.next.name)} — ${r.next.status}`);
  }
  L.push(END);
  return L.join('\n');
}

export function writeTable(root, file, block) {
  const f = path.join(root, file);
  const t = fs.readFileSync(f, 'utf8');
  // Markers inside a fenced example do not count: only lines outside ``` and ~~~ fences are searched.
  const lines = t.split('\n');
  const seen = unfence(lines.map((l) => l.replace(/\r$/, '')));
  let a = -1, b = -1;
  for (let i = 0, pos = 0; i < lines.length; pos += lines[i].length + 1, i++) {
    if (a < 0) { const k = seen[i].indexOf(START); if (k >= 0) a = pos + k; }
    if (a >= 0 && b < 0) { const k = seen[i].indexOf(END); if (k >= 0 && pos + k > a) b = pos + k; }
  }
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

const lines = (s, n) => String(s).replace(/\s+$/, '').split(/\r?\n/).slice(-n);
// A failure's place, relative to the project when it is inside it. Node 18 gives a file:// address, and on macOS
// the place is under /private/var while the project was named through the link /var.
const place = (r, loc) => {
  const m = String(loc).match(/^(.*?):(\d+)(?::(\d+))?$/);
  if (!m) return loc;
  let file = m[1];
  if (file.startsWith('file:')) { try { file = fileURLToPath(file); } catch { /* not a valid file address: keep it */ } }
  const inside = (base) => { const rel = path.relative(base, file); return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? posix(rel) : null; };
  return (inside(r.root) ?? inside(realPath(r.root)) ?? file) + ':' + m[2] + (m[3] ? ':' + m[3] : '');
};

function failText(r, p) {
  if (p.state === 'empty') return [`TEST FAILS ${p.test}: no real passing test in it (only todo or skip tests, or no node:test tests at all)`];
  const L = [`TEST FAILS ${p.test}${p.timedOut ? ': timed out after 5 minutes' : ''}:`];
  const named = (p.failures || []).filter((f) => !f.standIn);
  for (const f of named.slice(0, 5)) {
    L.push(`  not ok: ${f.name}`);
    if (f.error) L.push(...lines(f.error, 8).map((s) => '      ' + s));
    if (f.expected || f.actual) L.push(`      expected: ${f.expected || '(see above)'}`, `      actual:   ${f.actual || '(see above)'}`);
    if (f.location) L.push(`      at ${place(r, f.location)}`);
  }
  if (named.length > 5) L.push(`  … and ${named.length - 5} more failing tests`);
  if (!named.length) {
    // The file did not run its tests (a crash at load, a syntax error) or it is not node:test: show what it printed.
    const diag = (p.diag || []).filter((s) => s.trim());
    L.push(...(diag.length ? diag.slice(-12) : lines(p.output || '', 15)).map((s) => '    ' + s));
  }
  return L;
}

export function report(r) {
  if (r.setupError) return 'cells: ' + r.setupError;
  if (r.noCode) {
    const L = [`cells: no code yet. Measures in U0: ${r.measures.length}.`,
      'Next: the skeleton. One file per cell with its header, the word STUB in it, and a test file with test.todo(...) for it (METHOD.md, step 2).'];
    if (r.strict) L.push('STRICT: not accepted — no code yet.');
    return L.join('\n');
  }
  const L = [`cells: ${r.cells.length} cells, U0 in ${r.u0File}, entry: ${r.entry.join(', ') || 'none'}${r.testsRun ? ', tests run' : ''}`];
  if (r.violations.length) {
    L.push(`VIOLATIONS (${r.violations.length}):`);
    for (const v of r.violations) L.push(`  ${[v.cell, v.file].filter(Boolean).join(' ') || '—'}: ${v.text}`);
  } else L.push('No structural violations.');
  for (const p of r.failing) L.push(...failText(r, p));
  if (r.notes.length) {
    L.push('NOTES:');
    for (const n of r.notes) L.push(`  ${[n.cell, n.file].filter(Boolean).join(' ') || '—'}: ${n.text}`);
  }
  const closed = r.measures.filter((m) => m.closed).length;
  const open = r.measures.filter((m) => !m.closed).map((m) => m.id);
  L.push(`Measures closed: ${closed}/${r.measures.length}${open.length ? ` (open: ${open.join(', ')})` : ''}`);
  if (r.blocked) L.push(`  No measure counts as closed: ${r.blocked}. Fix that first.`);
  if (!r.testsRun) L.push('Tests not run — measures are not verified. Run with --tests.');
  const stubs = count(r, STATUS.stub);
  if (stubs) L.push(`Stubs: ${stubs}`);
  if (r.next) L.push(`Next: ${r.next.id} ${r.next.name} — ${r.next.status}`);
  if (r.strict) L.push(r.strict.ok ? 'STRICT: accepted — every measure closed, every cell done.' : `STRICT: not accepted — ${r.strict.reasons.join('; ')}.`);
  return L.join('\n');
}

const HELP = `cells.mjs — checks cell headers against the code.
node cells.mjs [project-folder] [--tests] [--strict] [--print] [--graph] [--json]
  --tests   run each cell's tests (a Node test file needs at least one real passing test)
  --strict  acceptance: run the tests and exit 1 until every measure is closed and every cell is done
  --print   run the tests and write the cell table into AGENTS.md
  --graph   print the link graph as mermaid (with --json: as the "graph" field)
  --json    print the full report as JSON
  --help    print this text
Exit code: 0 no violations; 1 violations or failing tests (with --strict also: not accepted); 2 broken setup.
cells.json (optional, changed only by the owner): {"entry": [...], "skip": [...], "runners": {".py": "... {test}"}}`;

// You read the code this far, so here is a song.
const SONG = 'Especially for Alexander: https://youtu.be/OH63DZr4T5s';

const isMain = (() => {
  if (!process.argv[1]) return false;
  return isSelf(process.argv[1], SELF);
})();

if (isMain) {
  const a = process.argv.slice(2);
  if (a.length === 1 && a[0] === '--alexander') {
    console.log(SONG);
  } else if (a.includes('--help') || a.includes('-h')) {
    console.log(HELP);
  } else {
    const opts = { tests: a.includes('--tests') || a.includes('--print') || a.includes('--strict'), strict: a.includes('--strict'), print: a.includes('--print'), json: a.includes('--json'), graph: a.includes('--graph') };
    const unknown = a.filter((x) => x.startsWith('-') && !['--tests', '--strict', '--print', '--json', '--graph'].includes(x));
    const pos = a.filter((x) => !x.startsWith('-'));
    if (unknown.length || pos.length > 1) {
      console.error(`cells: unknown argument ${[...unknown, ...pos.slice(1)].join(' ')}\n${HELP}`);
      process.exitCode = 2;
    } else {
      const root = path.resolve(pos[0] || process.cwd());
      const r = check(root, opts);
      if (opts.print && !r.setupError) writeTable(root, r.u0File, tableBlock(r));
      if (opts.json) console.log(JSON.stringify(opts.graph && !r.setupError && !r.noCode ? { ...r, graph: graph(r) } : r, null, 2));
      else {
        console.log(report(r));
        if (opts.graph && !r.setupError && !r.noCode) console.log('\n' + graph(r));
      }
      process.exitCode = exitCode(r);
    }
  }
}
