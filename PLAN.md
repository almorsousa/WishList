# ReqForge — Test Report and Next Steps

**Version:** 0.1.9 (`RM.VERSION` in `js/util.js`)
**Scope:** full browser test pass against `http://127.0.0.1:8123`, plus validation of exported files against the official ReqView 2.22 JSON schemas.

---

## 1. Test results

### 1.1 Passed

| Area | Result |
| --- | --- |
| Boot | Loads from HTTP with no console errors; DEMO restored from autosave |
| Empty project | Every view shows an empty state with no errors |
| Views | Documents, traceability matrix, dashboard, activity and baselines all render |
| Table | Section collapse and expand, status filter, missing-links filter, search (scoped to the current document); counts match |
| Inspector | Details, Links, Files, Discussion and History tabs render and edit |
| Links | Link picker adds and removes links; undo restores them |
| Suspect links | Editing a target's text or attribute flags incoming links; Clear works and is undoable |
| Matrix | Cell toggle adds a link and records an undo step |
| Dashboard | DEMO: 5 documents, 60 objects, 49 requirements, 46 links, 1 suspect |
| Baselines | Create, restore (undoable), delete |
| Activity | 67 events for DEMO |
| Object editing | Duplicate; deleting an object removes its incoming links (46 → 42) and undo restores them |
| Comments and attachments | Add comment; add and remove attachment, each undoable |
| Rich text | Edits commit one "Edit description" undo step on blur and flag incoming links suspect |
| Persistence | Reload restores the project, the open document and edits |
| Shell | Menus; Escape closes menus; Ctrl+Z does not fire inside text fields; theme toggle |
| Sanitizer | `<script>`, `onerror`, `javascript:`, iframe, svg, form, object and meta removed; no event-handler attributes in any view or export |
| `.reqw` export | Valid against the official 2.22 schemas (`project.json`, all five `document.json`, generated `config.json`): 60 objects, 46 links, 0 dangling links, 1 attachment |
| `.reqw` import | Round-trips; invalid JSON and non-ReqView JSON show error toasts and leave the project unchanged |
| Folder save | Mock directory handle receives `project.json`, `documents/*.json` and `attachments/*` |
| Folder import | Constructed `File` list loads 5 documents and 60 objects |
| Other exports | HTML (49 requirement articles, no scripts or event attributes); CSV (BOM, CRLF line endings, formula guard); Markdown; dashboard HTML |

### 1.2 Fixed during this pass

1. **Escape did nothing.** `onKeyDown` in `js/ui.js` referenced an undefined `t`, so Escape threw and menus stayed open.
2. **Ctrl+Z and Ctrl+Y hijacked text fields.** Project undo fired inside the search box and the rich-text editor. Both are now ignored while editing.
3. **CSV formula injection.** `RM.csvCell` (`js/util.js`) prefixes `=`, `+`, `@`, tab, CR and non-numeric leading `-` with `'`. Numbers such as `-42.5` are unchanged.
4. **Phantom shortcut.** Removed "Arrow keys — Navigate rows" from the shortcuts dialog, because rows are not focusable (`js/ui-dialogs.js`).
5. **Version drift.** The About dialog showed v0.1.0 while the assets were newer. The version now comes from `RM.VERSION`.

### 1.3 Not verified by automation

- Opening `index.html` from `file://`. The in-app browser cannot load `file://` URLs.
- Native folder pickers (Save As Folder and Open Folder). Uploading files into the folder input did not trigger the import handler during testing, so folder import was only tested with constructed `File` objects.
- Print to PDF and page breaks.
- Visual layout at phone, tablet and desktop widths. No screenshots were available.
- Keyboard-only operation.

---

## 2. Findings and next steps

Priority: **P0** can corrupt or lose data, so fix it first. **P1** is user-visible wrong behavior or a broken promise. **P2** covers accessibility, scale and tooling. **P3** is the roadmap toward ReqView parity.

### P0 — data integrity

**P0-1. Deleting a document leaves dangling links.**
Deleting SRS takes links from 46 to 19 and leaves 13 objects pointing at deleted targets. The confirm dialog says the links will be removed.
*Where:* `D.deleteDocument`, `js/ui-dialogs.js:300`. It filters `documents` and `hierarchy` only.
*Fix:* collect every `<DOC>-<id>` in the document, including children, and call `RM.removeLinksTo` inside the same `Store.commit`. See also P1-5.
*Done when:* after deleting any document, a dangling-link scan finds none, and undo restores every link.

