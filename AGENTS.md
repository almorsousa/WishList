# AGENTS.md — ReqForge

ReqForge is an offline-first, zero-dependency requirements management workbench compatible with the ReqView 2.22 JSON format.

## Environment & Serving
- **No JS runtime / build step**: `node`, `npm`, `deno`, and `bun` are not installed on this machine. Do not introduce bundlers, package managers, or ES modules (`import`/`export`)—the app must work directly from `file://` as well as HTTP.
- **Local dev server** (using Python 3.9 via `py`):
  ```powershell
  py -m http.server 8123 --bind 127.0.0.1
  ```
- **Encoding pitfall on Windows PowerShell**: `Set-Content -Encoding UTF8` in Windows PowerShell 5.1 writes a UTF-8 BOM and can corrupt non-ASCII characters (`—`, `→`, `·`) when piped from `Get-Content` without `-Encoding UTF8`. Prefer the `edit`/`write` tools or Python with `encoding='utf-8'` (no BOM).
- **Browser caching**: `index.html` pins `?v=...` query strings on `css/*.css` and `js/*.js`. Bump the query string or navigate with a fresh query param when verifying changes in the in-app browser.

## Script & Namespace Architecture
All scripts are classic IIFEs sharing the global `window.RM` namespace and must load in the exact order listed in `index.html`:
1. `js/util.js` — UIDs, HTML sanitizer (`RM.sanitizeHtml`), file/download/CSV helpers.
2. `js/model.js` — Domain model, normalization (`RM.normalizeProject`), IDs, tree flatten/move/indent/outdent, links, suspect logic, coverage/stats.
3. `js/sample.js` — Built-in `DEMO` project generator (`RM.buildSampleProject`).
4. `js/store.js` — `RM.Store` state, undo/redo stacks, debounced `localStorage` autosave, baselines.
5. `js/io.js` — `RM.IO` ReqView `.reqw` & folder import/export, HTML/CSV/Markdown/dashboard exporters.
6. `js/ui.js` — `RM.UI` app shell, delegated event listeners, actions, file operations, modals/toasts.
7. `js/ui-views.js` — Attaches `RM.UI.views`: documents table, filtering, inspector shell, rich-text editor.
8. `js/ui-views2.js` — Extends `RM.UI.views`: links/files/discussion/history tabs, traceability matrix, dashboard, baselines, activity.
9. `js/ui-dialogs.js` — Attaches `RM.UI.dialogs`: project/document settings, link picker, export, baseline, help modals.
10. `js/app.js` — Calls `RM.Store.init()` then `RM.UI.init()`.

Styles are split across `css/app.css` (variables, shell, sidebar, toolbar, document table, inspector) and `css/components.css` (modals, forms, link picker, matrix, dashboard, activity, baselines, toasts, print).

## Data Model & State Gotchas
- **Object references vs. internal IDs**:
  - Inside a document (`doc.data`), each object's `id` is a numeric string (`"1"`, `"12"`), and `doc.lastId` is monotonically incremented—never renumber existing objects.
  - Across the project (links, `state.selectedId`, `RM.findObject`), references use `<DOC>-<id>` (`"SRS-12"`).
  - Collapse state (`state.collapsed`) is keyed by `<DOC>:<id>` (`"SRS:2"`), matching `RM.flattenDocument`.
- **Custom attributes live on the object root**: Attribute values are stored directly as properties on the requirement object (`obj[attrId]`), not inside an `obj.attributes` bag (note: `RM.createObject` accepts `{ attributes: {...} }` in its input spec and flattens them onto `obj`). Custom attribute IDs must not collide with `RM.RESERVED_ATTR_IDS` (`id`, `guid`, `heading`, `text`, `deleted`, `children`, `attachments`, `links`, `origin`, `history`, `discussion`, `helpRef`). Note that `type` is intentionally allowed as a custom attribute ID.
- **Link representation**: `obj.links[type]` elements can be plain target strings (`"NEEDS-3"`) or suspect-tracking objects (`{ target, suspectClearedOn, targetGuid }`). Always read targets via `RM.linkTargetId(link)` or `RM.linkTargetInfo(project, link)`.
- **Undo / Redo vs. Live Typing**:
  - Use `Store.commit(label, fn)` for discrete user actions (snapshots before/after and emits `'commit'`).
  - For live rich-text typing, `V.editorFocus` calls `Store.checkpoint('Edit description')`, `V.editorInput` calls `Store.mutate(fn)` (no full re-render), and `V.editorBlur` sanitizes HTML, flags incoming links suspect via `RM.flagIncomingSuspect`, records history, and calls `Store.commitCheckpoint({ silent: true })`.
- **Persisted state in browser testing**: `RM.Store.init()` restores from `localStorage['reqforge.state.v1']` (and baselines from `reqforge.baselines.v1`) before falling back to `RM.buildSampleProject()`. Clear `localStorage` when testing changes to `js/sample.js`.
- **ReqView 2.22 format compatibility**:
  - `.reqw` single-file projects embed `documents` as an array of document objects and `attachments` with Base64 data URLs, plus `metadata: { format: "2.22" }`.
  - Project folders write `project.json` (where `documents` is an array of `<DOC>.json` filenames), `documents/<DOC>.json`, `attachments/<id>`, and `config/dashboard.json`.
