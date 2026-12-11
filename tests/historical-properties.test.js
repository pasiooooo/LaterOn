// Run with: node tests/historical-properties.test.js (no browser or npm dependencies).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const scripts = new Map();
const flags = [false, true];
const range = n => Array.from({ length: n }, (_, i) => i);
const product = (...axes) => axes.reduce((rows, axis) => rows.flatMap(row => axis.map(x => [...row, x])), [[]]);
const permute = xs => xs.length ? xs.flatMap((x, i) => permute(xs.filter((_, j) => i !== j)).map(p => [x, ...p])) : [[]];
const clone = structuredClone;
const noop = () => {};
const turn = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const NOW = Date.UTC(2026, 6, 20, 12), DAY = 86400000;
const clock = now => class extends Date { static now() { return now(); } };

function property(title, inputs, check) {
  test(title, { timeout: 30000 }, async t => {
    for (const [i, row] of inputs.entries()) {
      try { await check(...row); }
      catch (cause) { throw new Error(`${title}, case ${i + 1}: ${JSON.stringify(row)}`, { cause }); }
    }
    t.diagnostic(`${inputs.length} generated cases`);
  });
}

// Isolated pages do not run library.js/sidepanel.js startup. Select intact declarations
// or event registrations from disk, without replacing any part of their bodies.
function load(ctx, file, first = '', after = '') {
  const key = JSON.stringify([file, first, after]);
  if (!scripts.has(key)) {
    const text = '\n' + fs.readFileSync(path.join(root, file), 'utf8');
    const a = first ? text.indexOf('\n' + first) : 0;
    const b = after ? text.indexOf('\n' + after, a + 1) : text.length;
    assert.ok(a >= 0 && b > a, `Cannot locate ${file}: ${first} .. ${after}`);
    scripts.set(key, new vm.Script(text.slice(a, b), { filename: file, lineOffset: text.slice(0, a).split('\n').length - 2 }));
  }
  return scripts.get(key).runInContext(ctx);
}
function event() {
  const listeners = [];
  return { listeners, addListener(fn) { listeners.push(fn); }, emit(...args) { listeners.forEach(fn => fn(...args)); } };
}
function storage(data) {
  return { data, async get(keys) {
    const names = keys == null ? Object.keys(data) : [].concat(keys);
    return clone(Object.fromEntries(names.filter(k => Object.hasOwn(data, k)).map(k => [k, data[k]])));
  }, async set(patch) { Object.assign(data, clone(patch)); }, async remove(keys) { for (const k of [].concat(keys)) delete data[k]; } };
}
function classes() {
  const set = new Set();
  return { has: name => set.has(name), add: name => set.add(name), remove: (...names) => names.forEach(n => set.delete(n)),
    toggle(name, force) { if (force) set.add(name); else set.delete(name); } };
}
async function worker() {
  let seq = 0;
  const data = { laterOnItems: [], laterOnCleanupV165: true }, session = {}, menus = [], panelCalls = [];
  const chrome = { storage: { local: storage(data), session: storage(session), onChanged: event() },
    tabs: { onUpdated: event(), onRemoved: event(), onActivated: event() }, scripting: {},
    runtime: { onMessage: event(), onInstalled: event(), onStartup: event(), getURL: p => `chrome-extension://fixture/${p}` },
    commands: { onCommand: event() }, alarms: { onAlarm: event(), get: async () => ({}), create: noop, clear: noop },
    contextMenus: { onClicked: event(), create: options => menus.push(clone(options)), removeAll(cb) { menus.length = 0; cb(); } },
    sidePanel: { async setPanelBehavior(options) { panelCalls.push(clone(options)); } } };
  const ctx = vm.createContext({ chrome, URL, Date: clock(() => NOW), crypto: { randomUUID: () => `fixture-${++seq}` }, setTimeout, clearTimeout,
    // Other worker subsystems would schedule unrelated alarms. Load only the real dependencies used here.
    importScripts(...files) { for (const f of files) if (['url-utils.js', 'page-metadata.js', 'tab-batch-background.js'].includes(f)) load(ctx, f); } });
  load(ctx, 'background.js');
  await turn(); // let startup cleanup and toolbar/menu setup finish before populating fixtures
  ctx.showActionFeedback = ctx.showPagePills = ctx.notifyTab = async () => {};
  return { ctx, chrome, data, session, menus, panelCalls };
}
const page = id => ({ id, title: `Article ${id}`, url: `https://reader.test/${id}`, source: 'Journal',
  description: `Abstract ${id}`, image: `https://media.test/${id}.jpg`, status: 'unread' });

property('H01 Reading reuses one video across URL forms without navigating the tab',
  product(['Aa0_-bcD123', '9xyZA_-b456'], ['watch', 'mobile', 'short', 'shorts', 'live', 'embed'], flags), async (id, form, exclude) => {
    const other = id === 'Aa0_-bcD123' ? '9xyZA_-b456' : 'Aa0_-bcD123';
    const watch = `https://youtube.com/watch?v=${id}`;
    const href = ({ watch: `https://www.youtube.com/watch?list=L&v=${id}&index=7`, mobile: `https://m.youtube.com/watch?v=${id}&t=9`,
      short: `https://youtu.be/${id}?t=3`, shorts: `https://youtube.com/shorts/${id}`, live: `https://youtube.com/live/${id}/`,
      embed: `https://www.youtube.com/embed/${id}?start=6` })[form];
    const rows = [{ id: 1, url: `https://youtube.com/watch?v=${other}`, active: true }, { id: 2, pendingUrl: href, windowId: 20 },
      { id: 3, url: watch + '&t=14', active: true, windowId: 30 }, { id: 4, url: 'https://youtube.com/playlist?list=L' }];
    const calls = [], ctx = vm.createContext({ URL, chrome: { tabs: { query: async () => clone(rows), update: async (...args) => calls.push(clone(args)) },
      windows: { update: async (...args) => calls.push(clone(args)) } } });
    load(ctx, 'url-utils.js'); load(ctx, 'tab-navigation.js');
    assert.equal(ctx.LaterOnUrl.normalize(href), watch);
    const match = await ctx.LaterOnTabs.findOpen(href, { excludeTabId: exclude ? 3 : -1 });
    assert.equal(match.id, exclude ? 2 : 3);
    await ctx.LaterOnTabs.activate(match);
    assert.deepEqual(calls, [[match.id, { active: true }], [match.windowId, { focused: true }]]);
    assert.equal((await ctx.LaterOnTabs.findOpen(rows[3].url)).id, 4);
    assert.equal(await ctx.LaterOnTabs.findOpen('https://youtube.com/playlist?list=other'), null);
  });