**P0-2. Imports accept reserved attribute IDs.**
A document that declares attributes `text`, `links` or `id` shows them as editable fields. `links` displays `[object Object]`. Document Settings rejects these IDs (`js/ui-dialogs.js:262`), but import does not. Editing such a field calls `UI.commitAttr`, which writes straight to `obj[attrId]`.
*Fix:* in `RM.normalizeProject` (`js/model.js:28`), drop reserved attribute definitions and show a warning toast that names them.

**P0-3. Imports accept duplicate document IDs.**
Two documents both named `D` import. `RM.getDoc` and `RM.findObject` resolve the first one, so `D-1` in the second document cannot be addressed. Folder save writes each document to `documents/D.json`, so the second overwrites the first on disk. The official schema does not prevent this: `documents` is `uniqueItems`, which compares whole objects, not IDs.
*Fix:* reject duplicate IDs in `RM.IO.loadProjectText` and in the folder loader, with a message that names the ID.

### P1 — wrong behavior or broken promises

**P1-1. The "Save history" setting is ignored.**
With the setting off, editing priority still adds a history entry (2 → 3). The History tab reads the setting and says history is disabled, which contradicts the stored data.
*Where:* `RM.pushHistory`, `js/model.js:302`, called from `ui.js`, `ui-views.js`, `ui-dialogs.js` and `sample.js`.
*Fix:* pass the project flag into `pushHistory` from its callers, or check it in one place. Avoid a module-level global.

**P1-2. Deleting the last document is allowed and produces an invalid export.**
With no documents left, the export contains `documents: []`. The official `project.json` schema requires at least one document (`minItems: 1`).
*Fix:* block deleting the last document, or require replacing it. Optionally validate before export.

**P1-3. Folder `config/dashboard.json` is not round-tripped.**
The Compatibility dialog (`js/ui-dialogs.js:532`) says folders read and write `config/dashboard.json`, and AGENTS.md says folders write it. In the code, folder import never reads that file. Folder save writes it only when `project.dashboard` is set, and nothing sets that property. A ReqView folder's dashboard configuration is therefore dropped on the first save.
*Fix:* either read and write `config/` (keeping unknown files verbatim) or correct the documentation. Decide which first.

**P1-4. Deleted objects appear as normal requirements.**
A `deleted: true` object still shows as a row and is counted (27 in SRS). The 2.22 schema only defines the flag ("Set to true if the document object is marked as deleted") and says nothing about display.
*Fix:* decide whether deleted objects are hidden, dimmed with a Restore action, or kept visible. Check ReqView's behavior before choosing.

**P1-5. The traceability matrix keeps a deleted document as its source.**
After SRS is deleted, the matrix still holds `sourceDoc: "SRS"`, and the From list no longer offers it. `ensureMatrix()` is not called after ordinary commits (`Store.commit`), so the stale value survives until an undo, redo or project load (`js/store.js`).
*Fix:* call `ensureMatrix()` after deletions, or after every commit.

**P1-6. The search label overpromises.**
The placeholder says "Search requirements…" (`js/ui.js:244`), but search covers only the current document.
*Fix:* relabel now ("Search this document…"). Project-wide search is P3-1.

**P1-7. New requirements start with no enum values.**
New objects have empty Type, Status and Priority. `RM.createObject` supports `default: true` on enum values (`js/model.js:217-218`), but no template sets one.
*Fix:* add defaults to the templates, and add a default-value control to Document Settings.

**P1-8. Suspect links can only be cleared from the target side.**
Outgoing rows show a "suspect" badge with no Clear button (`js/ui-views2.js:31`). Incoming rows have one (`js/ui-views2.js:59`).
*Fix:* add Clear to outgoing rows, and add a project-wide suspect queue.

