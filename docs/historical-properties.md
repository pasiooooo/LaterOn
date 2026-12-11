# Historical regression properties

Run the [test file](../tests/historical-properties.test.js) from the worktree root:

```sh
node --check tests/historical-properties.test.js
node --test tests/historical-properties.test.js
```

On Node 26.12.1, all 22 properties passed: 660 cases, no skips or TODOs. Each case is one row of a finite input table or one permutation; multiple assertions on that input count once. Two picker delivery orders and the stale retry failed on the old implementation.

## What the tests check

The IDs below are the prefixes of test names. Each test runs code from the current checkout. Worker tests evaluate `background.js` and the production modules they need. Page tests run the relevant declarations and event handlers without starting the whole extension page. The harness supplies copied storage values, synthetic tabs, DOM events and, where needed, response bodies from memory. No test starts a browser, opens a socket or needs an npm package.

| Test | Cases | Change and version | Expected result and how the test derives it |
| --- | ---: | --- | --- |
| H01 | 24 | `54b922f` 1.65.0; `00fde27` 1.66.1 | For two known video IDs and six URL forms, `LaterOnTabs.findOpen` prefers an active match or returns the other match when excluded. Activation focuses its window without setting a new URL. Separate playlists stay separate. |
| H02 | 12 | `9da4d4d` 1.57.2; `1dd9c75` 1.64.2; `3a0d426` 1.64.4; `07f33f1` 1.67.4 | All six orders of startup, install and settings notifications leave the same four ordered menu actions, in the chosen language, on both surfaces. Toolbar setup runs on worker load, install and startup; the manifest has no overriding popup. |
| H03 | 32 | `e84826b` 1.67.3; `c1ecbd5`, `07f33f1` 1.67.4 | Dispatch the menu and command for each scope against the same two-window roster. The pending batch must contain the listed IDs and original URLs in tab order even after the source rows change. An ungrouped tab cannot select the other ungrouped tabs. |
| H04 / H04r | 24 + 1 | `158a617` 1.64.3; `01f7506` 1.64.5; `8f94745` 1.65.0 | Run the actual injected payload functions and `content-folder-picker.js` for two overlapping requests in all 24 delivery orders. The obsolete worker request must report failure; the last displayed payload should be the newer one, shown once. A superseded save must not launch a third injection on retry. |
| H05 | 16 | `f36ba4d` 1.71.1 | A page listener observes no modal keystrokes. After release or removal, only the held key's trailing event is consumed. Reinjecting the guard must not double-handle an event. This checks propagation and default prevention, not an OS input method. |
| H06 | 12 | `f07b3fc` 1.66.0 | Issue an addition, an edit and a deletion together in every request order. The edit count depends on whether deletion already succeeded. A refused deletion leaves the item, cover, orders and current pointer intact. Retrying removes all four without losing the addition. |
| H07 | 24 | `9d437eb` 1.68.0 | For 12 retention inputs and two current-item choices, build 35 labeled records per case. The age/status table determines survivors, cover keys, order and current pointer. It includes the exact cutoff, missing dates, legacy read flags and immediate removal on marking done. |
| H08 | 144 | `3a0d426` 1.64.4; `7a8272d` 1.74.1; `fbb40d1` 1.74.5 | Give each of two pages six possible starting locations, including new, archived and missing. Prior membership determines both picker counts and expected writes. Every tab gets a metadata read in either order. Changing `www`, `utm_source` or a fragment does not create another save. A later tab can fill a missing summary without replacing the stored URL. |
| H09 | 12 | `8968791` 1.65.0; `f07b3fc` 1.66.0 | Open the real bulk-delete flow with different selections. A pointer event in the confirmation dialog must leave the selection alone. Cancel or refuse the write: IDs, checks and classes survive. Commit: only the selected pages disappear and selection mode ends. |
| H10 | 12 | `f07b3fc` 1.66.0 | The sidebar may request deletion only for an existing ID after the dialog loads and returns yes. A loader failure must set the failure message. The oracle is the ordered list of calls, including the empty list. |
| H11 | 16 | `f07b3fc` 1.66.0 | Run both `saveCovers` implementations through all failure masks for three writes, followed by a successful write. Storage and the view's in-memory covers must equal the last accepted map. Each refusal raises a notice. |
| H12 | 32 | `f07b3fc` 1.66.0 | Archive and restore a project, then accept or cancel its deletion. A three-bit membership mask identifies the only pages, covers, order entries and current pointer that may disappear. Archiving alone must not delete them. |
| H13 | 90 | `f07b3fc` 1.66.0 | For each strip and button rectangle, enumerate every legal horizontal scroll offset. Choose the one with the least missing margin, then the least movement. The actual reveal routine must arrive there and stay there on a second call. |
| H14 | 8 | `df6331f` 1.74.3 | Deliver the panel click to the real `QUICK_SAVE_TAB` worker listener. Hold the tab lookup while the active tab changes or the clicked tab closes. Only the clicked tab may reach storage or the picker; a late reply cannot label its replacement. |
| H15 | 12 | `47c067b` 1.73.1 | One or three readers request the same tab. A reload, navigation or close invalidates the old extraction in either completion order. Only the new page facts may be cached; an injected project membership field must not survive. |
| H16 | 12 | `246042c` 1.67.0; `36b74ff` (released in 1.67.3) | Run the import queue with an absent, loaded, discarded or navigated tab. Only a still-matching loaded tab supplies rendered facts. Static HTML is the fallback. Intervening edits and deletions survive completion; no tab is created, updated or removed. |
| H17 | 64 | `02fbc9e` 1.71.0; `a90e5f5` 1.72.1 | Supply each subset of five cover sources in reverse priority order, plus a generic logo. The preview must use the best available candidate resolved against the document base. A refused guard makes no request; permitted mock requests omit credentials and referrers. |
| H18 | 8 | `04c9937` 1.67.1 | Start with a previous sync base, one older backup containing a deleted page, and a newer backup without it. Vary directory listing order, local addition and midnight rollover. A poll before the persisted 30-second deadline does nothing; the next poll uses only the latest backup, preserves reading positions and writes at most today's file. An unchanged second poll does not write. |
| H19 | 63 | `7a8272d` 1.74.1; `66ba8ca` 1.74.4 | Give each source its own search term. A table of three full URLs determines membership and the preferred title for all seven source sets, three bookmark states and three limits. Seven queries per case include cross-field matches. Query and fragment differences count separately; reducing the limit must not change the total. |
| H20 | 6 | `158a617` 1.64.3; `54b922f` 1.65.0; `f07b3fc` 1.66.0 | Match an active tab to a project, Inbox or no saved page, then choose a different sidebar project before metadata returns. The title should update without resetting the chosen project in memory or storage, including on a same-tab refresh. |
| H21 | 36 | `a265434` 1.65.0; `069c095` 1.70.1; `cd464f8` 1.74.0 | Vary the cached theme, system preference, language and surface. Inspect the startup root attributes, the localized Reading tab title before and after settings arrive, and the actual project title. This does not measure first paint. |

