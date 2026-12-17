# WishList — Test Report and Roadmap

**Version:** 0.4.0 (`RM.VERSION` in `js/util.js`)
**Scope:** browser test pass against `file://` and `http://127.0.0.1:8123`, the built-in self-check
(**Help → About WishList → Run self-tests**), and validation of exports against the official
ReqView 2.22 JSON schemas.

---

## 1. Current status

Everything from the 0.1.9 backlog (P0 and P1 in full, P2 except the manual checks listed below)
is implemented. Version 0.4.0 removes the separate self-test page and moves the same 29 checks
into an on-demand checkbox in the About dialog, then closes the remaining manual test gaps.
The product is named WishList; the repository is <https://github.com/almorsousa/WishList>.
The next step is the feature review and structure plan in section 4.

## 2. Verification

### 2.1 Automated

| Check | Result |
| --- | --- |
| Built-in self-tests (Help → About WishList → Run self-tests) | 29 of 29 checks pass at 0.4.0, no console errors; the checkbox can be re-run and reports pass/fail in place |
| `tools/validate_reqview.py` on an exported `.reqw` | PASS: project and all five documents valid against the official 2.22 schemas; 60 objects, 46 links, 0 dangling, 1 attachment |
| Branding at 0.4.0 | Window title, header, About dialog and HTML/Markdown exports say WishList (v0.4.0); no "ReqForge" left |
| Export smoke tests (HTML/CSV/Markdown/dashboard) | HTML has no scripts or inline handlers; CSV is UTF-8 with BOM and CRLF; Markdown carries the WishList attribution; no leftover "ReqForge" strings |

The self-test suite covers the CSV guard, HTML sanitizer, normalization idempotence, history
gating, enum defaults, document removal, deleted-object statistics, the suspect list, import
validation and repairs, folder config round-trip, `.reqw` `configFiles` stripping, CSV BOM/CRLF,
and deleted-object exclusion from HTML and Markdown exports. `RM.SelfTests.run()` resolves to
`{ passed, total, failures }` and has no UI, localStorage or IndexedDB side effects.

### 2.2 Verified in the browser at 0.4.0

| Area | Result |
| --- | --- |
| `file://` launch | `index.html` boots from disk with the demo project, no console errors; edits persist in localStorage across a reload |
| Built-in self-check | Checkbox starts unchecked and idle; ticking it runs the suite in place, reports "29 of 29 checks passed", re-enables the checkbox, and leaves no failures list |
| 390 px layout | No horizontal overflow (`scrollWidth === innerWidth === 390`); header wraps; sidebar opens as a 288 px drawer and closes after picking a document; inspector opens on row selection, closes with its close button, and reopens on the next selection; compact layout hides the empty inspector |
| Folder workflows (mocked handles) | Full UI round-trip with an in-memory directory handle: Save As Folder writes `project.json`, `documents/*.json`, `attachments/*` and `config/*.json`; renaming a document and saving again removes the stale JSON file; Open Folder reads documents, dashboard and extra config files back and shows the import report; the `FileList` fallback loader reads the same folder layout |
| Print / page breaks | Exported HTML prints to PDF (23 pages) with `break-inside: avoid` on requirements, attributes and links and `break-after: avoid` on headings; the app view prints without chrome |
| Prior 0.2.0/0.3.0 checks | Import repair report, fatal duplicate-document rejection, deleted read-only/restore, keyboard roving focus, dialog focus trap, last-document guard, dangling-link cleanup on document delete, history setting, suspect clear, IndexedDB baselines and matrix repair all still pass |

### 2.3 Not covered by automation

- Real operating-system picker prompts for Save As Folder / Open Folder: the code paths are
  exercised with an in-memory directory handle and the FileList fallback, but the native dialog
  itself cannot be driven headlessly. A manual click-through in a desktop browser is still worth
  doing before relying on folder save in production.
- Browsers other than Chromium (Firefox, Safari): the file/folder fallback paths exist, but the
  visual pass was Chromium-only.
- Screen-reader output: ARIA names, live regions, focus order and keyboard operation were checked
  by DOM assertions, not with an assistive technology.

---

## 3. Resolved backlog from 0.1.9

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
| P2 table/tabs/dialog ARIA, labels, headings, live status | Implemented |
| P2 storage scale | Baselines moved to IndexedDB with one-time migration |
| P2 tooling and self-test | `tools/validate_reqview.py`; self-checks moved into Help → About WishList at 0.4.0 |

---