property('H02 toolbar lifecycle and localized menus survive overlapping refreshes',
  product(permute(['startup', 'install', 'settings']), ['en', 'zh-CN']), async (order, lang) => {
    const { chrome, data, menus, panelCalls } = await worker();
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    assert.equal(manifest.action.default_popup, undefined); assert.equal(manifest.side_panel.default_path, 'sidepanel.html');
    data.laterOnSettings = { language: lang };
    for (const step of order) {
      if (step === 'settings') chrome.storage.onChanged.emit({ laterOnSettings: {} }, 'local');
      else chrome.runtime[step === 'install' ? 'onInstalled' : 'onStartup'].emit();
    }
    await turn();
    assert.deepEqual(panelCalls, Array.from({ length: 3 }, () => ({ openPanelOnActionClick: true })));
    assert.deepEqual(menus.map(m => m.id), ['lateron-save-page', 'lateron-save-selected-tabs', 'lateron-save-tab-group', 'lateron-save-all-tabs']);
    assert.deepEqual(menus.map(m => m.title), lang === 'en' ? ['Add this page to LaterOn', 'Add selected tabs to LaterOn', 'Add this tab group to LaterOn', 'Add all tabs in this window to LaterOn']
      : ['添加此页面到 LaterOn', '添加所选全部网页到 LaterOn', '添加当前标签组所有网页到 LaterOn', '添加本窗口所有标签页到 LaterOn']);
    for (const m of menus) assert.deepEqual([...m.contexts].sort(), ['action', 'page']);
  });

property('H03 menu and shortcut snapshot the invoking selection, group or window',
  product(['page', 'selected', 'group', 'window'], ['menu', 'shortcut'], flags, flags), async (scope, trigger, grouped, multiple) => {
    const { ctx, chrome, data, session } = await worker();
    data.laterOnSettings = { askFolderOnSingle: true, askFolderOnSingleOptIn: true };
    const tab = (id, index, windowId, groupId, highlighted) => ({ id, index, windowId, groupId, highlighted, url: `https://reader.test/${id}` });
    const here = tab(1, 2, 7, grouped ? 4 : -1, true);
    const rows = [tab(6, 0, 8, 4, true), here, tab(3, 0, 7, 4, false), tab(4, 1, 7, 1, multiple), tab(9, 4, 7, -1, false), { ...tab(5, 3, 7, 4, multiple), url: 'about:blank' }];
    chrome.tabs.query = async q => clone(rows.filter(row => Object.entries(q).every(([key, val]) => row[key] === val)));
    ctx.showPickerOverlay = async () => true; // observe the real stored snapshot, not the eventual renderer
    const menu = { page: 'page', selected: 'selected-tabs', group: 'tab-group', window: 'all-tabs' };
    const command = { page: 'quick-save', selected: 'save-all-tabs', group: 'toggle-translation', window: 'save-window-tabs' };
    if (trigger === 'menu') await ctx.handleContextMenu({ menuItemId: 'lateron-save-' + menu[scope] }, here);
    else await ctx.handleCommand(command[scope], here);
    rows.forEach(row => { row.highlighted = false; row.groupId = -1; row.url = 'https://changed.test/'; });
    const want = { page: [1], selected: multiple ? [4, 1] : [1], group: grouped ? [3, 1] : [], window: [3, 4, 1, 9] }[scope];
    assert.deepEqual((session.laterOnPendingBatch?.tabs || []).map(t => [t.id, t.url]), want.map(id => [id, `https://reader.test/${id}`]));
    assert.deepEqual(data.laterOnItems, []);
  });

async function pickerDelivery(order, withRetry = false) {
    const { ctx, chrome } = await worker();
    const document = new EventTarget(), nodes = new Map(), opened = [], tasks = {};
    document.getElementById = id => nodes.get(id);
    document.createElement = () => ({ remove() { nodes.delete(this.id); } });
    document.documentElement = { appendChild: node => nodes.set(node.id, node) };
    const window = { openFolderPicker(options) { opened.push(options.pages[0].title); nodes.set('lateron-folder-picker', { shadowRoot: {} }); } };
    const content = vm.createContext({ document, window, CustomEvent: Event });
    let fileRun = 0;
    chrome.scripting.executeScript = async spec => {
      if (!spec.files && !spec.args) return [{ result: vm.runInContext(`(${spec.func})()`, content) }];
      const gate = deferred();
      tasks[spec.files ? `files${++fileRun}` : (spec.args[0].pages[0].title === 'first' ? 'payload1' : 'payload2')] = gate;
      await gate.promise;
      if (spec.files) {
        assert.ok(spec.files.includes('content-folder-picker.js')); load(content, 'content-folder-picker.js');
      } else { content.args = clone(spec.args); vm.runInContext(`(${spec.func})(...args)`, content); }
      return [{ result: true }];
    };
    const tab = { id: 12, url: 'https://reader.test/' };
    const runs = ['first', 'second'].map(title => {
      const tabs = [{ ...tab, title }];
      return withRetry ? ctx.askFolderThenSave({ activeTab: tab, tabs }).then(reply => reply.ok) : ctx.showPickerOverlay(tab, { tabs });
    });
    await turn(); assert.equal(Object.keys(tasks).length, 4);
    for (const task of order) { tasks[task].resolve(); await turn(); }
    assert.deepEqual(await Promise.all(runs), [false, true]);
    assert.equal(Object.keys(tasks).length, 4, 'a superseded request must not inject again');
    return opened;
}
const pickerOrders = permute(['payload1', 'files1', 'payload2', 'files2']);
property('H04 a late picker injection cannot replace the newer request', product(pickerOrders), async order => {
  const opened = await pickerDelivery(order);
  assert.equal(opened.at(-1), 'second'); assert.equal(opened.filter(name => name === 'second').length, 1);
});
property('H04r a superseded save must not retry over a successful newer picker',
  [[['files1', 'files2', 'payload1', 'payload2']]], async order => {
    assert.equal((await pickerDelivery(order, true)).at(-1), 'second');
  });

