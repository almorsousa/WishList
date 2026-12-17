# WishList — Test Report and Roadmap

**Version:** 0.5.0 (`RM.VERSION` in `js/util.js`)
**Scope:** browser test pass against `file://` and `http://127.0.0.1:8123`, the built-in self-check
(**Help → About WishList → Run self-tests**), and validation of exports against the official
ReqView 2.22 JSON schemas.

---

## 1. Current status

Everything from the 0.1.9 backlog (P0, P1 and P2) is implemented. Version 0.4.0 moved the checks
into the in-app About checkbox. Version 0.5.0 implements all seven elaboration areas from the
feature review (section 4.1): search/views, traceability and analysis, authoring tools, baselines
and comments, exports/print, folder/Git workflow, and accessibility/shell polish. The next work is
the structure refactor in section 4.3 and the new-feature candidates in section 4.2.
The product is named WishList; the repository is <https://github.com/almorsousa/WishList>.

## 2. Verification

### 2.1 Automated

| Check | Result |
| --- | --- |
| Built-in self-tests (Help → About WishList → Run self-tests) | 43 of 43 checks pass at 0.5.0, no console errors; the checkbox can be re-run and reports pass/fail in place |
| `tools/validate_reqview.py` on an exported `.reqw` | PASS: project and all five documents valid against the official 2.22 schemas; 60 objects, 46 links, 0 dangling, 1 attachment |
| Branding at 0.5.0 | Window title, header, About dialog and exports say WishList (v0.5.0); no "ReqForge" left |
| Export smoke tests | HTML/CSV/Markdown/dashboard export checks; HTML options omit cover/TOC/page breaks when unchecked; matrix CSV has UTF-8 BOM, CRLF and linked-cell markers |

The self-test suite covers the CSV guard, HTML sanitizer, normalization idempotence, history
gating, enum defaults, document removal, deleted-object statistics, suspect list, import
validation and repairs, folder config round-trip, `.reqw` `configFiles` stripping, CSV BOM/CRLF,
deleted-object exclusion from HTML and Markdown exports, stable JSON ordering, saved-view
metadata, project search/replace (including HTML preservation and deleted skips), baseline diff,
suspect impact, analysis findings, matrix data/CSV, drag reorder rules, permanent purge, HTML
export options, folder `.gitattributes`, and UTF-8 data-URL decoding. `RM.SelfTests.run()`
resolves to `{ passed, total, failures }` and has no UI, localStorage or IndexedDB side effects.

### 2.2 Verified in the browser at 0.5.0

| Area | Result |
| --- | --- |
| Saved views | Save view from active filters, mark as default, apply from select, apply default on document switch, delete view |
| Project search/replace | Live highlighted preview, current/all scope, case sensitivity, replace all, undo restores the project |
| Bulk editing | Row checkboxes, select-all/indeterminate, Space toggles a focused row, bulk attribute change, bulk link add/remove, undo restores |
| Drag reorder and purge | Drag handle creates reorder commits; synthetic dragstart/dragover/drop moves rows; purge removes the deleted subtree, links and unused attachments from the project |
| Attachments | Files tab drop zone, file-drop event adds the attachment, text preview modal, attachment card preview buttons |
| Analysis and matrix | Matrix row/column filter keeps input focus, unlinked-only mode and clear, CSV export; dashboard findings cards, per-document progress drill-downs, jump to requirement from findings; suspect impact modal groups direct/downstream links |
| Baselines and comments | Create baseline with notes, edit notes, baseline compare modal with added/removed/changed/suspect stats, per-object comparison from History, restore preview before confirm, undo restore; open/resolved comment filter and resolve toggle |
| Export, print and presets | Built-in and saved export presets, save/reopen/apply/delete preset, export options applied to HTML, print dialog via Ctrl+P captures scope/cover/TOC/page-break options |
| Folder and Git | In-memory folder save writes stable sorted JSON, trailing newline and idempotent `.gitattributes`; external file change is detected, banner offers Reload/Keep local copy; dirty reload asks for confirmation; Reload picks up the external document; mocked remembered handle shows Reconnect banner and reconnect requests permission and attaches the folder |
| Keyboard and responsive | New shortcuts listed and working (Ctrl+Shift+F, Ctrl+P dialog, `?`, Alt+arrows, Space); 390 px layout has no horizontal overflow in Documents, Matrix, Dashboard, Baselines, bulk bar, drawer and inspector |
| `file://` launch | Boots from disk with the demo project, persists state in localStorage across reload, no console errors |

### 2.3 Not covered by automation

