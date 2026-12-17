/* WishList — dialogs: project/document settings, link picker, export, help. */
(function () {
  'use strict';
  const RM = window.RM;
  const UI = RM.UI;
  const Store = RM.Store;
  const state = Store.state;
  const esc = RM.escapeHtml;
  const D = (UI.dialogs = UI.dialogs || {});

  function val(id) {
    const el = document.getElementById(id);
    return el ? el.value : '';
  }
  function checked(id) {
    const el = document.getElementById(id);
    return !!(el && el.checked);
  }

  /* ===================================================================== */
  /* New project                                                           */
  /* ===================================================================== */

  D.newProject = function () {
    UI.openModal({
      title: 'New project',
      subtitle: 'Start from the demonstration project or an empty project.',
      body: '<div class="form-grid">' +
        '<label class="field"><span class="field-label">Project ID</span><input id="np-id" value="PROJECT" maxlength="60" data-autofocus></label>' +
        '<label class="field"><span class="field-label">Description</span><textarea id="np-desc" rows="3">New requirements project</textarea></label>' +
        '<label class="field"><span class="field-label">Start from</span><select id="np-template">' +
        '<option value="demo">Demo project — full V-model example</option>' +
        '<option value="empty">Empty project — one blank document</option>' +
        '</select></label>' +
        '</div><p class="form-note">Projects are stored as human-readable JSON. You can save them as a folder and commit that folder to Git.</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="create-project">Create project</button>'
    });
  };

  D.createProject = function () {
    const id = RM.safeFilename(val('np-id').trim(), 'PROJECT');
    const description = val('np-desc').trim() || 'Requirements project';
    const template = val('np-template');
    let project;
    if (template === 'demo') {
      project = RM.buildSampleProject();
      project.id = id;
      project.description = description;
    } else {
      project = RM.newProject({ id: id, description: description });
      const doc = RM.newDocument({ id: 'REQ', name: 'Requirements', attributes: RM.attributeTemplates.srs() }, state.user);
      project.documents.push(doc);
      project.hierarchy = ['REQ'];
    }
    Store.setProject(project, { mode: 'local', source: 'new' });
    UI.closeModal();
    UI.toast('Project ' + id + ' created', 'success');
  };

  /* ===================================================================== */
  /* New document                                                          */
  /* ===================================================================== */

  D.newDocument = function () {
    const templates = RM.templateList.map(function (t) {
      return '<option value="' + t.id + '">' + esc(t.label) + '</option>';
    }).join('');
    UI.openModal({
      title: 'New document',
      subtitle: 'Documents group artifacts of the same kind, for example requirements, tests or risks.',
      body: '<div class="form-grid">' +
        '<label class="field"><span class="field-label">Document ID</span><input id="nd-id" placeholder="SRS" maxlength="40" data-autofocus></label>' +
        '<label class="field"><span class="field-label">Document name</span><input id="nd-name" placeholder="Software Requirements Specification"></label>' +
        '<label class="field"><span class="field-label">Template</span><select id="nd-template">' + templates + '</select></label>' +
        '</div><p class="form-note">The ID is used as the filename in project folders and as the prefix of requirement IDs (for example <code>SRS-12</code>).</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="create-doc">Create document</button>'
    });
  };

  D.createDoc = function () {
    const id = RM.safeFilename(val('nd-id').trim(), 'DOC');
    const name = val('nd-name').trim() || id;
    const template = val('nd-template') || 'blank';
    if (!id) { UI.toast('Document ID is required.', 'error'); return; }
    if (UI.docById(id)) { UI.toast('A document with this ID already exists.', 'error'); return; }
    const attrs = (RM.attributeTemplates[template] || RM.attributeTemplates.blank)();
    Store.commit('New document', function (p) {
      const doc = RM.newDocument({ id: id, name: name, attributes: attrs }, state.user);
      p.documents.push(doc);
      p.hierarchy = p.hierarchy || [];
      p.hierarchy.push(id);
    });
    Store.setDoc(id);
    UI.closeModal();
    UI.toast('Document ' + id + ' created', 'success');
  };

  /* ===================================================================== */
  /* Project settings                                                      */
  /* ===================================================================== */

  D.projectSettings = function (focusSection) {
    const p = state.project;
    const rows = Object.keys(p.traceability || {}).map(function (key) {
      return linkTypeRow(key, p.traceability[key]);
    }).join('');
    const user = state.user;
    UI.openModal({
      title: 'Project settings',
      subtitle: 'Project identity, audit trail and traceability link types.',
      wide: true,
      body: '<div class="settings-section"><h3>Project</h3><div class="form-grid two">' +
        '<label class="field"><span class="field-label">Project ID</span><input id="ps-id" value="' + esc(p.id) + '" maxlength="60"></label>' +
        '<label class="field"><span class="field-label">Description</span><textarea id="ps-desc" rows="2">' + esc(p.description || '') + '</textarea></label>' +
        '</div><label class="chk"><input type="checkbox" id="ps-history"' + (p.metadata && p.metadata.saveHistory !== false ? ' checked' : '') + '> Save history of object changes</label></div>' +
        '<div class="settings-section"><h3>Current user</h3><div class="form-grid three">' +
        '<label class="field"><span class="field-label">Name</span><input id="ps-user-name" value="' + esc(user.name) + '"></label>' +
        '<label class="field"><span class="field-label">Email</span><input id="ps-user-email" type="email" value="' + esc(user.email) + '"></label>' +
        '<label class="field"><span class="field-label">Company</span><input id="ps-user-company" value="' + esc(user.company || '') + '"></label>' +
        '</div><p class="form-note">Used as the author of changes and comments.</p></div>' +
        '<div class="settings-section" id="link-types-section"><div class="section-title-row"><div><h3>Traceability link types</h3><p class="form-note">Each type has a name and labels for the source and target side.</p></div>' +
        '<button class="mini-btn" data-action="add-link-type">' + UI.icon('plus') + ' Add link type</button></div>' +
        '<div class="link-type-head"><span>Key</span><span>Name</span><span>Source label</span><span>Target label</span><span></span></div>' +
        '<div id="link-type-rows">' + rows + '</div></div>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="save-project-settings">Save settings</button>'
    });
    if (focusSection === 'links') {
      const section = document.getElementById('link-types-section');
      if (section) setTimeout(function () { section.scrollIntoView({ block: 'start' }); }, 80);
    }
  };

  function linkTypeRow(key, cfg) {
    const c = cfg || {};
    return '<div class="link-type-row">' +
      '<input data-lt="key" value="' + esc(key || '') + '" placeholder="key"' + (key ? ' readonly' : '') + '>' +
      '<input data-lt="name" value="' + esc(c.name || key || '') + '" placeholder="Name">' +
      '<input data-lt="source" value="' + esc(c.source || '') + '" placeholder="Satisfies">' +
      '<input data-lt="target" value="' + esc(c.target || '') + '" placeholder="Satisfied by">' +
      '<button class="icon-btn" data-action="remove-link-type" title="Remove link type">' + UI.icon('trash') + '</button>' +
      '</div>';
  }

  D.addLinkTypeRow = function () {
    const container = document.getElementById('link-type-rows');
    if (!container) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = linkTypeRow('', {});
    container.appendChild(wrap.firstElementChild);
    const input = container.lastElementChild.querySelector('[data-lt="key"]');
    if (input) input.focus();
  };

  D.saveProjectSettings = function () {
    const id = RM.safeFilename(val('ps-id').trim(), 'PROJECT');
    const description = val('ps-desc').trim() || 'Requirements project';
    const saveHistory = checked('ps-history');
    const user = {
      name: val('ps-user-name').trim() || RM.DEFAULT_USER.name,
      email: val('ps-user-email').trim() || RM.DEFAULT_USER.email,
      company: val('ps-user-company').trim()
    };
    const rows = Array.from(document.querySelectorAll('#link-type-rows .link-type-row'));
    const trace = {};
    let error = '';
    rows.forEach(function (row) {
      const key = row.querySelector('[data-lt="key"]').value.trim();
      if (!key) return;
      if (/\s|\//.test(key)) { error = 'Link type keys cannot contain spaces or slashes: "' + key + '".'; return; }
      if (trace[key]) { error = 'Duplicate link type key: "' + key + '".'; return; }
      const name = row.querySelector('[data-lt="name"]').value.trim() || key;
      const source = row.querySelector('[data-lt="source"]').value.trim() || name;
      const target = row.querySelector('[data-lt="target"]').value.trim() || name + ' by';
      trace[key] = { name: name, source: source, target: target };
    });
    if (error) { UI.toast(error, 'error'); return; }
    if (!Object.keys(trace).length) { UI.toast('Add at least one link type.', 'error'); return; }

    Store.commit('Project settings', function (p) {
      p.id = id;
      p.description = description;
      p.metadata = p.metadata || {};
      p.metadata.saveHistory = saveHistory;
      p.traceability = trace;
      if (state.matrix && !trace[state.matrix.type]) state.matrix.type = Object.keys(trace)[0];
    });
    Store.setUser(user);
    UI.closeModal();
    UI.toast('Project settings saved', 'success');
  };

  /* ===================================================================== */
  /* Document settings                                                     */
  /* ===================================================================== */

  D.docSettings = function () {
    const doc = UI.currentDoc();
    if (!doc) { UI.toast('Select a document first.', 'error'); return; }
    const rows = RM.docAttrDefs(doc).map(attrRow).join('');
    UI.openModal({
      title: 'Document settings',
      subtitle: doc.id + ' · ' + RM.countObjects(doc) + ' objects',
      wide: true,
      body: '<div class="settings-section"><h3>Document</h3><div class="form-grid two">' +
        '<label class="field"><span class="field-label">Document ID</span><input value="' + esc(doc.id) + '" readonly></label>' +
        '<label class="field"><span class="field-label">Document name</span><input id="ds-name" value="' + esc(doc.name) + '"></label>' +
        '</div><p class="form-note">The ID is immutable because it prefixes every object ID and all traceability links.</p></div>' +
        '<div class="settings-section"><div class="section-title-row"><div><h3>Custom attributes</h3><p class="form-note">Attributes add columns to the document table and fields to the inspector. Prefix one enum value with * to make it the default for new objects.</p></div>' +
        '<button class="mini-btn" data-action="add-attr-row">' + UI.icon('plus') + ' Add attribute</button></div>' +
        '<div class="attr-head"><span>ID</span><span>Label</span><span>Type</span><span>Enum values</span><span>Multi</span><span></span></div>' +
        '<div id="attr-rows">' + rows + '</div></div>',
      footer: '<button class="btn btn-danger left" data-action="delete-document" data-doc="' + esc(doc.id) + '">' + UI.icon('trash') + 'Delete document</button>' +
        '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="save-doc-settings">Save document</button>'
    });
  };

  const ATTR_TYPES = ['string', 'int', 'real', 'bool', 'date', 'enum', 'xhtml'];

  function attrRow(def) {
    const d = def || {};
    const typeOptions = ATTR_TYPES.map(function (t) {
      return '<option value="' + t + '"' + (d.type === t ? ' selected' : '') + '>' + t + '</option>';
    }).join('');
    const values = (d.values || []).map(function (v) {
      const text = v.label && v.label !== v.key ? v.key + '=' + v.label : v.key;
      return (v.default ? '*' : '') + text;
    }).join(', ');
    return '<div class="attr-row">' +
      '<input data-attr-field="id" aria-label="Attribute ID" value="' + esc(d.id || '') + '" placeholder="attrId"' + (d.id ? ' readonly' : '') + '>' +
      '<input data-attr-field="name" aria-label="Attribute label" value="' + esc(d.name || '') + '" placeholder="Label">' +
      '<select data-attr-field="type" aria-label="Attribute type">' + typeOptions + '</select>' +
      '<input data-attr-field="values" aria-label="Enum values" value="' + esc(values) + '" placeholder="A, *B, C=Label">' +
      '<label class="chk compact"><input type="checkbox" data-attr-field="multi" aria-label="Multi-valued"' + (d.multiValued ? ' checked' : '') + '> Multi</label>' +
      '<button class="icon-btn" data-action="remove-attr-row" title="Remove attribute" aria-label="Remove attribute">' + UI.icon('trash') + '</button>' +
      '</div>';
  }

  D.addAttrRow = function () {
    const container = document.getElementById('attr-rows');
    if (!container) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = attrRow(null);
    container.appendChild(wrap.firstElementChild);
    const input = container.lastElementChild.querySelector('[data-attr-field="id"]');
    if (input) input.focus();
  };

  D.saveDocSettings = function () {
    const doc = UI.currentDoc();
    if (!doc) return;
    const name = val('ds-name').trim() || doc.id;
    const rows = Array.from(document.querySelectorAll('#attr-rows .attr-row'));
    const attrs = {};
    let error = '';
    rows.forEach(function (row) {
      const id = row.querySelector('[data-attr-field="id"]').value.trim();
      if (!id) return;
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)) { error = 'Attribute ID "' + id + '" must start with a letter or underscore and contain only letters, digits and underscores.'; return; }
      if (RM.RESERVED_ATTR_IDS.has(id)) { error = '"' + id + '" is a reserved object property and cannot be an attribute ID.'; return; }
      if (attrs[id]) { error = 'Duplicate attribute ID "' + id + '".'; return; }
      const type = row.querySelector('[data-attr-field="type"]').value;
      const label = row.querySelector('[data-attr-field="name"]').value.trim();
      const def = { type: type };
      if (label) def.name = label;
      if (type === 'enum') {
        const raw = row.querySelector('[data-attr-field="values"]').value;
        const values = raw.split(',').map(function (part) {
          let text = part.trim();
          const isDefault = text.charAt(0) === '*';
          if (isDefault) text = text.slice(1).trim();
          if (!text) return null;
          const eq = text.indexOf('=');
          const key = eq === -1 ? text : text.slice(0, eq).trim();
          if (!key) return null;
          const value = eq === -1 ? { key: key } : { key: key, label: text.slice(eq + 1).trim() || key };
          if (isDefault) value.default = true;
          return value;
        }).filter(Boolean);
        let hasDefault = false;
        values.forEach(function (value) {
          if (!value.default) return;
          if (hasDefault) delete value.default;
          hasDefault = true;
        });
        if (!values.length) { error = 'Enumeration attribute "' + id + '" needs at least one value.'; return; }
        def.values = values;
        if (row.querySelector('[data-attr-field="multi"]').checked) def.multiValued = true;
      }
      const old = (doc.attributes || {})[id];
      if (old && old.hint) def.hint = old.hint;
      attrs[id] = def;
    });
    if (error) { UI.toast(error, 'error'); return; }

    Store.commit('Document settings', function (p) {
      const d = RM.getDoc(p, doc.id);
      if (!d) return;
      d.name = name;
      d.attributes = attrs;
      RM.touchDoc(d, state.user);
    });
    UI.closeModal();
    UI.toast('Document settings saved', 'success');
  };

  D.deleteDocument = function (docId) {
    const doc = UI.docById(docId);
    if (!doc) return;
    if (state.project.documents.length <= 1) {
      UI.toast('A project needs at least one document. Add another document before deleting this one.', 'error');
      return;
    }
    UI.confirmDialog('Delete document?', 'Delete document "' + doc.name + '" with ' + RM.countObjects(doc) + ' objects? All traceability links to and from its objects will be removed. This can be undone with Ctrl+Z.', function () {
      Store.commit('Delete document', function (p) {
        RM.removeDocument(p, docId);
      });
      const first = state.project.documents[0];
      if (first) Store.setDoc(first.id);
      else { state.currentDocId = null; Store.setView('documents'); UI.renderAll(); }
      UI.closeModal();
      UI.toast('Document deleted', 'success');
    });
  };

  /* ===================================================================== */
  /* Link picker                                                           */
  /* ===================================================================== */

  D.linkPicker = function (type) {
    const sel = UI.selectedEntry();
    if (!sel) return;
    const cfg = RM.linkTypeConfig(state.project, type);
    const sourceRef = sel.doc.id + '-' + sel.obj.id;
    const candidates = [];
    RM.allObjects(state.project).forEach(function (entry) {
      const ref = entry.doc.id + '-' + entry.obj.id;
      if (ref === sourceRef) return;
      candidates.push({ ref: ref, doc: entry.doc, obj: entry.obj });
    });

    const rows = candidates.map(function (c) {
      const text = RM.objectTitle(c.obj);
      return '<label class="picker-row" data-doc="' + esc(c.doc.id) + '" data-search="' + esc((c.ref + ' ' + text + ' ' + c.doc.name).toLowerCase()) + '">' +
        '<input type="checkbox" value="' + c.ref + '" data-link-pick>' +
        '<span class="id-chip">' + c.ref + '</span>' +
        '<span class="picker-title">' + esc(text || '(empty)') + '</span>' +
        '<span class="picker-doc">' + esc(c.doc.id) + '</span></label>';
    }).join('');

    const docOptions = state.project.documents.map(function (d) {
      return '<option value="' + esc(d.id) + '">' + esc(d.name) + '</option>';
    }).join('');

    UI.openModal({
      title: 'Add ' + cfg.name.toLowerCase() + ' link',
      subtitle: 'Choose one or more targets for ' + sourceRef + '.',
      wide: true,
      body: '<div class="picker-controls"><div class="search-box">' + UI.icon('search') +
        '<input id="link-search" placeholder="Search objects…" autocomplete="off" data-autofocus></div>' +
        '<select id="link-doc-filter"><option value="">All documents</option>' + docOptions + '</select></div>' +
        '<div class="picker-list" id="link-candidates">' + (rows || '<p class="muted">No other objects available.</p>') + '</div>',
      footer: '<span class="picker-count" id="link-picker-count">0 selected</span>' +
        '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="link-picker-add">Add selected links</button>'
    });
    UI.modalContext.linkType = type;
    UI.modalContext.sourceRef = sourceRef;
  };

  D.filterLinkPicker = function () {
    const q = String(val('link-search')).trim().toLowerCase();
    const doc = val('link-doc-filter');
    document.querySelectorAll('#link-candidates .picker-row').forEach(function (row) {
      const matchesText = !q || (row.dataset.search || '').indexOf(q) !== -1;
      const matchesDoc = !doc || row.dataset.doc === doc;
      row.style.display = matchesText && matchesDoc ? '' : 'none';
    });
  };

  D.updatePickerCount = function () {
    const n = document.querySelectorAll('#link-candidates input[data-link-pick]:checked').length;
    const el = document.getElementById('link-picker-count');
    if (el) el.textContent = n + ' selected';
  };

  D.addPickedLinks = function () {
    const type = UI.modalContext.linkType;
    const sourceRef = UI.modalContext.sourceRef;
    const targets = Array.from(document.querySelectorAll('#link-candidates input[data-link-pick]:checked')).map(function (x) { return x.value; });
    if (!targets.length) { UI.toast('Select at least one object.', 'error'); return; }
    Store.commit('Add links', function (p) {
      const f = RM.findObject(p, sourceRef);
      if (!f) return;
      targets.forEach(function (target) {
        if (!RM.hasLink(f.obj, type, target)) {
          RM.addLink(f.obj, type, target);
          RM.pushHistory(p, f.obj, state.user, { addedLink: { type: type, target: target } });
        }
      });
      RM.touchDoc(f.doc, state.user);
    });
    UI.closeModal();
    UI.inspectorTab = 'links';
    UI.toast(targets.length + ' link' + (targets.length > 1 ? 's' : '') + ' added', 'success');
  };

  /* ===================================================================== */
  /* Export                                                                */
  /* ===================================================================== */

  D.exportDialog = function () {
    const doc = UI.currentDoc();
    UI.openModal({
      title: 'Export',
      subtitle: 'Generate a shareable specification or a ReqView-compatible project file.',
      body: '<div class="form-grid">' +
        '<label class="field"><span class="field-label">Format</span><select id="export-format" data-autofocus>' +
        '<option value="html">HTML specification (styled, printable)</option>' +
        '<option value="csv">CSV traceability table (Excel)</option>' +
        '<option value="markdown">Markdown specification</option>' +
        '<option value="reqw">ReqView project file (.reqw)</option>' +
        '</select></label>' +
        '<label class="field"><span class="field-label">Scope</span><select id="export-scope">' +
        (doc ? '<option value="current">Current document — ' + esc(doc.name) + '</option>' : '') +
        '<option value="all">All documents</option>' +
        '</select></label></div>' +
        '<p class="form-note">HTML and Markdown exports include descriptions, attributes and traceability. CSV contains one row per object with all attributes and links. CSV cells that start with =, +, - or @ get a leading apostrophe so spreadsheets show them as text. Deleted objects are left out of every export.</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="export-run">' + UI.icon('download') + 'Export</button>'
    });
  };

  D.runExport = function () {
    const format = val('export-format');
    const scope = val('export-scope');
    const docs = scope === 'current' ? [state.currentDocId] : state.project.documents.map(function (d) { return d.id; });
    const base = RM.safeFilename(state.project.id, 'project');
    let filename = '';
    if (format === 'reqw') {
      filename = RM.IO.downloadProject(state.project);
    } else if (format === 'html') {
      filename = base + '-' + (scope === 'current' ? RM.safeFilename(state.currentDocId, 'document') : 'specification') + '.html';
      RM.download(filename, RM.IO.exportHtml(state.project, docs), 'text/html');
    } else if (format === 'csv') {
      filename = base + '-traceability.csv';
      RM.download(filename, RM.IO.exportCsv(state.project, docs), 'text/csv');
    } else if (format === 'markdown') {
      filename = base + '-' + (scope === 'current' ? RM.safeFilename(state.currentDocId, 'document') : 'specification') + '.md';
      RM.download(filename, RM.IO.exportMarkdown(state.project, docs), 'text/markdown');
    }
    UI.closeModal();
    UI.toast('Downloaded ' + filename, 'success');
  };

  /* ===================================================================== */
  /* Baselines                                                             */
  /* ===================================================================== */

  D.baselineCreate = function () {
    const n = Store.listBaselines().length + 1;
    UI.openModal({
      title: 'New baseline',
      subtitle: 'Snapshot the whole project at this point in time.',
      body: '<label class="field"><span class="field-label">Baseline name</span>' +
        '<input id="baseline-name" value="Baseline ' + n + '" data-autofocus></label>' +
        '<p class="form-note">Baselines are stored in this browser. For shared baselines, save the project folder and create a Git tag.</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="baseline-create-confirm">Create baseline</button>'
    });
  };

  D.createBaseline = function () {
    const name = val('baseline-name').trim();
    if (!name) { UI.toast('Enter a baseline name.', 'error'); return; }
    const b = Store.createBaseline(name);
    if (!b) { UI.toast('Could not store the baseline — local storage may be full.', 'error'); return; }
    UI.closeModal();
    if (state.view === 'baselines') UI.renderView();
    UI.toast('Baseline "' + name + '" created', 'success');
  };

  /* ===================================================================== */
  /* Help dialogs                                                          */
  /* ===================================================================== */

  D.shortcuts = function () {
    const rows = [
      ['Ctrl+S', 'Save project (file download or folder write)'],
      ['Ctrl+O', 'Open project file'],
      ['Ctrl+F', 'Search the current document'],
      ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
      ['Ctrl+P', 'Print current document as PDF'],
      ['Alt+N', 'Add a requirement'],
      ['Delete', 'Delete selected object (or purge a deleted one)'],
      ['↑ ↓ Home End', 'Move between rows in the table'],
      ['Enter', 'Show the inspector for the focused row'],
      ['← →', 'Switch inspector tabs when a tab is focused'],
      ['Esc', 'Close dialog, menu or clear search']
    ];
    UI.openModal({
      title: 'Keyboard shortcuts',
      body: '<table class="shortcut-table">' + rows.map(function (r) {
        return '<tr><td><kbd>' + r[0] + '</kbd></td><td>' + esc(r[1]) + '</td></tr>';
      }).join('') + '</table>'
    });
  };

  D.gitGuide = function () {
    UI.openModal({
      title: 'Git workflow',
      subtitle: 'Requirements as source code — human-readable JSON, reviewed and versioned in Git.',
      wide: true,
      body: '<div class="help-section"><h3>1. Save the project as a folder</h3>' +
        '<p>Use <strong>File → Save As Folder</strong> and choose a directory inside your Git working tree. WishList writes:</p>' +
        '<pre>project.json\ndocuments/NEEDS.json\ndocuments/SRS.json\nattachments/…</pre>' +
        '<p>Each document is a separate file, so two engineers can edit different documents without merge conflicts.</p></div>' +
        '<div class="help-section"><h3>2. Commit and review</h3>' +
        '<pre>git init\ngit add .\ngit commit -m "Add requirements baseline v1.0"</pre>' +
        '<p>Because the format is plain JSON, diffs are readable and reviewable in GitHub, GitLab, Bitbucket or Azure DevOps.</p></div>' +
        '<div class="help-section"><h3>3. Baseline with tags</h3>' +
        '<pre>git tag -a v1.0 -m "Requirements baseline v1.0"\ngit push origin main --tags</pre>' +
        '<p>Tags are immutable references to the whole project at a commit. Check out a tag to inspect a historical baseline.</p></div>' +
        '<div class="help-section"><h3>4. Collaborate without conflicts</h3>' +
        '<ul><li>Pull before editing, and commit/push when done.</li><li>Use one document per owner where possible.</li>' +
        '<li>Treat <code>project.json</code> as shared configuration: coordinate changes to link types and hierarchy.</li>' +
        '<li>In ReqView itself, document files can be locked exclusively; this workbench relies on normal Git discipline.</li></ul></div>' +
        '<div class="help-section"><h3>Compatible with ReqView</h3>' +
        '<p>Project files use the ReqView 2.22 JSON schema: <code>id</code>, <code>description</code>, <code>documents</code>, <code>hierarchy</code>, <code>traceability</code>, <code>attachments</code> and <code>metadata</code>.</p></div>'
    });
  };

  D.compatibility = function () {
    UI.openModal({
      title: 'ReqView compatibility',
      subtitle: 'Implemented against the public ReqView 2.22 JSON schemas.',
      wide: true,
      body: '<table class="compat-table"><thead><tr><th>Area</th><th>Support</th></tr></thead><tbody>' +
        '<tr><td>Project file <code>.reqw</code></td><td>Read / write. Documents, attachments, traceability, hierarchy and metadata.</td></tr>' +
        '<tr><td>Project folder</td><td>Read / write. <code>project.json</code>, <code>documents/*.json</code>, <code>attachments/*</code>, <code>config/*.json</code>. Dashboard settings are kept as <code>config/dashboard.json</code>; other config files are preserved unchanged.</td></tr>' +
        '<tr><td>Document schema</td><td>Objects, headings, rich text, custom attributes (string, int, real, bool, date, enum, xhtml), links, history, discussion, attachments, deleted flag. Deleted objects are shown crossed out and read-only, can be restored, and are left out of statistics, the matrix and exports.</td></tr>' +
        '<tr><td>Object IDs</td><td>Automatic immutable <code>&lt;DOC&gt;-&lt;number&gt;</code> identifiers.</td></tr>' +
        '<tr><td>Link types</td><td>Configurable types with source/target role labels and suspect-link records.</td></tr>' +
        '<tr><td>Views / filters</td><td>Table filtering and search; saved view metadata is preserved on import but not edited here.</td></tr>' +
        '<tr><td>Not implemented</td><td>ReqIF, Word/Excel import, DOCX/XLSX export, Jira/Azure DevOps/EA integrations, encrypted files, linked projects.</td></tr>' +
        '</tbody></table><p class="form-note">WishList is an independent workbench built from ReqView’s published documentation and JSON schemas. It is not affiliated with Eccam s.r.o.</p>'
    });
  };

  D.about = function () {
    UI.openModal({
      title: 'About WishList',
      body: '<div class="about"><div class="about-mark">' + UI.icon('logo') + '</div>' +
        '<h3>WishList <span class="muted">v' + esc(RM.VERSION) + '</span></h3>' +
        '<p>A dependency-free, offline-first requirements management workbench for HW/SW and systems engineering.</p>' +
        '<ul><li>Documents, sections and requirements with immutable IDs</li><li>Custom attributes, rich text, attachments and discussions</li>' +
        '<li>Typed traceability, suspect links, matrix and coverage dashboard</li><li>Baselines, audit history, undo/redo and ReqView-compatible JSON</li>' +
        '<li>Git-native project folders and HTML/CSV/Markdown export</li></ul>' +
        '<div class="about-selftest">' +
        '<label class="check-row"><input type="checkbox" id="about-selftest-toggle"> <span>Run self-tests</span></label>' +
        '<div id="about-selftest-result" class="selftest-result" role="status" aria-live="polite"></div>' +
        '</div>' +
        '<p class="form-note">Built as a clean-room reimplementation from ReqView’s public documentation and JSON schemas. ReqView is a trademark of Eccam s.r.o.</p></div>',
      onMount: function (modal) {
        const box = modal.querySelector('#about-selftest-toggle');
        if (box) box.addEventListener('change', function () { D.runSelfTests(); });
      }
    });
  };

  D.runSelfTests = function () {
    const box = document.getElementById('about-selftest-toggle');
    const out = document.getElementById('about-selftest-result');
    if (!out) return;
    if (!box || !box.checked) { out.innerHTML = ''; return; }
    if (!RM.SelfTests) {
      out.textContent = 'Self-tests are not available.';
      return;
    }
    box.disabled = true;
    out.textContent = 'Running self-tests…';
    RM.SelfTests.run().then(function (result) {
      if (!document.body.contains(out)) return;
      if (box && document.body.contains(box)) box.disabled = false;
      out.innerHTML = '';
      const summary = document.createElement('p');
      summary.className = result.failures.length ? 'fail' : 'pass';
      summary.textContent = result.passed + ' of ' + result.total + ' checks passed';
      out.appendChild(summary);
      if (result.failures.length) {
        const list = document.createElement('ul');
        result.failures.forEach(function (failure) {
          const item = document.createElement('li');
          item.textContent = failure.name + ': ' + failure.message;
          list.appendChild(item);
        });
        out.appendChild(list);
      }
    }).catch(function (err) {
      if (!document.body.contains(out)) return;
      if (box && document.body.contains(box)) box.disabled = false;
      out.textContent = 'Self-tests could not run: ' + ((err && err.message) || String(err));
    });
  };
})();