property('H05 modal keyboard capture ends after the held closing key',
  product(['KeyS', 'Enter', 'Escape', 'Tab'], ['release', 'removed'], flags), (code, close, reinject) => {
    const window = new EventTarget(), ctx = vm.createContext({ window }); load(ctx, 'picker-keyboard-guard.js');
    if (reinject) load(ctx, 'picker-keyboard-guard.js');
    const pageEvents = [], modalEvents = [];
    for (const type of ['keydown', 'keypress', 'keyup']) window.addEventListener(type, e => pageEvents.push(e.code));
    let open = true;
    const release = window.LaterOnPickerKeyboard.capture(e => modalEvents.push(e.type), () => open);
    function send(type, key) { const e = Object.assign(new Event(type, { cancelable: true }), { key, code: key }); window.dispatchEvent(e); return e.defaultPrevented; }
    assert.equal(send('keydown', code), false); assert.equal(send('keypress', code), false);
    if (close === 'release') release(); else open = false;
    assert.equal(send('keyup', 'OtherKey'), false); // an unrelated key is not held
    assert.equal(send('keyup', code), true); assert.equal(send('keydown', code), false);
    assert.deepEqual(modalEvents, ['keydown', 'keypress']); assert.deepEqual(pageEvents, ['OtherKey', code]);
  });

property('H06 concurrent item writes follow request order and a failed deletion is retryable',
  product(permute(['add', 'edit', 'delete']), flags), async (order, fail) => {
    const { ctx, chrome, data } = await worker();
    Object.assign(data, { laterOnItems: [page('a'), page('b')], laterOnCovers: { a: 'cover-a', b: 'cover-b' },
      laterOnOrder: { all: ['b', 'a'], work: ['a'] }, laterOnCurrentItem: 'a' });
    const set = chrome.storage.local.set; let refuse = fail;
    chrome.storage.local.set = async patch => { if ('laterOnCovers' in patch && refuse) { refuse = false; throw Error('storage refused'); } await set(patch); };
    const remove = () => ctx.mutateItems({ operation: 'delete', ids: ['a', 'missing', 'a'] });
    const outcomes = await Promise.allSettled(order.map(op => op === 'delete' ? remove() : op === 'edit'
      ? ctx.mutateItems({ operation: 'update', ids: ['a'], patch: { title: 'Edited' } }) : ctx.saveItem(page('c'), { silent: true })));
    assert.deepEqual(outcomes.map(r => r.status), order.map(op => fail && op === 'delete' ? 'rejected' : 'fulfilled'));
    assert.equal(outcomes[order.indexOf('edit')].value.affected, !fail && order.indexOf('delete') < order.indexOf('edit') ? 0 : 1);
    if (fail) {
      assert.deepEqual(data.laterOnItems.map(p => p.title), ['Article c', 'Edited', 'Article b']);
      assert.deepEqual(data.laterOnCovers, { a: 'cover-a', b: 'cover-b' }); assert.deepEqual(data.laterOnOrder, { all: ['b', 'a'], work: ['a'] });
      assert.equal(data.laterOnCurrentItem, 'a'); assert.equal((await remove()).affected, 1);
    }
    assert.deepEqual(data.laterOnItems.map(p => p.url), [page('c').url, page('b').url]);
    assert.deepEqual(data.laterOnCovers, { b: 'cover-b' }); assert.deepEqual(data.laterOnOrder, { all: ['b'], work: [] }); assert.equal(data.laterOnCurrentItem, null);
  });

const retentions = [[null, null], ['', null], ['  ', null], [-1, null], [0.5, null], ['later', null], [false, null], [0, 0], ['0', 0], [1, 1], ['3', 3], [181, 181]];
property('H07 retention removes only eligible read pages and their dependent state', product(retentions, flags), async ([raw, days], currentDone) => {
  const { ctx, data } = await worker();
  const rows = product(['unread', 'reading', 'done', 'legacy-read', 'legacy-unread'], [null, 0, DAY - 1, DAY, DAY + 1, 3 * DAY, 181 * DAY]);
  const items = rows.map(([status, age], i) => ({ ...page(`s${i}`), status: status.startsWith('legacy') ? undefined : status,
    read: status === 'legacy-read' || status === 'unread', doneAt: age === null ? null : NOW - age }));
  const ids = items.map(p => p.id), current = currentDone ? 's17' : 's3';
  Object.assign(data, { laterOnItems: items, laterOnSettings: { autoCleanDays: raw }, laterOnCurrentItem: current,
    laterOnCovers: Object.fromEntries(ids.map(id => [id, id])), laterOnOrder: { all: [...ids].reverse() }, laterOnProjects: [{ id: 'work' }] });
  const kept = ids.filter((id, i) => {
    const [status, age] = rows[i]; return days === null || !['done', 'legacy-read'].includes(status) || (days !== 0 && (age === null || age < days * DAY));
  });
  assert.equal(await ctx.purgeExpiredItems(), ids.length - kept.length);
  assert.deepEqual(data.laterOnItems.map(p => p.id), kept); assert.deepEqual(Object.keys(data.laterOnCovers), kept);
  assert.deepEqual(data.laterOnOrder.all, [...kept].reverse()); assert.equal(data.laterOnCurrentItem, kept.includes(current) ? current : null);
  assert.deepEqual(data.laterOnProjects, [{ id: 'work' }]);
  await ctx.mutateItems({ operation: 'update', ids: ['s3'], patch: { status: 'done' } });
  assert.equal(data.laterOnItems.some(p => p.id === 's3'), days !== 0);
});