## 4. High-level feature review (0.4.0)

The app already covers the core authoring-to-traceability loop. To keep the codebase from growing
in every direction, the next work is split between **deepening features that already exist** and
**new subsystems that would need their own module**.

### 4.1 Existing features to elaborate

These reuse the current model, views and modals; they should be done first.

| Area | Existing base | Elaboration |
| --- | --- | --- |
| Search and views | Per-document search, status/missing-link filters, `views` preserved on import | Project-wide search and replace; saved views/filters editable in the UI; jump to link target |
| Traceability and analysis | Links, suspect tracking, matrix, dashboard coverage | Baseline diff and suspect impact; coverage-gap, orphan and unverified drills; matrix filtering/export from the matrix view |
| Authoring | One-object editing, move/indent/outdent, duplicate, delete/restore | Multi-select with bulk attribute/link edits, drag to reorder, purge deleted object permanently, attachment drag-and-drop and preview |
| Baselines and history | IndexedDB baselines, per-object history, activity list | Compare an object/baseline before restoring, comments resolution state, baseline metadata/notes |
| Exports and print | HTML, CSV, Markdown, dashboard report, print | Export templates/presets, table-of-contents and cover options, page-break controls |
| Folder and Git workflow | `.reqw` and project-folder round-trip, Git guide | Stable key ordering and `.gitattributes`; detect external folder changes (drift check) and re-open/reload safely; remember granted folder handles where the browser allows it |
| Accessibility and shell | ARIA/focus management, keyboard shortcuts, responsive drawer | Complete keyboard map for every action, focus-visible polish, contrast audit, touch target pass |

### 4.2 Completely new features

These need a new subsystem and should wait until the elaborations above are stable.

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

1. **Model**: split `js/model.js` into `model-core.js` (normalization, objects, tree, history),
   `model-trace.js` (links, suspect, matrix helpers), `model-import.js` (validate/repair) and
   `model-stats.js` (stats, coverage, activity), all still attaching to `window.RM`.
2. **IO**: split `js/io.js` into `io-project.js` (`.reqw` + folder), and `io-export.js`
   (HTML/CSV/Markdown/dashboard).
3. **UI shell**: split `js/ui.js` into `ui-shell.js` (render chrome), `ui-events.js` (delegation
   and shortcuts) and `ui-actions.js` (action dispatch and file operations); move modal/toast
   helpers into `ui-overlays.js`.
4. **Views**: replace `js/ui-views2.js` with one file per large view: `ui-view-tabs.js`
   (inspector tabs), `ui-view-matrix.js`, `ui-view-dashboard.js`, `ui-view-baselines.js` and
   `ui-view-activity.js`. Keep `index.html` load order explicit.
5. **Action registry**: stop growing the single `switch` in `UI.handleAction`; let each feature
   script register its own action handlers through a small `UI.registerActions({...})` map
   (prefix or exact action names) while keeping the existing delegated click handler.
6. **CSS**: split `css/components.css` into `components.css` (modals/forms/overlays) and
   `views.css` (matrix, dashboard, activity, baselines); do not create one stylesheet per widget.
7. **Rendering boundary**: views stay pure render functions reading `RM.Store.state`; mutations
   go through `Store.commit` or the existing live-editor checkpoint flow; `io-*` never touches
   the DOM except export/download helpers.
8. **Safety rails**: every split keeps the built-in self-tests green and adds assertions for new
   model/format logic; update `AGENTS.md` load order and `index.html` `?v=` strings together.
   Avoid bundlers, frameworks or extra dependencies.
9. **Sequence**: (a) refactor above with no visible change, (b) elaborations from 4.1 in order:
   baseline diff, bulk operations, coverage drills, folder drift/permissions, then search/replace
   and saved views, (c) new subsystems from 4.2 only after a separate design review.

---

## 5. Re-running the checks

```powershell
py -m http.server 8123 --bind 127.0.0.1
```

- App: <http://127.0.0.1:8123/index.html> (also opens from `file:///…/index.html`). After changing
  `js/sample.js`, clear `reqforge.state.v1` in localStorage and the `reqforge` IndexedDB database,
  or the old demo will load.
- Built-in self-tests: **Help → About WishList → Run self-tests**, or `await RM.SelfTests.run()`
  in the console.
- Schema validation of an exported `.reqw` or project folder:

```powershell
py tools/validate_reqview.py path\to\project.reqw --fetch
```

`--fetch` downloads the official 2.22 schemas from reqview.com on first use; the schema files are
not committed.
