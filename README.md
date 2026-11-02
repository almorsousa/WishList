# ReqForge

Offline-first requirements management in plain HTML, CSS and JavaScript. It has no build step and no dependencies, and it is compatible with the ReqView 2.22 JSON format.

## Run

```powershell
py -m http.server 8123 --bind 127.0.0.1
```

Then open http://127.0.0.1:8123/index.html. The app is also meant to work when `index.html` is opened directly from `file://`. That path is not yet covered by testing (see PLAN.md).

Node, npm and bundlers are not used.

## Features

- Documents with sections and requirements, rich-text descriptions and custom attributes
- Typed traceability links with suspect tracking, a traceability matrix and a coverage dashboard
- Undo and redo, browser autosave and named baselines
- Open and save ReqView `.reqw` files, or project folders that work well in Git
- Export HTML, CSV, Markdown and dashboard reports

## Layout

- `index.html`: app shell. Scripts load in a fixed order (see AGENTS.md)
- `js/`: classic scripts sharing the `window.RM` namespace
- `css/`: `app.css` and `components.css`
- `PLAN.md`: test report and prioritized next steps
- `AGENTS.md`: conventions for contributors and AI agents

## Status

Early MVP, version 0.1.9. Known gaps are listed in PLAN.md.

## Provenance

ReqForge is an independent implementation, built from ReqView's public file-format documentation and JSON schemas. It is not affiliated with Eccam s.r.o., the makers of ReqView.

## License

Not chosen yet.