const locations = ['new', '', 'work', 'other', 'archive', 'gone'];
property('H08 picker membership and batch results count pre-existing pages, not tabs',
  product(locations, locations, ['abba', 'baab'], ['', 'work']), async (a, b, sequence, destination) => {
    const { ctx, data, chrome } = await worker();
    const origin = { a, b }, logical = [...new Set(sequence)];
    data.laterOnProjects = ['work', 'other', 'archive'].map(id => ({ id, name: id, archived: id === 'archive' }));
    data.laterOnItems = logical.filter(k => origin[k] !== 'new').map(k => ({ ...page(k), projectId: origin[k] || null }));
    const before = clone(data.laterOnItems), seen = [], reads = [];
    const tabs = [...sequence].map((k, i) => ({ ...page(k), id: 20 + i, url: `https://${i % 2 ? 'www.' : ''}reader.test/${k}/?utm_source=${i}#part${i}`,
      description: sequence.indexOf(k) === i ? '' : `More about ${k}`, titleFrom: 'dom-headline' }));
    chrome.scripting.executeScript = async spec => {
      if (spec.args) seen.push(clone(spec.args[0]));
      if (spec.files?.includes('content-metadata.js')) {
        reads.push(spec.target.tabId); return [{ result: tabs.find(t => t.id === spec.target.tabId) }];
      }
      return [{ result: true }];
    };
    assert.equal(await ctx.showPickerOverlay(tabs[0], { tabs }), true);
    assert.deepEqual(data.laterOnItems, before);
    const [view] = seen, saved = logical.filter(k => origin[k] !== 'new'), added = logical.filter(k => origin[k] === 'new');
    assert.equal(view.saveContext.total, 2); assert.equal(view.saveContext.savedCount, saved.length); assert.equal(view.saveContext.newCount, added.length);
    assert.equal(view.saveContext.sameProjectId, a === b && a !== 'new' ? a : null);
    assert.equal(view.selected, a === b && ['work', 'other'].includes(a) ? a : '');
    assert.deepEqual(view.pages.map(p => [p.url, p.saved, p.projectId]), tabs.map((t, i) => {
      const owner = origin[sequence[i]]; return [t.url, owner !== 'new', owner === 'new' ? undefined : owner];
    }));
    const counts = Object.fromEntries([...new Set(saved.map(k => origin[k]))].map(id => [id, saved.filter(k => origin[k] === id).length]));
    assert.deepEqual(Object.fromEntries(view.saveContext.groups.map(g => [g.projectId, g.count])), counts);
    for (const group of view.saveContext.groups) {
      assert.equal(!!group.archived, group.projectId === 'archive'); assert.equal(!!group.missing, group.projectId === 'gone');
    }
    assert.deepEqual(view.folders.map(f => [f.id, f.matchedCount]), ['', 'work', 'other'].map(id => [id, counts[id] || 0]));
    const result = await ctx.runBatchSave({ tabs, projectId: destination || null });
    assert.deepEqual([result.ok, result.added, result.duplicated, result.moved, result.degraded],
      [true, added.length, saved.length, saved.filter(k => origin[k] !== destination).length, 0]);
    assert.deepEqual(reads, tabs.map(t => t.id));
    assert.deepEqual(data.laterOnItems.map(p => p.url), [...added.map(k => tabs[sequence.indexOf(k)].url), ...before.map(p => p.url)]);
    assert.deepEqual(data.laterOnItems.map(p => p.description), [...added.map(k => `More about ${k}`), ...before.map(p => p.description)]);
    assert.ok(data.laterOnItems.every(p => p.projectId === (destination || null)));
  });

property('H09 deletion confirmation preserves the selection until the write succeeds',
  product([1, 3, 5, 7], ['cancel', 'refused', 'committed']), async (mask, outcome) => {
    const { ctx: bg, data, chrome } = await worker();
    const ids = ['a', 'b', 'c'], picked = ids.filter((_, i) => mask & (1 << i)), selectedIds = new Set();
    data.laterOnItems = ids.map(page);
    const cards = ids.map(id => { const check = { checked: false }; return { id, check, classList: classes(), querySelector: () => check }; });
    const grid = { classList: classes(), children: cards, querySelectorAll(q) {
      if (q === '.card.selected') return cards.filter(c => c.classList.has('selected'));
      if (q === '.select-check:checked') return cards.map(c => c.check).filter(c => c.checked);
      throw Error(q);
    } };
    const confirm = deferred(), doc = { querySelector: () => null, addEventListener(type, fn) { this[type] = fn; } };
    const attempts = [];
    const ctx = vm.createContext({ grid, selectedIds, selectMode: false, document: doc, tr: k => k, showToast: noop,
      LaterOnDialog: { confirm: () => confirm.promise }, async commitItemMutation(operation, targets) {
        attempts.push([...targets]); try { return await bg.mutateItems({ operation, ids: [...targets] }); } catch { return null; }
      } });
    load(ctx, 'library.js', 'function clearSelection(', 'document.querySelector("#selectMode")?.addEventListener');
    ctx.setSelectMode(true); cards.forEach(c => { if (picked.includes(c.id)) ctx.toggleSelect(c.id, c); });
    const pending = ctx.bulkDelete();
    doc.pointerdown({ target: { closest: selectors => selectors.split(', ').includes('.lod-root') ? {} : null } });
    assert.deepEqual([...selectedIds], picked); assert.deepEqual(attempts, []);
    if (outcome === 'refused') chrome.storage.local.set = async () => { throw Error('storage refused'); };
    confirm.resolve(outcome !== 'cancel'); await pending;
    const remain = outcome === 'committed' ? [] : picked;
    assert.deepEqual(attempts, outcome === 'cancel' ? [] : [picked]); assert.deepEqual([...selectedIds], remain);
    assert.deepEqual(cards.filter(c => c.classList.has('selected')).map(c => c.id), remain);
    assert.deepEqual(cards.filter(c => c.check.checked).map(c => c.id), remain);
    assert.equal(ctx.selectMode, outcome !== 'committed');
    assert.deepEqual(data.laterOnItems.map(p => p.id), outcome === 'committed' ? ids.filter(id => !picked.includes(id)) : ids);
  });

