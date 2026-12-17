# WishList — Test Report and Roadmap

**Version:** 0.3.0 (`RM.VERSION` in `js/util.js`)
**Scope:** browser test pass against `http://127.0.0.1:8123`, the in-browser self-test page, and
validation of exports against the official ReqView 2.22 JSON schemas.

---

## 1. Current status

Everything from the 0.1.9 backlog (P0 and P1 in full, P2 except the manual checks listed below)
is implemented. The product was renamed from ReqForge to WishList; the repository is
<https://github.com/almorsousa/WishList>. The remaining work is the P3 roadmap in section 4.

## 2. Verification

### 2.1 Automated

| Check | Result |
| --- | --- |
| `tests/selftest.html` | 29 of 29 checks pass, no console errors (re-run at 0.3.0 after the rename) |
| `tools/validate_reqview.py` on an exported `.reqw` | PASS: project and all five documents valid against the official 2.22 schemas; 60 objects, 46 links, 0 dangling, 1 attachment |
| Branding at 0.3.0 | Window title, header, About dialog and HTML/Markdown exports say WishList (v0.3.0); no "ReqForge" left |

The self-test covers the CSV guard, HTML sanitizer, normalization idempotence, history gating,
enum defaults, document removal, deleted-object statistics, the suspect list, import validation
and repairs, folder config round-trip, `.reqw` `configFiles` stripping, CSV BOM/CRLF, and
deleted-object exclusion from HTML and Markdown exports.

### 2.2 Verified in the browser (v0.2.0 code, before the rename)

| Area | Result |
| --- | --- |
| Boot, all five views | No console errors; DOCUMENTS grid semantics and one roving tab stop |
| Import with repairs | Reserved attribute `text` ignored; duplicate ID renumbered; missing ID assigned; dangling link and missing attachment reference removed; undefined enum value kept as a warning; import report lists each repair |
| Fatal import | Duplicate document IDs rejected with a message naming the ID; open project untouched |
| Deleted objects | Shown crossed out, inspector read-only with Restore, Restore records history |
| Keyboard | Arrow keys move between rows; inspector tabs support arrow keys; focus stays in dialogs and returns to the trigger; `aria-labelledby` present |
| Last-document guard | Delete dialog refuses to remove the only document |
| Document delete | 0 dangling links afterwards; undo restores all 46 links; matrix source repaired |
| Settings | `saveHistory: false` suppresses history entries; enum defaults applied to new objects; `*Value` default syntax parses |
| Suspects | Outgoing Clear works; dashboard suspect panel lists and clears the link |
| Baselines | Stored in IndexedDB `reqforge`/`baselines` |
| Structure history | Move up records `SwapUp` |

### 2.3 Not covered by automation

- Opening `index.html` from `file://`.
- Native folder pickers (Save As Folder and Open Folder); folder import was exercised with the
  programmatic loader only.
- Print to PDF and page breaks.
- Visual layout at 390 px (drawer toggle) — checked by code review, not by screenshot.
- Export smoke tests (HTML/CSV/Markdown content) beyond the self-test assertions and branding
  check.

The matrix repair was also re-checked at 0.3.0: after deleting the source document, source and
target are left as two different documents.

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
| P2 tooling and self-test page | `tools/validate_reqview.py`, `tests/selftest.html` |

---

## 4. Roadmap (P3)

1. Project-wide search and replace. Saved views: `views` is preserved on import but cannot be
   edited.
2. Baseline diff: added, removed and changed objects, plus suspect impact.
3. Linked projects: `linkedProjects` round-trips but has no UI.
4. Custom export templates.
5. Bulk operations: multi-select, bulk attribute set, CSV and Markdown import, drag to reorder.
6. Attachments: drag and drop, inline preview.
7. Analysis: coverage gaps, orphan requirements, unverified requirements.
8. Git ergonomics: stable key order, `.gitattributes`, and a working-copy drift check.
9. Purge a deleted object permanently (today Delete marks it deleted; Restore brings it back).

---

## 5. Re-running the checks

```powershell
py -m http.server 8123 --bind 127.0.0.1
```

- App: <http://127.0.0.1:8123/index.html>. After changing `js/sample.js`, clear
  `reqforge.state.v1` in localStorage and the `reqforge` IndexedDB database, or the old demo
  will load.
- Self-test: <http://127.0.0.1:8123/tests/selftest.html> (reads `window.__selftest`).
- Schema validation of an exported `.reqw` or project folder:

```powershell
py tools/validate_reqview.py path\to\project.reqw --fetch
```

`--fetch` downloads the official 2.22 schemas from reqview.com on first use; the schema files are
not committed.