### The picker counterexample

At `24ae2db`, if both script injections arrived before either payload, the older payload could consume the remaining listener. The newer one had no listener left. Both orders of the two script injections displayed `first` instead of `second`; the other 22 orders passed. On this branch, an isolated-world slot retains the latest pending payload. The receiver clears it when it opens the picker and stays available for the next delivery. The worker checks whether another request superseded its first attempt before retrying. H04 exhausts the 24 orders for two calls on the same worker and live document. H04r also follows a save through the retry decision. The renderer in this fixture is a stand-in; these results say nothing about the frequency of the race in deployed browsers.

## Audit trail and remaining gaps

`git rev-list --count 24ae2db` returns 77, including root `061096a` and two merges. The root manifest is 1.56.9. Its [changelog](../CHANGELOG.md) records earlier versions without their introducing commits. The 1.57.3 through 1.57.6 entries appear at the end of the current changelog. `git ls-tree -r --name-only 24ae2db -- tests` lists 110 `*.test.js` paths; the 1.74.5 release record reports 117 test files. The checked-in `tests/` directory also contains seven helper, preview and fixture files. Here the suite counts only `*.test.js`.

To check the mapping, run `git log --reverse --name-status 24ae2db`, inspect a change with `git show <sha> -- <path>`, and compare the regression file under `tests/`. The cases above cover only the behavior named in each row.