property('H10 sidebar deletion requires a loaded dialog and an affirmative answer',
  product(['ready', 'load-failed'], flags, ['a', 'b', 'absent']), async (dialog, yes, id) => {
    const calls = [], ctx = vm.createContext({ items: [page('a'), page('b')], status: {}, tr: k => k,
      async ensureDialogLoaded() { calls.push('load'); if (dialog === 'load-failed') throw Error('fixture'); },
      window: { LaterOnDialog: { async confirm() { calls.push('ask'); return yes; } } },
      async commitItemMutation(op, ids) { calls.push([op, ...ids]); } });
    load(ctx, 'sidepanel.js', 'async function deleteItem(', 'function formatTime('); await ctx.deleteItem(id);
    assert.deepEqual(calls, id === 'absent' ? [] : dialog === 'load-failed' ? ['load'] : ['load', 'ask', ...(yes ? [['delete', id]] : [])]);
    if (id !== 'absent' && dialog === 'load-failed') assert.equal(ctx.status.textContent, 'operationFailed');
  });

property('H11 failed cover writes leave both views on the last committed value',
  product(['library.js', 'sidepanel.js'], range(8)), async (file, failures) => {
    const initial = { a: 'old', b: 'keep' }; let durable = clone(initial), reject, notices = 0;
    const ctx = vm.createContext({ covers: clone(initial), COVERS_KEY: 'covers', tr: k => k, status: { set textContent(k) { assert.equal(k, 'operationFailed'); notices++; } },
      showToast(k) { assert.equal(k, 'operationFailed'); notices++; }, chrome: { storage: { local: { async set(p) {
        if (reject) throw Error('storage refused'); durable = clone(p.covers);
      } } } } });
    load(ctx, file, 'async function saveCovers(', file === 'library.js' ? 'function nextStatus(' : 'function applyThumb(');
    let model = initial, errors = 0;
    for (const [i, next] of [{ b: 'keep' }, { a: 'new', b: 'keep' }, { a: 'new' }, {}].entries()) {
      reject = !!(failures & (1 << i)); if (reject) errors++; else model = next;
      assert.equal(await ctx.saveCovers(next), !reject); assert.deepEqual(ctx.covers, model); assert.deepEqual(durable, model); assert.equal(notices, errors);
    }
  });

property('H12 archiving keeps pages; confirming project deletion removes only its members',
  product(range(8), flags, flags), async (mask, yes, focusMember) => {
    const ids = ['a', 'b', 'c'], members = ids.filter((_, i) => mask & (1 << i));
    const projects = [{ id: 'work', name: 'Work' }, { id: 'other', name: 'Other' }];
    const data = { projects, items: ids.map(id => ({ ...page(id), projectId: members.includes(id) ? 'work' : 'other' })),
      covers: Object.fromEntries(ids.map(id => [id, id])), orders: { all: [...ids].reverse(), work: members, other: ids.filter(id => !members.includes(id)) },
      current: focusMember ? members[0] || null : 'elsewhere' };
    const old = clone(data), routes = [];
    const ctx = vm.createContext({ ...clone(data), activeProject: 'work', currentItemId: data.current, PROJECTS_KEY: 'projects', STORAGE_KEY: 'items',
      COVERS_KEY: 'covers', ORDER_KEY: 'orders', CURRENT_ITEM_KEY: 'current', ACTIVE_PROJECT_KEY: 'active', chrome: { storage: { local: storage(data) } },
      LaterOnDialog: { confirm: async () => yes }, selectProject: id => routes.push(id), tr: k => k, render: noop, renderProjects: noop, showToast: noop });
    load(ctx, 'library.js', 'async function toggleProjectArchive(', 'function openFolderMenu(');
    await ctx.toggleProjectArchive('work'); assert.equal(data.projects[0].archived, true); assert.deepEqual(data.items, old.items);
    await ctx.toggleProjectArchive('work'); assert.equal(data.projects[0].archived, false); assert.deepEqual(routes, ['archive', 'work']);
    await ctx.deleteProject('work');
    const keep = yes ? ids.filter(id => !members.includes(id)) : ids;
    assert.deepEqual(data.items.map(x => x.id), keep); assert.deepEqual(Object.keys(data.covers), keep);
    assert.deepEqual(data.orders.all, [...keep].reverse()); assert.equal('work' in data.orders, !yes);
    assert.deepEqual(data.projects.map(p => p.id), yes ? ['other'] : ['work', 'other']);
    assert.equal(data.current, yes && members.includes(old.current) ? null : old.current);
  });

property('H13 project reveal moves the horizontal strip just far enough',
  product([32, 64, 128], [0, 20, 72], [0, 9, 33, 99, 145], [1, 13]), (width, start, left, size) => {
    const extent = 160, max = extent - width, initial = Math.min(start, max);
    const strip = { clientWidth: width, scrollWidth: extent, scrollLeft: initial, getBoundingClientRect: () => ({ left: 11 }),
      querySelector: () => ({ getBoundingClientRect: () => ({ left: 11 + left - strip.scrollLeft, right: 11 + left + size - strip.scrollLeft }) }) };
    const ctx = vm.createContext({ document: { querySelector: () => strip } });
    load(ctx, 'sidepanel.js', 'function ensureActiveProjectVisible(', 'function normalizeProject(');
    // Enumerate physical scroll offsets. Prefer the smallest missing margin, then the least movement.
    const missing = s => Math.max(0, s + 8 - left) + Math.max(0, left + size + 8 - (s + width));
    const best = range(max + 1).sort((x, y) => missing(x) - missing(y) || Math.abs(x - initial) - Math.abs(y - initial))[0];
    ctx.ensureActiveProjectVisible(); assert.equal(strip.scrollLeft, best);
    ctx.ensureActiveProjectVisible(); assert.equal(strip.scrollLeft, best);
  });