**P1-9. Structure changes are not recorded in history.**
Move up and down, indent and outdent write no history entry. Only `Create` and `Copy` are ever written. The ReqView enum includes `Promote`, `Demote`, `SwapUp` and `SwapDown` for these actions. `RM.historySummary` (`js/model.js:641`) also labels values that are outside that enum (`Delete`, `Move`, `Indent`, `Outdent`, `Duplicate`) and are never written.
*Fix:* record the structure changes with valid enum values, and remove the unused labels.

**P1-10. The layout breaks on narrow screens.**
At a 390 px viewport the page scrolls sideways to 616 px. The sidebar is hidden below 760 px (`css/app.css:481`), and no JavaScript action brings it back.
*Fix:* move Export, Save and the avatar into an overflow menu on narrow screens, and add a sidebar drawer toggle.

**P1-11. Import validation is shallow.**
The import checks only that the file parses as JSON and that it looks like a ReqView file. Invalid JSON and `{"hello":"world"}` get error toasts, but structurally broken projects load silently (see P0-2 and P0-3).
*Fix:* validate missing IDs, non-array `data`, unknown enum values, duplicate object IDs, links to missing targets and attachment references without data. Report each problem and offer a repair path rather than a dead end.

### P2 — accessibility, scale and tooling

- **Table:** rows have no `tabindex`, `role` or `aria-selected`, and the table has no `aria-label`. Add grid semantics and roving focus, add arrow-key navigation, then restore the shortcut row.
- **Inspector tabs:** no `tablist` or `tab` roles.
- **Dialogs:** they have `role="dialog"` and `aria-modal`, but no accessible name (`aria-labelledby`). Add a focus trap and return focus to the trigger on close.
- **Unlabeled control:** the attribute-type `<select>` in Document Settings (`js/ui-dialogs.js:234`) has no label.
- **Heading structure:** the page has no `<h1>`, and headings start at `<h3>`.
- **Live status:** the toast root already has `aria-live="polite"` (`index.html:155`). The save-state indicator (`#header-save-state`) does not.
- **CSV:** the export already includes a UTF-8 BOM and CRLF line endings. What remains is documentation: formula-leading cells are prefixed with `'`, so a round-trip changes that cell's text.
- **Print:** check page breaks and running headers from the real print dialog (manual).
- **Storage scale:** autosave and baselines live in `localStorage`. A DEMO baseline is about 35 KB, and the cap is 20 baselines. A mid-size project plus baselines will approach the browser quota. When storage fills, the app warns, but the working copy can no longer autosave. Move to IndexedDB, or make folder and file saves the primary path for large projects.
- **Tooling:** move `validate_reqview.py` and a schema-fetch step into the repo (`tools/`). Do not commit the schema files until their license is checked.
- **Self-test page:** add `tests/selftest.html`, which loads the classic scripts and asserts model invariants (links resolve, IDs are unique, stats are consistent, export shape). Use it to lock in the P0 fixes. It needs no build step.

### P3 — roadmap

1. Project-wide search and replace. Saved views: `views` is preserved on import but cannot be edited.
2. Baseline diff: added, removed and changed objects, plus suspect impact.
3. Linked projects: `linkedProjects` round-trips but has no UI.
4. Custom export templates.
5. Bulk operations: multi-select, bulk attribute set, CSV and Markdown import, drag to reorder.
6. Attachments: drag and drop, inline preview.
7. Analysis: coverage gaps, orphan requirements, unverified requirements.
8. Git ergonomics: stable key order, `.gitattributes`, and a working-copy drift check.

---

## 3. Suggested order

1. P0-1 to P0-3, each with a regression check.
2. `tests/selftest.html`, to lock in the P0 fixes.
3. P1-1 to P1-3 (history setting, last document, folder config). Then P1-4 to P1-11 by user impact.
4. P2 accessibility sweep, then storage scale.
5. P3 features.

## 4. Re-running the checks

```powershell
py -m http.server 8123 --bind 127.0.0.1
```

Open `http://127.0.0.1:8123/index.html`. After changing `js/sample.js`, clear `reqforge.state.v1` and `reqforge.baselines.v1` in localStorage, or the old demo will load.

Schema validation of an exported `.reqw`:

```powershell
py C:\Users\Almor\AppData\Local\Temp\opencode\validate_reqview.py <file>.reqw
```

The validator and the official 2.22 schemas (`...\opencode\reqview-schemas\`) live outside the repo. See the P2 tooling item.