| SHA / version | What is outside the new properties |
| --- | --- |
| `8c7b9c8` 1.57.0; `995d87d` 1.57.6 | Both views default to unread; an old implicit `all` must not be mistaken for a deliberate choice. Existing `filter-sync.test.js`, `library-search.test.js` and `panel-search.test.js` cover view behavior. H07 tests retention, not reopening two views with old preferences. |
| `b2732c3` 1.57.1; `1cc1413` 1.65.0 | The original default-on single-page picker was superseded by explicit opt-in. H14 tests enabled and disabled states, not the old-preference migration. See `save-single-page.test.js`. Onboarding, first-use labels and drag hit targets are separate UI changes. |
| `c84ae44` 1.57.3; `3fef7f8` 1.57.4; `c6cc57e` 1.57.5 | Corrected overview count and changed navigation names. H21 covers the current Reading title only. `board-view.test.js` and `library-search.test.js` exercise rendered counts; a search over translated strings is not a property. |
| `9476cce` 1.63.7; `645aaff` 1.64.1 | Missing empty-state logo and broken injected picker logo: asset selection and extension resource exposure. Node does not load images under Chrome's extension resource rules. |
| `158a617`, `3a0d426`, `01f7506` (1.64.3 to 1.64.5) | H04 covers delivery order, not a browser's injection timeout or DOM destruction. H20 checks model state, not sticky-header placement. `panel-locate-current.test.js` and `save-single-page.test.js` retain targeted cases. |
| `a265434`, `9cafc1e`, `df4005a`, `54b922f`, `2ca5ac3`, `cc06586`, `8f94745` (1.65.0) | H01/H20/H21 cover matching, project choice and titles. Modifier-click behavior, full-screen handoff, omnibox entry, reading-position cleanup after reload, new-window ordering, popover dismissal and drag gestures have different event paths. See `sidepanel-link-actions.test.js`, `sidepanel-fullscreen-context.test.js`, `omnibox-library-launch.test.js`, `reading-position-content.test.js` and `select-mode.test.js`. H04 does not exercise an invalidated extension runtime. |
| `8968791` 1.65.0; `f07b3fc` 1.66.0 | H09 checks confirmation, cancel, refusal and successful delete. It does not click every way out of multiselect. H12 checks project data, not live archive-search visibility or first-screen cache refresh. See `select-mode.test.js`, `archive-search.test.js` and `project-archive.test.js`. |
| `246042c`, `04c9937` (1.67.0, 1.67.1) | H16/H18 omit TXT parsing, file-picker import, migration from legacy remote snapshots, manual sync bypass and real WebDAV servers. `36b74ff` removed temporary-tab enrichment. |
| `515bb2f` 1.67.2; `52623b1` 1.74.3 | The first fix hid the logo behind a real sidebar cover; the later CSS fix removed the remaining gradient under transparent current-page covers. H11 checks writes, not compositing. Neither CSS selector text nor a fake `Image` can establish the pixels the user sees. Nested packaging junk in `515bb2f` is a build fix. |
| `9d437eb` 1.68.0; `ebdea85` 1.69.0; `b091942` 1.73.0 | H07 checks the saved retention policy, not settings-field feedback. Filtering, IME confirmation, the 28-character limit, duplicate-submit lock and retry after project creation depend on the picker input and UI state. See `auto-clean-settings.test.js`, `picker-search.test.js` and `picker-keyboard.test.js`. |
| `a4b4f12` 1.70.0; `02fbc9e` 1.71.0; `c2d61aa` 1.72.0 | Native bookmark isolation, protected folders, nonempty-folder deletion, folder browsing and separate panel/full-page locations are not established by H17/H19. `bookmark-sync.test.js`, `bookmark-isolation.test.js`, `bookmark-view.test.js` and `bookmark-sidepanel.test.js` have scoped fixtures. Clipping and line-height fixes need layout. |
| `f36ba4d` 1.71.1; `a90e5f5` 1.72.1 | H05 does not establish focus restoration, composition or document-start ordering in a real tab. H17 does not decode a 4 MiB image, exercise the 1024-pixel canvas path, or check the native tab again during rendered extraction. See `picker-keyboard.test.js`, `bookmark-preview-quality.test.js` and `bookmark-preview-bounds.test.js`. Security coverage here stops at refusal and request options. |
| `47c067b` 1.73.1; `cd464f8` 1.74.0; `7a8272d` 1.74.1 | H15 does not cover session-cache byte limits or TTLs (`current-page-cache.test.js`). H21 does not cover font metrics, CSS cascade or flicker. Search-engine title derivation, bookmark preview retry/eviction and restoring two panels' scroll positions have separate regressions in `search-titles.test.js`, `bookmark-preview-queue.test.js` and `sidepanel-switch.test.js`. |
| `df6331f` 1.74.3, including the 1.74.2 startup notes; `66ba8ca` 1.74.4 | H14 checks the capture race, H19 the in-memory search model. Neither runs IndexedDB publication/cancellation, wake/reload scheduling, deferred warm-up, first-screen reconciliation, native target revalidation, live tab-event replay or OS shortcut registration. See `local-index-generations.test.js`, `reading-first-screen.test.js`, `quick-switcher-scheduling.test.js` and `quick-switcher-live-tabs.test.js`. No index or timing benchmark is counted here. |
| `fbb40d1` 1.74.5 | H08 checks the data supplied to the picker and the actual committed batch. Bilingual preview strings, automatic reveal of a common project at the bottom of the vertical list, and retained input focus are outside it. See `picker-add-context.test.js` and `docs/add-project-context.md`; H13 is a different, horizontal strip. |