property('H14 saving from the panel binds the request and reply to the clicked tab',
  product(flags, flags, flags), async (switched, closed, ask) => {
    const { ctx: bg, data, session, chrome } = await worker();
    data.laterOnSettings = { askFolderOnSingle: ask, askFolderOnSingleOptIn: ask };
    const shown = { ...page('one'), id: 7 }, next = { ...page('two'), id: 8 }, gate = deferred(), gets = [], labels = [];
    chrome.tabs.get = async id => { gets.push(id); await gate.promise; if (closed && id === 7) throw Error('closed'); return id === 7 ? shown : next; };
    chrome.tabs.query = async () => [next]; bg.showPickerOverlay = async () => true;
    chrome.scripting.executeScript = async () => [{ result: { ...shown, titleFrom: 'dom-headline' } }];
    chrome.runtime.sendMessage = msg => new Promise(resolve => chrome.runtime.onMessage.emit(msg, {}, resolve));
    const button = { addEventListener(type, fn) { this[type] = fn; } };
    const ctx = vm.createContext({ currentItem: shown, currentItemId: null, currentTabId: 7, saveButton: button, status: { textContent: 'before' },
      syncSaveButtonState: saved => labels.push(saved), chrome, tr: k => k });
    load(ctx, 'sidepanel.js', 'saveButton.addEventListener("click"', 'document.querySelector("#openLibrary")');
    const request = button.click(); if (switched) { ctx.currentTabId = 8; ctx.currentItem = next; }
    gate.resolve(); await request;
    assert.deepEqual(gets, [7]); assert.deepEqual(data.laterOnItems.map(it => it.url), !ask && !closed ? [shown.url] : []);
    assert.deepEqual((session.laterOnPendingBatch?.tabs || []).map(t => t.id), ask && !closed ? [7] : []);
    assert.deepEqual(labels, !switched && !closed && !ask ? [true] : []);
    if (switched) assert.equal(ctx.status.textContent, 'before');
  });

property('H15 shared metadata coalesces readers and rejects late documents',
  product(['reload', 'navigate', 'close'], flags, [1, 3]), async (change, oldFirst, readers) => {
    const tab = { id: 2, url: 'https://reader.test/start', title: 'Start', status: 'complete' }, session = storage({});
    const jobs = []; let removed = false;
    const chrome = { storage: { session }, tabs: { onUpdated: event(), onRemoved: event(), async get() { if (removed) throw Error('closed'); return { ...tab }; } } };
    const ctx = vm.createContext({ chrome, Date: clock(() => NOW), extractTabMetadataById() {
      const job = deferred(); jobs.push(job); const metadata = { url: tab.url, title: `generation ${jobs.length}`, image: 'image', description: 'abstract', projectId: 'work' };
      return job.promise.then(() => ({ ok: true, metadata }));
    } });
    load(ctx, 'current-page-background.js'); const api = ctx.LaterOnCurrentPageMetadata;
    const old = range(readers).map(() => api.get(2)); await turn(); assert.equal(jobs.length, 1);
    if (change === 'close') { removed = true; chrome.tabs.onRemoved.emit(2); }
    else if (change === 'navigate') { tab.url += '/next'; chrome.tabs.onUpdated.emit(2, { url: tab.url }); }
    else { chrome.tabs.onUpdated.emit(2, { status: 'loading' }); chrome.tabs.onUpdated.emit(2, { status: 'complete' }); }
    const current = api.get(2); await turn(); assert.equal(jobs.length, removed ? 1 : 2);
    for (const j of oldFirst ? jobs : [...jobs].reverse()) { j.resolve(); await turn(); }
    for (const r of await Promise.all(old)) assert.deepEqual(clone(r), { ok: false, stale: true });
    const result = await current;
    if (removed) { assert.equal(result.ok, false); assert.deepEqual(session.data, {}); }
    else {
      assert.deepEqual(clone(result.metadata), { url: tab.url, title: 'generation 2', image: 'image', description: 'abstract' });
      assert.deepEqual(clone((await api.get(2)).metadata), clone(result.metadata)); assert.equal(jobs.length, 2);
    }
  });

property('H16 import enrichment never opens tabs or overwrites intervening edits',
  product(['absent', 'complete', 'discarded', 'navigated'], ['leave', 'edit', 'delete']), async (state, change) => {
    const { ctx, chrome, data } = await worker();
    const url = 'https://reader.test/import', tab = { ...page('import'), id: 6, url, status: 'complete', discarded: state === 'discarded' };
    const record = { id: 'import', url, projectId: 'work', status: 'reading' }, tabWrites = [], gets = [];
    data.laterOnItems = [record];
    chrome.tabs.query = async () => state === 'absent' ? [] : [clone(tab)];
    for (const op of ['create', 'update', 'remove']) chrome.tabs[op] = async () => { tabWrites.push(op); };
    chrome.tabs.get = async () => ({ ...tab, url: state === 'navigated' ? url + '/other' : url });
    const intervene = () => {
      if (change === 'edit') Object.assign(record, { titleEdited: true, title: 'My title' });
      if (change === 'delete') data.laterOnItems = [];
    };
    chrome.scripting.executeScript = async () => { intervene(); return [{ result: { ...tab, title: 'Rendered title', titleFrom: 'dom-headline', favicon: url + '.ico' } }]; };
    ctx.fetch = async (href, options) => {
      gets.push([href, options.credentials]); intervene(); return { url, ok: true, headers: { get: () => 'text/html' },
        text: async () => '<title>Static title</title><meta name="description" content="Static abstract"><link rel="image_src" href="/import.jpg">' };
    };
    load(ctx, 'import-metadata-background.js');
    const api = ctx.LaterOnImportMetadata;
    data[api.KEY] = clone(api.enqueue(null, [record, record]).state);
    await api.kick(); await turn();
    assert.deepEqual(tabWrites, []); assert.deepEqual(gets, state === 'complete' ? [] : [[url, 'omit']]);
    assert.equal(data[api.KEY].phase, 'complete'); assert.equal(data[api.KEY].completed, 1); assert.deepEqual(data[api.KEY].pending, []);
    if (change === 'delete') { assert.deepEqual(data.laterOnItems, []); return; }
    const [it] = data.laterOnItems;
    assert.deepEqual([it.url, it.projectId, it.status, it.title, it.image, it.description], [url, 'work', 'reading',
      change === 'edit' ? 'My title' : state === 'complete' ? 'Rendered title' : 'Static title',
      state === 'complete' ? tab.image : url + '.jpg', state === 'complete' ? tab.description : 'Static abstract']);
  });

