# WishList

Requirements management that runs in a browser tab. WishList is an offline-first workbench for
user needs, system requirements, tests and risks — plain HTML, CSS and JavaScript with no build
step, no dependencies and no server.

**Live demo:** <https://almorsousa.github.io/WishList/>

<!-- Demo GIF: add when ready, e.g. ![WishList demo](docs/demo.gif) -->

Projects are stored in the **ReqView 2.22 JSON format**: single-file `.reqw` projects open in
ReqView, and project folders (one JSON file per document) work well in Git.

## Run it locally

```powershell
py -m http.server 8123 --bind 127.0.0.1
```

Open <http://127.0.0.1:8123/index.html>. You can also open `index.html` directly from disk; the
app runs from `file://` as well as HTTP. The first launch loads a demo project (needs,
requirements, tests, risks and architecture, linked end to end), and edits autosave in the browser
until you save a `.reqw` file or a project folder.

## What you can do

- **Documents and requirements** — sections, requirements, rich-text descriptions and custom
  attributes (text, number, date, boolean, enum).
- **Search and views** — per-document filters, editable saved views (including a default view),
  and project-wide search and replace.
- **Authoring** — multi-select rows with bulk attribute/link edits, drag to reorder, duplicate,
  delete/restore, and permanent purge of deleted objects. Attachments support drag-and-drop and
  inline previews.
- **Traceability** — typed links with suspect tracking, suspect-link impact analysis, a filterable
  matrix with CSV export and coverage statistics.
- **Analysis and review** — dashboard drill-downs for coverage gaps, orphan and unverified
  requirements, per-object history, resolvable comments, activity and baselines with notes,
  comparison, diff and restore preview.
- **Export and print** — HTML, CSV, Markdown or dashboard reports, reusable export presets, cover
  page/contents/page-break controls, and a print dialog with scope and layout options.
- **Files and Git** — open/save `.reqw` files or project folders, stable Git-friendly JSON,
  automatic `.gitattributes`, external folder-change detection with safe reload, and remembered
  folder reconnection where the browser supports it.

Deleted requirements stay visible (crossed out and read-only) so they can be restored or purged,
but are left out of statistics, the matrix and all exports.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | App shell; loads the classic scripts in a fixed order |
| `js/` | Application code sharing the `window.RM` namespace (`js/selftest.js` holds the built-in self-tests) |
| `css/` | `app.css` (shell, table, inspector) and `components.css` (dialogs, matrix, reports) |
| `tools/validate_reqview.py` | Validates a `.reqw` file or folder against the official 2.22 schemas |
| `PLAN.md` | Test report and remaining roadmap |
| `AGENTS.md` | Conventions for contributors and AI agents |

## Testing

WishList has a built-in self-check: open **Help → About WishList** and tick **Run self-tests**. It
runs the model, analysis and file-format checks in place and reports the pass/fail summary without
leaving the app. The same script exposes `RM.SelfTests.run()` in the browser console.

Validate an exported project against the official ReqView 2.22 schemas:

```powershell
py tools/validate_reqview.py path\to\project.reqw --fetch
```

`--fetch` downloads the schemas on first use; they are not committed to this repository.

## Compatibility and provenance

WishList is an independent, clean-room implementation built from ReqView's published
documentation and JSON schemas. It is not affiliated with Eccam s.r.o. ReqView is a trademark of
Eccam s.r.o.

ReqIF, Word/Excel import, DOCX/XLSX export and vendor integrations are not implemented.

## License

MIT — see [LICENSE](LICENSE).
