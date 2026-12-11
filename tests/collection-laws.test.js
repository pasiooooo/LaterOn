// WebDAV merge laws for real, validated record documents. No server or profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({ URL });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'webdav-sync-core.js'), 'utf8'), ctx);
const core = ctx.LaterOnSyncCore;
function version(id, stamp, name) {
  const doc = core.empty();
  doc.records.laterOnProjects[id] = name === null ? { stamp, deleted: true } : { stamp, deleted: false, value: { id, name } };
  return core.validate(doc);
}
const docs = [core.empty()];
for (const time of [1, 2]) for (const device of ['a', 'b']) for (const name of ['first', 'last', null])
  docs.push(version('p', [time, device], name));
docs.push(version('q', [1, 'a'], 'other'));
const original = JSON.stringify(docs);
for (const a of docs) {
  assert(core.equal(core.merge(a, core.empty()), a));
  assert(core.equal(core.merge(a, a), a));
  for (const b of docs) {
    const ab = core.merge(a, b);
    assert(core.equal(ab, core.merge(b, a)), 'replicas must agree on the canonical records');
    for (const c of docs) assert(core.equal(core.merge(ab, c), core.merge(a, core.merge(b, c))), 'grouping must not affect the merge');
  }
}
assert.equal(JSON.stringify(docs), original, 'merging must not modify its inputs');
const old = version('p', [1, 'z'], 'old'), deletion = version('p', [2, 'a'], null);
assert.equal(core.materialize(core.merge(old, deletion)).laterOnProjects.length, 0);
const recreated = version('p', [3, 'a'], 'new');
assert.equal(core.materialize(core.merge(deletion, recreated)).laterOnProjects[0].name, 'new');
// A minimal counterexample: maps converge, but enumeration follows insertion
// order. Byte identity is not a valid assertion about JSON.stringify(merge).
const q = docs.at(-1), pq = core.merge(old, q), qp = core.merge(q, old);
assert(core.equal(pq, qp));
assert.notEqual(JSON.stringify(pq), JSON.stringify(qp));
console.log(`PASS ${docs.length ** 3} WebDAV merge triples, deletion ordering and serialization counterexample`);
