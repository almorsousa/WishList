# AGENTS.md — WishList

WishList is an offline-first, zero-dependency requirements management workbench compatible with
the ReqView 2.22 JSON format. Everything runs in the browser; there is no build step and no
package manager.

## Environment & Serving

- **No JS runtime / build step**: `node`, `npm`, `deno` and `bun` are not installed on this
  machine. Do not introduce bundlers, package managers, or ES modules (`import`/`export`) — the
  app must work directly from `file://` as well as HTTP.
- **Local dev server** (Python 3.9 via `py`):
  ```powershell
  py -m http.server 8123 --bind 127.0.0.1
  ```
- **Encoding pitfall on Windows PowerShell**: `Set-Content -Encoding UTF8` in Windows PowerShell
  5.1 writes a UTF-8 BOM and can corrupt non-ASCII characters (`—`, `→`, `·`) when piped from
  `Get-Content` without `-Encoding UTF8`. Prefer the `edit`/`write` tools or Python with
  `encoding='utf-8'` (no BOM).
- **Browser caching**: `index.html` pins `?v=...` query strings on `css/*.css` and `js/*.js`.
  Bump `RM.VERSION` and those query strings together, or navigate with a fresh query param when
  verifying changes in the in-app browser.

## Naming

The user-facing product name is **WishList**. The internal `window.RM` namespace and the
`reqforge.state.v1`, `reqforge.baselines.v1` and IndexedDB `reqforge` / `reqforge.handles` storage
identifiers are historical and intentionally stable: renaming them would silently discard saved
working copies, baselines and remembered folder handles. Do not rename them in passing; treat them
as opaque keys.

## Script & Namespace Architecture

All scripts are classic IIFEs sharing the global `window.RM` namespace and must load in the exact
order listed in `index.html`:

1. `js/util.js` — UIDs, HTML sanitizer (`RM.sanitizeHtml`), stable JSON serializer
   (`RM.stableStringify`), file/download/CSV helpers.
2. `js/model.js` — Domain model, normalization (`RM.normalizeProject`), IDs, tree
   flatten/move/indent/outdent/drag reorder (`RM.moveObjectTo`), links, suspect logic, import
   validation/repair, deleted purge, coverage/stats.
3. `js/analysis.js` — Pure analysis helpers: project search/replace (`RM.searchProject`,
   `RM.replaceInProject`), baseline diff (`RM.diffProjects`), suspect impact
   (`RM.suspectImpact`), dashboard findings (`RM.analysisFindings`), matrix dataset
   (`RM.matrixData`) and saved-view helpers.
4. `js/sample.js` — Built-in `DEMO` project generator (`RM.buildSampleProject`).
5. `js/store.js` — `RM.Store` state (including multi-select `checkedIds`, saved-view-driven
   filters, matrix filter state), undo/redo stacks, debounced `localStorage` autosave, IndexedDB
   baselines with notes.
6. `js/io.js` — `RM.IO` ReqView `.reqw` & folder import/export (stable sorted JSON,
   `.gitattributes`), folder signatures, remembered folder handles in IndexedDB
   `reqforge.handles`, HTML/CSV/Markdown/matrix/dashboard exporters.
7. `js/selftest.js` — Built-in model/analysis/file-format assertions exposed as `RM.SelfTests`;
   run on demand from the **Help → About WishList** checkbox (`UI.dialogs.runSelfTests`). It must
   stay free of UI, localStorage and IndexedDB side effects.
8. `js/ui.js` — `RM.UI` app shell, delegated event listeners, actions, file operations, drag and
   drop, folder drift/reconnect, modals/toasts.
9. `js/ui-views.js` — Attaches `RM.UI.views`: documents table with multi-select and drag handles,
   filtering, inspector shell, rich-text editor.
10. `js/ui-views2.js` — Extends `RM.UI.views`: links/files/discussion/history tabs, traceability
    matrix, dashboard, baselines, activity.
11. `js/ui-dialogs.js` — Attaches `RM.UI.dialogs`: project/document settings, saved views,
    search/replace, bulk edit, link picker, export/print presets, baseline compare/notes, analysis
    dialogs, help modals.
12. `js/app.js` — Calls `RM.Store.init()` then `RM.UI.init()`.

Styles are split across `css/app.css` (variables, shell, sidebar, toolbar, document table,
inspector) and `css/components.css` (modals, forms, link picker, matrix, dashboard, activity,
baselines, toasts, print).

## Data Model & State Gotchas

- **Object references vs. internal IDs**:
  - Inside a document (`doc.data`), each object's `id` is a numeric string (`"1"`, `"12"`), and
    `doc.lastId` is monotonically incremented — never renumber existing objects.
  - Across the project (links, `state.selectedId`, `RM.findObject`), references use
    `<DOC>-<id>` (`"SRS-12"`).
  - Collapse state (`state.collapsed`) is keyed by `<DOC>:<id>` (`"SRS:2"`), matching
    `RM.flattenDocument`.