### Behavior already present at the first public commit

The 33 `dev-tests/*.test.js` files and the changelog in `061096a` are snapshot evidence. The commits that introduced the following fixes are not reachable here. Version numbers identify the documented behavior; applying today's rules to the same input sometimes gives a different result.

| Changelog version(s), at root `061096a` | Current coverage or reason for leaving it out |
| --- | --- |
| 1.10.0, 1.12.1, 1.14.1, 1.15.0, 1.16.0/1, 1.17.0 | Translation and its duplicate stylesheet are gone (`e84826b`). Toolbar icon sizes need actual assets. H08 checks stored order and per-tab enrichment. It does not test notification CSS reinjection, diagnostic pills on failure, or a frozen renderer timing out; `save-all-tabs.test.js` has degraded cases. |
| 1.20.0, 1.25.0, 1.31.1 | Old create/rename fields, outside click and drop targets: see `folder-manage.test.js`. H08 checks moving an existing save; H14 checks that the panel honors single-page picker preference. The old rule to move deleted project contents to Inbox was replaced by the 1.66.0 cascade (H12). |
| 1.21.0, 1.26.0 to 1.31.0 | YouTube, Xiaohongshu, Douyin and Topbook use different rendered metadata. H01 is about video identity, not extraction. H16/H17 cover import fallback and static image choice; neither models a real SPA video transition or modal. See `metadata-extract.test.js`, `douyin-spa.test.js`, `topbook-modal.test.js`. The 1.30.1 missing-cover logo is a paint result. |
| 1.32.1, 1.33.0, 1.37.0, 1.39.1 | H09 does not simulate a native label's default click action; H05 checks key propagation, not video playback. Double current highlights, draggable-card motion and landing geometry need rendered cards. See `select-mode.test.js`, `folder-overlay.test.js`, `card-order.test.js`. |
| 1.40.0 through 1.45.0, 1.53.1/2, 1.54.1, 1.55.0 | H07 covers current cleanup rules; H13 tests horizontal reveal only. White startup frames, vertical locate under a sticky header, shifting columns, thumbnail spacing, sidebar read buttons and previewing the automatic project cover are different UI observations. See `panel-fast-open.test.js`, `panel-locate-current.test.js`, `card-grid.test.js` and `cover-upload.test.js`. |
| 1.56.0 through 1.56.9 | Search scope and restoring the prior view: `library-search.test.js` and `panel-search.test.js`. H04 executes repeated injection and H14 tests direct vs picker save. The 1.56.1 fallback window was removed in 1.56.4. H04 controls delivery order; it cannot measure Chrome's injection deadline. |

### Other reachable commits

These complete the commit inventory. They do not add to the passing-property count.

- Brand assets, layout choices and design candidates: `14c485b`, `a76e3b8`, `5b5eb11`, `fcc77c0`, `47ff161`, `a1fe5dc`, `670646c`, `b629efa`, `8771fc5`, `f369627`, `34013e0`, `2701e09`, `034582c`, `06061d8`. `14c485b` also carries cumulative 1.58 to 1.63 notes. The notes alone do not identify a distinct implementation commit for each intermediate release.
- Obsolete popup/assets, README and terminology: `5e93cbd`, `0747ea7`, `565ef19`, `e98cf09`, `4d34929`. Removing the popup supersedes its earlier fixtures.
- Licensing, merges, release automation and test maintenance: `a1a5313`, `6d207a1`, `1938197`, `4f2c2d6`, `40480ee`, `d12e729`, `b892015`.
- Recorded measurements and release assets: `e37f626`, `ef58269`, `24ae2db`. The implementation for 1.74.5 is `fbb40d1`, not the final asset-verification commit.

Several commits bundle features and fixes. One fix can span releases, and the public root has no parent diff. A percentage of “all historical bugs” would have no reliable denominator here.

The eight pre-existing fixtures rerun for this audit all passed:

```sh
node --test tests/item-mutation.test.js tests/batch-save-unique-stats.test.js tests/picker-save-context.test.js tests/picker-reinjection.test.js tests/cover-save-failure.test.js tests/reading-save-tab.test.js tests/sidepanel-project-visible.test.js tests/current-page-cache.test.js
```

For the full-suite run, benchmarks and proof assumptions, see the [branch verification report](reading-performance-audit.md).