property('H17 bookmark previews choose the best available static cover and respect a refused guard',
  product(range(32), flags), async (mask, allowed) => {
    const names = ['meta.jpg', 'link.jpg', 'structured.jpg', 'poster.jpg', 'body.jpg'];
    const tags = ['<meta property="og:image:secure_url" content="meta.jpg">', '<link rel="image_src" href="link.jpg">',
      '<script type="application/ld+json">{"image":{"contentUrl":"structured.jpg"}}</script>',
      '<video poster="poster.jpg"></video>', '<img width="640" height="360" data-src="body.jpg">'];
    const html = '<base href="/images/"><meta property="og:image" content="logo.png"><meta name="description" content="Summary">' +
      tags.filter((_, i) => mask & (1 << i)).reverse().join('');
    const url = 'https://reader.test/paper', calls = [], opts = [];
    const ctx = vm.createContext({ URL, TextDecoder, AbortController, btoa, setTimeout, clearTimeout,
      chrome: { storage: { local: storage({}) } }, async fetch(href, options) {
        calls.push(href); opts.push([options.credentials, options.referrerPolicy]);
        return href === url ? new Response(html, { headers: { 'content-type': 'text/html' } })
          : new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'content-type': 'image/png' } });
      } });
    load(ctx, 'page-metadata.js'); load(ctx, 'bookmark-previews.js');
    const [preview] = await ctx.LaterOnBookmarkPreviews.load([{ id: 'b', url }], async () => { if (!allowed) throw Error('no permission'); });
    const winner = names.find((_, i) => mask & (1 << i));
    assert.deepEqual(calls, !allowed ? [] : winner ? [url, `https://reader.test/images/${winner}`] : [url]);
    if (!allowed) { assert.equal(preview.error, 'bookmarkPreviewUnavailable'); return; }
    assert.deepEqual(opts, calls.map(() => ['omit', 'no-referrer']));
    assert.equal(preview.description, 'Summary'); assert.equal(preview.image, winner ? 'data:image/png;base64,iVBORw==' : '');
  });

property('H18 idle daily sync reads the latest backup without reviving deleted pages',
  product(flags, flags, flags), async (rollover, localAdd, reverseListing) => {
    let now = new Date(2024, 0, rollover ? 2 : 1, 0, 1).getTime();
    const latest = 'lateron-backup-2024-01-01.json', old = 'lateron-backup-2023-12-31.json';
    const today = rollover ? 'lateron-backup-2024-01-02.json' : latest, base = 'https://sync.test/LaterOn/';
    const pages = [page('a'), page('b')], backup = items => ({ type: 'lateron-backup', version: 2, exportedAt: now - DAY,
      projects: [], items, order: { all: items.map(it => it.id) }, readingPositions: Object.fromEntries(items.map(it => [it.id, 42])), covers: {} });
    const files = new Map([[old, JSON.stringify(backup(pages))], [latest, JSON.stringify(backup([pages[1]]))]]), historical = files.get(old), calls = [];
    const data = { laterOnItems: pages, laterOnProjects: [], laterOnOrder: { all: ['a', 'b'] }, laterOnReadingPositions: { a: 42, b: 42 },
      laterOnCovers: {}, laterOnSyncQuietUntil: now + 30000, laterOnWebDAV: { enabled: true, url: base }, laterOnSettings: { language: 'en' } };
    const alarms = event(), chrome = { storage: { local: storage(data), onChanged: event() }, alarms: { onAlarm: alarms, get: async () => ({}) },
      runtime: { onInstalled: event(), onStartup: event(), onMessage: event() } };
    const ctx = vm.createContext({ chrome, URL, TextEncoder, TextDecoder, AbortController, btoa, Date: clock(() => now),
      crypto: { randomUUID: () => 'device' }, setTimeout: () => 1, clearTimeout: noop, async fetch(href, { method, body }) {
        const name = href.slice(base.length); calls.push([method, name]); let text = '';
        if (method === 'PROPFIND') {
          const names = [...files.keys()]; if (reverseListing) names.reverse();
          text = '<multistatus xmlns="DAV:">' + names.map(n => `<response><href>${n}</href><status>HTTP/1.1 200 OK</status></response>`).join('') + '</multistatus>';
        } else if (method === 'GET') text = files.get(name);
        else if (method === 'PUT') files.set(name, body);
        else throw Error(`unexpected method ${method}`);
        return { ok: true, status: 200, headers: { get: () => null }, text: async () => text };
      } });
    load(ctx, 'webdav-sync-core.js'); load(ctx, 'webdav-directory.js');
    const doc = ctx.LaterOnSyncCore.seed(data, 'device');
    data.laterOnSyncState = { device: 'device', doc }; data.laterOnWebDAVBase = { identity: JSON.stringify([base, '']), doc };
    if (localAdd) data.laterOnItems = [...pages, page('c')];
    load(ctx, 'webdav-sync.js'); await turn();
    const poll = () => alarms.emit({ name: 'laterOnWebDAVSync' });
    now += 29999; poll(); await turn(); assert.deepEqual(calls, []);
    now++; poll(); await turn(); assert.equal(data.laterOnSyncStatus.phase, 'success');
    const want = localAdd ? ['b', 'c'] : ['b'];
    assert.deepEqual(data.laterOnItems.map(it => it.id).sort(), want); assert.deepEqual(data.laterOnReadingPositions, { b: 42 });
    assert.equal(files.get(old), historical); assert.deepEqual(calls, [['PROPFIND', ''], ['GET', latest], ...(rollover || localAdd ? [['PUT', today], ['GET', today]] : [])]);
    const out = JSON.parse(files.get(today)); assert.deepEqual(out.items.map(it => it.id).sort(), want);
    assert.deepEqual(out.readingPositions, { b: 42 }); assert.ok(!Object.hasOwn(out, 'laterOnSettings'));
    calls.length = 0; poll(); await turn(); assert.deepEqual(calls, [['PROPFIND', ''], ['GET', today]]);
  });