- **Custom attributes live on the object root**: Attribute values are stored directly as
  properties on the requirement object (`obj[attrId]`), not inside an `obj.attributes` bag.
  `RM.createObject` accepts `{ attributes: {...} }` in its input spec and flattens them onto
  `obj`. Custom attribute IDs must not collide with `RM.RESERVED_ATTR_IDS` (`id`, `guid`,
  `heading`, `text`, `deleted`, `children`, `attachments`, `links`, `origin`, `history`,
  `discussion`, `helpRef`). `type` is intentionally allowed as a custom attribute ID.
- **Link representation**: `obj.links[type]` elements can be plain target strings (`"NEEDS-3"`)
  or suspect-tracking objects (`{ target, suspectClearedOn, targetGuid }`). Always read targets via
  `RM.linkTargetId(link)` or `RM.linkTargetInfo(project, link)`.
- **Deleted objects**: `deleted: true` marks an object and its subtree as deleted. Rows still
  render (crossed out, read-only, with Restore) but `walkLive`/`liveIds` exclude them from stats,
  coverage, the matrix, the suspect queue and all exports. Never renumber or drop them on save.
- **Undo / Redo vs. live typing**:
  - Use `Store.commit(label, fn)` for discrete user actions (snapshots before/after, emits
    `'commit'`).
  - For live rich-text typing, `V.editorFocus` calls `Store.checkpoint('Edit description')`,
    `V.editorInput` calls `Store.mutate(fn)` (no full re-render), and `V.editorBlur` sanitizes
    HTML, flags incoming links suspect via `RM.flagIncomingSuspect`, records history, and calls
    `Store.commitCheckpoint({ silent: true })`.
- **Persisted state in browser testing**: `RM.Store.init()` restores from
  `localStorage['reqforge.state.v1']` and baselines from IndexedDB `reqforge` / `baselines`
  (migrating the legacy `reqforge.baselines.v1` key once) before falling back to
  `RM.buildSampleProject()`. Clear those when testing changes to `js/sample.js`.
- **Import pipeline**: `RM.importProject(raw)` throws on fatal problems (missing/duplicate
  document IDs, non-array `data`, no documents) and otherwise repairs the rest (reserved
  attribute IDs, duplicate/missing object IDs, dangling/malformed links, missing attachments),
  returning `{ project, report: { repairs, warnings } }` for the import report modal.
- **ReqView 2.22 format compatibility**:
  - `.reqw` single-file projects embed `documents` as an array of document objects and
    `attachments` with Base64 data URLs, plus `metadata: { format: "2.22" }`.
  - Project folders write `project.json` (where `documents` is an array of `<DOC>.json`
    filenames), `documents/<DOC>.json`, `attachments/<id>`, `config/dashboard.json` and
    `.gitattributes`. Other `config/*.json` files are preserved in `project.configFiles` and must
    never reach `.reqw`. JSON is written with `RM.stableStringify` (sorted keys, LF, trailing
    newline) for clean Git diffs.
  - Saved views live on each document in `doc.views`. WishList views store their filters in a
    `wishlist` property (`search`, `status`, `missingOnly`) and use the schema's `default` flag.
    Imported ReqView view metadata is preserved; additional properties are allowed by the schema.
  - Export presets live in `project.exports` as `{ name, wishlist: { format, scope, cover, toc,
    pageBreaks } }`; other imported export configurations are left untouched.
  - Baseline objects in IndexedDB have `{ id, name, notes, createdOn, createdBy, project }`.
  - Remembered folder handles live in a separate IndexedDB database `reqforge.handles` (store
    `handles`, key `folder`) so the baselines database version is untouched.

## Testing

- Built-in self-tests: open **Help → About WishList** and tick **Run self-tests**, or call
  `await RM.SelfTests.run()` from the console; it resolves to `{ passed, total, failures }`
  (43 checks at 0.5.0, covering model, analysis/search/diff/impact/matrix, folders and exports).
- `tools/validate_reqview.py` validates a `.reqw` file or project folder against the official
  2.22 JSON schemas plus app-level checks (unique IDs, dangling links, missing attachments):
  ```powershell
  py tools/validate_reqview.py path\to\project.reqw --fetch
  ```
- There is no syntax checker without a JS runtime: after editing, load the page and read the
  browser console.

## Git

- `origin` is <https://github.com/almorsousa/WishList>; the default branch is `main`.
- Keep the working tree clean before handing off; `PLAN.md` tracks what is verified and what is
  still open.
