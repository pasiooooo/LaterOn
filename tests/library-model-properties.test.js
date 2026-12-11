// node tests/library-model-properties.test.js [--bench [checkout]]
// Exercise the full-page Reading model without starting Chrome or touching storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const { createHash } = require('node:crypto');
const bench = process.argv[2] === '--bench';
const root = bench && process.argv[3] || path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'library.js'), 'utf8').replace(/\r\n/g, '\n');
const names = ['orderScope', 'scopeOrder', 'customOrderComparator', 'boardOrderIds', 'matchesReadFilter', 'boardGroups'];
const code = names.map(name => {
  const start = source.indexOf(`function ${name}(`), end = source.indexOf('\n}', start);
  assert(start >= 0 && end > start, `missing production function: ${name}`);
  return source.slice(start, end + 2);
}).join('\n');
const model = vm.runInNewContext(`let orders, items, projects, filter, activeProject, sort = 'custom';\n${code}\n` + `({
  order(rows, saved) { activeProject = 'all'; orders = { all: saved }; return scopeOrder(rows); },
  cards(rows, saved) { activeProject = 'all'; orders = { all: saved }; return rows.slice().sort(customOrderComparator(rows)); },
  boards(rows, list, mode, view) { items = rows; projects = list; filter = mode; activeProject = view; return boardGroups(); }
})`);
const plain = value => JSON.parse(JSON.stringify(value));
const ids = rows => Array.from(rows, row => row.id);
const same = (a, b) => assert.deepEqual(plain(a), plain(b));

// Declarative reference: retain the saved subsequence, then append the remaining
// items by descending time. Stable ties follow the original item order.
function referenceOrder(rows, saved) {
  const order = Array.isArray(saved) ? saved : [];
  return order.filter(id => rows.some(row => row.id === id)).concat(
    rows.filter(row => !order.includes(row.id)).sort((a, b) => b.savedAt - a.savedAt).map(row => row.id));
}
function referenceBoards(rows, projects, mode, view) {
  return projects.filter(p => !!p.archived === (view === 'archive')).flatMap(p => {
    const own = rows.filter(row => row.projectId === p.id);
    const items = own.filter(row => mode === 'all' || (row.status === 'done') === (mode === 'done'));
    return view === 'archive' || !own.length || items.length ? [{ id: p.id, name: p.name, note: p.note || '',
      cover: p.cover || '', pick: Array.isArray(p.coverPick) ? p.coverPick : [], items, own }] : [];
  });
}
function properties() {
  let seed = 0x2641dffe;
  const random = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  for (let run = 0; run < 500; run++) {
    const projects = Array.from({ length: random(7) }, (_, i) => ({ id: `p${i}`, name: `P${i}`,
      archived: !random(3), coverPick: random(3) ? [] : ['i0'], note: random(2) ? '' : 'note' }));
    const rows = Array.from({ length: random(24) }, (_, i) => ({ id: `i${i}`, projectId: random(5) ? `p${random(7)}` : null,
      status: ['unread', 'reading', 'done'][random(3)], savedAt: random(4) }));
    const saved = random(8) ? Array.from({ length: random(27) }, () => `i${random(29)}`) : null;
    const snapshot = JSON.stringify([projects, rows, saved]);
    const order = referenceOrder(rows, saved);
    same(model.order(rows, saved), order);
    const ranks = new Map(order.map((id, i) => [id, i]));
    same(ids(model.cards(rows, saved)), ids(rows.slice().sort((a, b) => ranks.get(a.id) - ranks.get(b.id))));
    for (const view of ['all', 'archive']) for (const mode of ['all', 'unread', 'done'])
      same(model.boards(rows, projects, mode, view), referenceBoards(rows, projects, mode, view));
    assert.equal(JSON.stringify([projects, rows, saved]), snapshot, 'rendering must not mutate persisted records');
  }
  // Counterexample to unconditional uniqueness: stored duplicates are retained.
  same(model.order([{ id: 'a', savedAt: 0 }], ['a', 'a']), ['a', 'a']);
  // Legacy/imported duplicate project IDs: preserve the last-match ordering and
  // the earlier groups appended by the original reader; do not repair storage here.
  const dup = [{ id: 'p', name: 'first' }, { id: 'p', name: 'last' }];
  same(model.boards([], dup, 'all', 'all').map(g => g.name), ['last', 'last', 'first']);

  // Machine-independent work budgets. Getters count data accesses, not time.
  const n = 500, projects = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}` }));
  let idReads = 0, projectReads = 0;
  const rows = Array.from({ length: n }, (_, i) => ({ get id() { idReads++; return `i${i}`; },
    get projectId() { projectReads++; return projects[i % projects.length].id; }, savedAt: n - i }));
  const saved = ids(rows).reverse(); idReads = 0;
  model.order(rows, saved); model.boards(rows, projects, 'all', 'all');
  assert(idReads <= 5 * n && projectReads <= 3 * n, `repeated scans: ${idReads} ID and ${projectReads} project reads for ${n} rows`);
  console.log('PASS 500 seeded order/board fixtures, duplicate-key counterexamples and linear membership budgets');
}
function measure(name, fn) {
  for (let i = 0; i < 2; i++) fn();
  const times = []; let result;
  for (let i = 0; i < 7; i++) { const start = performance.now(); result = fn(); times.push(performance.now() - start); }
  const digest = createHash('sha256').update(JSON.stringify(result)).digest('hex');
  return { name, median_ms: +times.slice().sort((a, b) => a - b)[3].toFixed(3), samples_ms: times.map(t => +t.toFixed(3)), digest };
}
if (bench) {
  for (const [n, p] of [[500, 12], [5000, 24], [20000, 240]]) {
    const projects = Array.from({ length: p }, (_, i) => ({ id: `p${i}`, name: `Project ${i}`, archived: i % 8 === 0 }));
    const rows = Array.from({ length: n }, (_, i) => ({ id: `item-${i}`, savedAt: (i * 1217) % n,
      projectId: i % 19 ? projects[i % p].id : null, status: i % 3 ? 'unread' : 'done' }));
    const saved = ['removed', ...ids(rows).filter((_, i) => i % 10).reverse()];
    for (const [name, run] of [['restore-order', () => model.order(rows, saved)], ['sort-cards', () => model.cards(rows, saved)],
      ['board-groups', () => model.boards(rows, projects, 'unread', 'all')]])
      console.log(JSON.stringify({ rows: n, projects: p, ...measure(name, run) }));
  }
} else properties();