- Real operating-system picker prompts for Save As Folder / Open Folder and native browser
  permission prompts on reconnect; the paths are exercised with an in-memory directory handle and
  a mocked recalled handle. A manual click-through on a real folder is still recommended.
- Real File System Access handle persistence across a full browser restart (the mock handle
  cannot be structured-cloned into IndexedDB); the storage wrapper is isolated in `RM.IO` and
  fails silently when handles are unavailable.
- Browsers other than Chromium (Firefox, Safari), and screen-reader output (ARIA/focus are
  checked with DOM assertions only). Actual printing to a physical printer was not exercised;
  print output was checked through the export options and iframe path.

---

## 3. Resolved backlog

### 3.1 Resolved backlog from 0.1.9

| Item | Resolution |
| --- | --- |
| P0-1 Deleting a document left dangling links | `RM.removeDocument` removes them in one commit; undo restores |
| P0-2 Reserved attribute IDs accepted on import | Dropped during import with a repair entry |
| P0-3 Duplicate document IDs accepted | Rejected as a fatal import error naming the ID |
| P1-1 Save history setting ignored | `RM.pushHistory` checks `project.metadata.saveHistory` |
| P1-2 Last document could be deleted | Refused with an error toast |
| P1-3 `config/dashboard.json` not round-tripped | Read/written as `project.dashboard`; other `config/*.json` preserved in `project.configFiles` |
| P1-4 Deleted objects displayed as normal | Shown crossed out, read-only, restorable; excluded from stats/matrix/exports |
| P1-5 Stale matrix source after delete | `ensureMatrix()` on every commit, also repairs `source === target` |
| P1-6 Search label overpromises | "Search this document…" |
| P1-7 New requirements had no enum values | Templates set `default: true`; Document Settings edits defaults with `*` |
| P1-8 Suspects clearable only from target | Outgoing rows have Clear; dashboard has a suspect panel |
| P1-9 Structure changes not in history | Records `SwapUp`, `SwapDown`, `Promote`, `Demote` |
| P1-10 Layout broke at 390 px | Header wraps, buttons become icon-only, sidebar is a drawer |
| P1-11 Shallow import validation | Fatal validation + repair pass + import report modal |
| P2 table/tabs/dialog ARIA, labels, headings, live status | Implemented, with focus-visible and coarse-pointer target polish at 0.5.0 |
| P2 storage scale | Baselines moved to IndexedDB with one-time migration |
| P2 tooling and self-test | `tools/validate_reqview.py`; self-checks in Help → About WishList |

### 3.2 Elaboration features delivered in 0.5.0

| Review area | Implementation |
| --- | --- |
| Search and views | Project-wide search/replace with preview/undo (`RM.searchProject`/`replaceInProject`); editable `doc.views` saved views with default view (`D.saveView`); clickable search/finding/link results jump to targets and close the modal |
| Traceability and analysis | Baseline diff (`RM.diffProjects`), suspect impact (`RM.suspectImpact`) with direct/downstream groups, dashboard findings (`RM.analysisFindings`) and drill-down modals, matrix row/column filter, unlinked-only mode and CSV export (`RM.matrixData`, `RM.IO.exportMatrixCsv`) |
| Authoring | Checkbox multi-select with bulk attributes/links (`Store.checkedIds`), drag-and-drop row reorder (`RM.moveObjectTo`), permanent purge of deleted trees (`RM.purgeObject`), attachment drop zone and preview modal |
| Baselines, comments, history | Baseline notes on create/edit, baseline diff modal, restore confirmation with diff preview, per-object baseline compare from History, comment open/resolved filter (resolution was already present) |
| Exports and print | Built-in and saved export presets in `project.exports`, cover/TOC/page-break options in HTML/Markdown/print, print dialog with scope and layout controls |
| Folder and Git | `RM.stableStringify` sorted JSON + trailing newline, automatic idempotent `.gitattributes`, folder signature drift detection with Reload/Keep local copy, remembered folder handles in IndexedDB `reqforge.handles` with Reconnect banner |
| Accessibility and shell | Focus-visible outlines, higher-contrast muted/faint colours, coarse-pointer touch targets, checkbox/drag/action labels, expanded keyboard map (Ctrl+Shift+S/F, Alt+arrows, Space, `?`), responsive rules for new toolbar/banner/analysis/diff layouts |

---

## 4. High-level feature review

### 4.1 Existing features — implemented in 0.5.0

The seven areas below are now implemented and verified (see section 2.2); further polish can be
tracked as small follow-ups rather than a new programme:

1. Search, replace, saved/default views and jump-to-target.
2. Baseline diff, suspect impact analysis and dashboard drill-downs, matrix filtering/export.
3. Multi-select bulk edits, drag reorder, purge and attachment drop/preview.
4. Baseline/object compare, comment resolution filter, baseline metadata and notes.
5. Export presets and cover/TOC/page-break options, print dialog.
6. Stable JSON key order, `.gitattributes`, folder drift detection and reconnect.
7. Keyboard map, focus/contrast/touch-target and responsive polish.

### 4.2 Completely new features (next candidates)

These need a new subsystem and should wait until the structure refactor is complete.

| Feature | Why it is new | Guardrail |
| --- | --- | --- |
| Linked projects and cross-project links | Requires multi-project resolution, link validation across files and a combined matrix | `linkedProjects` already round-trips, so keep the data model compatible |
| CSV/Markdown import and ReqIF / DOCX / XLSX interchange | New parsers and mapping UI beyond the ReqView JSON format | Keep in separate IO modules; never turn the default load path into a parser bundle |
| Project/requirement templates and pattern libraries | Needs a template format, picker and instantiation flow | Reuse `RM.createObject` and existing project schema |
| Workflow and approvals | Status transitions, roles and sign-off records are absent from the current model | Store only ReqView-compatible fields; do not invent required schema fields |
| Test execution tracking | Current "tests" are requirement objects with attributes and links, not runs | Treat as an optional view over existing objects before adding data |
| Real-time collaboration or sync | Contradicts the offline-first, zero-backend constraint | Out of scope unless the product direction changes explicitly |

### 4.3 Structure plan

Keep the no-build, classic-script constraint and split by domain as files approach their comfort
limit (~500–700 lines). Do this as a behaviour-preserving refactor before starting large features.
The 0.5.0 analysis helpers already live in their own `js/analysis.js` module.

1. **Model**: split `js/model.js` into `model-core.js` (normalization, objects, tree, history),
   `model-trace.js` (links, suspect, matrix helpers), `model-import.js` (validate/repair) and
   `model-stats.js` (stats, coverage, activity), all still attaching to `window.RM`.
2. **IO**: split `js/io.js` into `io-project.js` (`.reqw` + folder + handles), and
   `io-export.js` (HTML/CSV/Markdown/matrix/dashboard).
3. **UI shell**: split `js/ui.js` into `ui-shell.js` (render chrome), `ui-events.js` (delegation,
   drag/drop and shortcuts), `ui-actions.js` (action dispatch and file/folder operations); move
   modal/toast helpers into `ui-overlays.js`.
4. **Views**: replace `js/ui-views2.js` with feature files: `ui-view-tabs.js` (inspector tabs),
   `ui-view-matrix.js`, `ui-view-dashboard.js`, `ui-view-baselines.js` and `ui-view-activity.js`.
   Keep `index.html` load order explicit.
5. **Action registry**: stop growing the single `switch` in `UI.handleAction`; let each feature
   script register handlers through a small `UI.registerActions({...})` map while keeping the
   existing delegated click handler.
6. **CSS**: split `css/components.css` into `components.css` (modals/forms/overlays/previews) and
   `views.css` (matrix, dashboard, analysis, activity, baselines, diff); do not create one
   stylesheet per widget.
7. **Rendering boundary**: views stay pure render functions reading `RM.Store.state`; mutations
   go through `Store.commit` or the live-editor checkpoint flow; `io-*` never touches the DOM
   except export/download helpers.
8. **Safety rails**: every split keeps the built-in self-tests green and adds assertions for new
   model/format logic; update `AGENTS.md` load order and `index.html` `?v=` strings together.
   Avoid bundlers, frameworks or extra dependencies.
9. **Sequence**: (a) split `ui-dialogs.js` / `ui.js` action switch first, (b) split model/IO/CSS,
   (c) then start the new subsystems from 4.2 only after a separate design review.

---

## 5. Re-running the checks

```powershell
py -m http.server 8123 --bind 127.0.0.1
```

- App: <http://127.0.0.1:8123/index.html> (also opens from `file:///…/index.html`). After changing
  `js/sample.js`, clear `reqforge.state.v1` in localStorage and the `reqforge` IndexedDB database,
  or the old demo will load. Remembered folder handles are in IndexedDB `reqforge.handles`.
- Built-in self-tests: **Help → About WishList → Run self-tests**, or `await RM.SelfTests.run()`
  in the console.
- Schema validation of an exported `.reqw` or project folder:

```powershell
py tools/validate_reqview.py path\to\project.reqw --fetch
```

`--fetch` downloads the official 2.22 schemas from reqview.com on first use; the schema files are
not committed.