property('H19 Quick Switcher searches only fields from the selected sources at each exact URL',
  product(range(7).map(i => i + 1), ['connected', 'disabled', 'scope-changed'], [0, 1, 5]), (mask, state, limit) => {
    const ctx = vm.createContext({ URL }); load(ctx, 'url-utils.js'); load(ctx, 'quick-switcher-search.js'); const api = ctx.LaterOnQuickSearch;
    const sources = ['reading', 'bookmarks', 'tabs'].filter((_, i) => mask & (1 << i));
    const urls = ['https://reader.test/p?q=1#a', 'https://reader.test/p?q=1#b', 'https://reader.test/p?q=2#a'];
    const items = [0, 1].map(i => ({ id: `r${i}`, title: '墨', titleEdited: true, projectId: 'work', url: urls[i] }));
    const nodes = [0, 2].map(i => ({ id: `b${i}`, title: '林', url: urls[i] }));
    const lib = api.build({ items, projects: [{ id: 'work', name: '山' }], sources, bookmarkConfig: { enabled: state !== 'disabled' },
      bookmarks: { enabled: true, scopeId: state === 'scope-changed' ? 'former' : null, nodes } });
    const tabs = urls.flatMap((url, i) => [1, 2].map(n => ({ url, id: i * 2 + n, title: '海' })));
    const index = mask & 4 ? api.mergeTabs(api.buildTabs(tabs), lib.map(entry => ({ entry })), sources) : lib;
    const tokens = urls.map((_, i) => ((mask & 1) && i !== 2 ? '墨山' : '') + ((mask & 2) && state === 'connected' && i !== 1 ? '林' : '') + (mask & 4 ? '海' : ''));
    for (const query of ['', '墨', '林', '海', '海 山', '海 林', '墨 林']) {
      const eligible = urls.filter((_, i) => tokens[i] && query.split(' ').every(term => tokens[i].includes(term)));
      const full = api.search(index, query), short = api.search(index, query, { limit });
      assert.deepEqual(Array.from(full.results, r => r.url).sort(), [...eligible].sort());
      assert.equal(short.total, eligible.length); assert.deepEqual(Array.from(short.results, r => r.url), Array.from(full.results, r => r.url).slice(0, limit));
      for (const r of full.results) {
        const fields = tokens[urls.indexOf(r.url)]; assert.equal(r.title, fields.includes('墨') ? '墨' : fields.includes('林') ? '林' : '海');
      }
    }
  });

property('H20 late page facts cannot undo a manual sidebar project choice',
  product(['work', 'unfiled', 'absent'], ['manual', 'unfiled']), async (membership, choice) => {
    const shown = { ...page('shown'), id: 7 }, reply = deferred(), fields = new Map(), data = {};
    const node = () => ({ dataset: {}, classList: classes(), removeAttribute: noop, setAttribute: noop, querySelector: () => ({}) });
    const document = { querySelector(id) { if (!fields.has(id)) fields.set(id, node()); return fields.get(id); } };
    const ctx = vm.createContext({ URL, clearTimeout, document, window: { scrollTo: noop }, loadGeneration: 0, currentPageQuerying: false,
      sidePanelWindowId: 1, currentItem: null, currentItemId: null, currentTabId: null, status: {}, saveButton: node(),
      sidePanelReady: true, readingDataReady: true, CURRENT_PAGE_TIMEOUT_MS: 1, withTimeout: promise => promise,
      CURRENT_ITEM_KEY: 'current', ACTIVE_PROJECT_KEY: 'project', locateTimer: null, pendingLocate: false, itemMap: new Map(), tr: k => k,
      resetCurrentThumb: noop, setCurrentThumb: noop, render: noop, renderProjectFilters: noop, applyCurrentAndLocate: noop, activeProject: 'manual',
      projects: [{ id: 'work' }, { id: 'manual' }], items: membership === 'absent' ? [] : [{ ...page('shown'), projectId: membership === 'work' ? 'work' : null }],
      chrome: { tabs: { query: async () => [shown], onActivated: event(), onUpdated: event() }, runtime: { sendMessage: () => reply.promise }, storage: { local: storage(data) } } });
    load(ctx, 'url-utils.js'); load(ctx, 'sidepanel.js', 'function normalizeProject(', 'function normalizeItems(');
    load(ctx, 'sidepanel.js', 'async function loadCurrentPage(', 'saveButton.addEventListener("click"');
    const pending = ctx.loadCurrentPage(); await turn(); assert.equal(ctx.activeProject, membership === 'absent' ? 'manual' : membership);
    ctx.activeProject = choice; data.project = choice;
    reply.resolve({ ok: true, metadata: { url: shown.url, title: 'Completed metadata' } }); await pending;
    assert.equal(ctx.currentItem.title, 'Completed metadata'); assert.equal(ctx.activeProject, choice); assert.equal(data.project, choice);
    await ctx.loadCurrentPage(); assert.equal(ctx.activeProject, choice);
  });

property('H21 startup restores cached appearance; the Reading title follows language and project',
  product(['light', 'dark', 'system'], flags, ['en', 'zh-CN'], ['sidepanel.html', 'library.html', 'bookmarks.html?surface=sidepanel']), async (theme, dark, language, route) => {
    const cached = JSON.stringify({ theme, language }), other = language === 'en' ? 'zh-CN' : 'en';
    const rootEl = { classList: classes(), dataset: {}, style: { setProperty: noop } }, window = { sessionStorage: { getItem: () => cached, setItem: noop },
      localStorage: { getItem: () => JSON.stringify({ theme: 'system', language: other }), setItem: noop }, matchMedia: () => ({ matches: dark }) };
    const ctx = vm.createContext({ URL, window, document: { documentElement: rootEl, querySelectorAll: () => [] },
      location: { href: `chrome-extension://fixture/${route}` }, chrome: { storage: { local: storage({ laterOnSettings: { language: other } }) } },
      pageTitleMode: 'home', activeProject: 'work', projects: [{ id: 'work', name: 'Research' }] });
    load(ctx, 'appearance.js'); assert.equal(rootEl.lang, language); assert.equal(rootEl.dataset.theme, theme === 'system' ? dark ? 'dark' : 'light' : theme);
    assert.equal(rootEl.classList.has('sidepanel-surface'), route !== 'library.html');
    load(ctx, 'i18n.js'); ctx.tr = window.LaterOnI18n.t;
    load(ctx, 'library.js', 'function syncDocumentTitle(', 'chrome.runtime.onMessage.addListener');
    ctx.syncDocumentTitle(); assert.equal(ctx.document.title, 'LaterOn - ' + (language === 'en' ? 'Reading' : '阅读库'));
    await window.LaterOnI18n.ready; ctx.syncDocumentTitle(); assert.equal(ctx.document.title, 'LaterOn - ' + (other === 'en' ? 'Reading' : '阅读库'));
    ctx.pageTitleMode = 'project'; ctx.syncDocumentTitle(); assert.equal(ctx.document.title, 'LaterOn - Research');
  });
