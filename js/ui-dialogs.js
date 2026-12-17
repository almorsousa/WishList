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
  /* Saved views                                                           */
  /* ===================================================================== */

  D.saveView = function () {
    const doc = UI.currentDoc();
    if (!doc) { UI.toast('Select a document first.', 'error'); return; }
    const suggested = RM.matchSavedView(doc, {
      search: state.search, status: state.statusFilter, missingOnly: state.missingOnly
    }) || '';
    const filters = [];
    if (state.search) filters.push('Search: "' + state.search + '"');
    if (state.statusFilter) filters.push('Status: ' + state.statusFilter);
    if (state.missingOnly) filters.push('Missing links only');
    const summary = filters.length ? filters.join(' · ') : 'No filters (all objects)';
    UI.openModal({
      title: 'Save view',
      subtitle: 'Store the current table filters for ' + doc.id + '.',
      body: '<label class="field"><span class="field-label">View name</span>' +
        '<input id="view-name" value="' + esc(suggested) + '" placeholder="e.g. Draft SRS" maxlength="60" data-autofocus></label>' +
        '<p class="form-note">Current filters: ' + esc(summary) + '</p>' +
        '<label class="chk"><input type="checkbox" id="view-default"> Use as the default view when opening this document</label>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="save-view-confirm">Save view</button>'
    });
    UI.modalContext.docId = doc.id;
  };

  D.saveViewConfirm = function () {
    const docId = UI.modalContext.docId;
    const name = val('view-name').trim();
    if (!docId) return;
    if (!name) { UI.toast('Enter a view name.', 'error'); return; }
    if (name.length > 60) { UI.toast('View name is too long.', 'error'); return; }
    const makeDefault = checked('view-default');
    Store.commit('Save view', function (p) {
      const d = RM.getDoc(p, docId);
      if (!d) return;
      if (!d.views || typeof d.views !== 'object' || Array.isArray(d.views)) d.views = {};
      if (makeDefault) {
        Object.keys(d.views).forEach(function (k) {
          if (d.views[k] && typeof d.views[k] === 'object') delete d.views[k].default;
        });
      }
      const existing = d.views[name] && typeof d.views[name] === 'object' ? d.views[name] : {};
      const view = Object.assign({}, existing);
      view.filter = Array.isArray(view.filter) ? view.filter : [];
      view.wishlist = {
        search: state.search || '',
        status: state.statusFilter || '',
        missingOnly: !!state.missingOnly
      };
      if (makeDefault) view.default = true;
      else delete view.default;
      d.views[name] = view;
      RM.touchDoc(d, state.user);
    });
    UI.closeModal();
    UI.renderToolbar();
    UI.renderView();
    UI.toast('View "' + name + '" saved', 'success');
  };

  /* ===================================================================== */
  /* Project-wide search and replace                                       */
  /* ===================================================================== */

  function searchReplaceOptions() {
    const scope = val('sr-scope');
    return {
      query: val('sr-query').trim(),
      replacement: val('sr-replace'),
      caseSensitive: checked('sr-case'),
      scopeDocId: scope === 'current' ? state.currentDocId : null,
      fields: { heading: checked('sr-headings'), text: checked('sr-text'), attrs: checked('sr-attrs') }
    };
  }

  D.searchReplace = function () {
    const doc = UI.currentDoc();
    UI.openModal({
      title: 'Search and replace',
      subtitle: 'Find or replace text across headings, descriptions and text attributes.',
      wide: true,
      body: '<div class="form-grid two">' +
        '<label class="field"><span class="field-label">Find</span><input id="sr-query" data-autofocus placeholder="Text to find" autocomplete="off"></label>' +
        '<label class="field"><span class="field-label">Replace with</span><input id="sr-replace" placeholder="Replacement (can be empty)" autocomplete="off"></label>' +
        '</div><div class="form-grid two">' +
        '<label class="field"><span class="field-label">Scope</span><select id="sr-scope">' +
        (doc ? '<option value="current">Current document — ' + esc(doc.name) + '</option>' : '') +
        '<option value="all">All documents</option></select></label>' +
        '<div class="field"><span class="field-label">Fields and options</span><div class="sr-options">' +
        '<label class="chk compact"><input type="checkbox" id="sr-case"> Match case</label>' +
        '<label class="chk compact"><input type="checkbox" id="sr-headings" checked> Headings</label>' +
        '<label class="chk compact"><input type="checkbox" id="sr-text" checked> Descriptions</label>' +
        '<label class="chk compact"><input type="checkbox" id="sr-attrs" checked> Text attributes</label>' +
        '</div></div></div>' +
        '<div class="sr-preview" id="sr-preview" role="status" aria-live="polite"><p class="muted">Type text to find matches.</p></div>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Close</button>' +
        '<button class="btn btn-primary" data-action="sr-run">Replace all</button>'
    });
  };

  D.refreshSearchReplace = function () {
    const out = document.getElementById('sr-preview');
    if (!out) return;
    const opts = searchReplaceOptions();
    if (!opts.query) {
      out.innerHTML = '<p class="muted">Type text to find matches.</p>';
      return;
    }
    const matches = RM.searchProject(state.project, opts);
    if (!matches.length) {
      out.innerHTML = '<p class="muted">No matches found.</p>';
      return;
    }
    const total = matches.reduce(function (n, m) { return n + m.count; }, 0);
    const rows = matches.slice(0, 80).map(function (m) {
      return '<div class="sr-row"><button class="ref-link" data-action="link-open" data-target="' + esc(m.ref) + '">' + esc(m.ref) + '</button>' +
        '<span class="sr-field">' + esc(m.fieldLabel) + '</span>' +
        '<span class="sr-snippet">' + RM.highlightQuery(m.snippet, opts.query, opts.caseSensitive) + '</span>' +
        (m.count > 1 ? '<span class="badge tone-gray">' + m.count + '</span>' : '') + '</div>';
    }).join('');
    out.innerHTML = '<p class="sr-summary"><strong>' + total + '</strong> match' + (total === 1 ? '' : 'es') + ' in ' +
      matches.length + ' field' + (matches.length === 1 ? '' : 's') + '</p>' + rows +
      (matches.length > 80 ? '<p class="muted small">Showing 80 of ' + matches.length + ' fields. Replace all applies to every match.</p>' : '');
  };

  D.runReplaceAll = function () {
    const opts = searchReplaceOptions();
    if (!opts.query) { UI.toast('Enter text to find.', 'error'); return; }
    if (!opts.fields.heading && !opts.fields.text && !opts.fields.attrs) { UI.toast('Select at least one field to search.', 'error'); return; }
    const matches = RM.searchProject(state.project, opts);
    if (!matches.length) { UI.toast('No matches found.', 'info'); return; }
    let result = { count: 0, objects: 0 };
    Store.commit('Search and replace', function (p) {
      result = RM.replaceInProject(p, Object.assign({}, opts, { user: state.user }));
    });
    UI.closeModal();
    UI.toast(result.count
      ? 'Replaced ' + result.count + ' occurrence' + (result.count === 1 ? '' : 's') + ' in ' + result.objects + ' object' + (result.objects === 1 ? '' : 's')
      : 'No changes made.', result.count ? 'success' : 'info');
  };

  /* ===================================================================== */
  /* Bulk edit attributes and links                                        */
  /* ===================================================================== */

  function bulkAttrControl(def) {
    if (def.type === 'enum' && def.multiValued) {
      return '<input data-bulk-value type="text" placeholder="Comma-separated keys" aria-label="' + esc(def.name || def.id) + '">';
    }
    if (def.type === 'enum') {
      const options = ['<option value="">—</option>'].concat((def.values || []).map(function (v) {
        return '<option value="' + esc(v.key) + '">' + esc(v.label || v.key) + '</option>';
      })).join('');
      return '<select data-bulk-value aria-label="' + esc(def.name || def.id) + '">' + options + '</select>';
    }
    if (def.type === 'bool') {
      return '<select data-bulk-value aria-label="' + esc(def.name || def.id) + '"><option value="">—</option><option value="true">Yes</option><option value="false">No</option></select>';
    }
    if (def.type === 'xhtml') {
      return '<textarea data-bulk-value rows="2" aria-label="' + esc(def.name || def.id) + '"></textarea>';
    }
    const type = def.type === 'int' || def.type === 'real' ? 'number' : def.type === 'date' ? 'date' : 'text';
    return '<input data-bulk-value type="' + type + '"' + (def.type === 'real' ? ' step="any"' : '') + ' aria-label="' + esc(def.name || def.id) + '">';
  }

  D.bulkAttrs = function () {
    const count = state.checkedIds.length;
    const doc = UI.currentDoc();
    if (!count) { UI.toast('Select objects with the row checkboxes first.', 'info'); return; }
    if (!doc) return;
    const attrs = RM.docAttrDefs(doc);
    if (!attrs.length) { UI.toast('This document has no custom attributes. Define them in Document Settings.', 'info'); return; }
    const rows = attrs.map(function (def) {
      return '<div class="bulk-attr-row" data-attr-id="' + esc(def.id) + '">' +
        '<label class="chk compact bulk-attr-toggle"><input type="checkbox" data-bulk-enable> <span>' + esc(def.name || def.id) + '</span></label>' +
        bulkAttrControl(def) + '</div>';
    }).join('');
    UI.openModal({
      title: 'Bulk edit attributes',
      subtitle: 'Apply attribute values to ' + count + ' selected object' + (count === 1 ? '' : 's') + ' in ' + doc.id + '.',
      wide: true,
      body: '<p class="form-note">Tick the attributes you want to change. Unticked attributes stay untouched. Deleted objects are skipped.</p>' +
        '<div class="bulk-attrs" id="bulk-attr-rows">' + rows + '</div>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="bulk-attrs-run">Apply to ' + count + ' object' + (count === 1 ? '' : 's') + '</button>'
    });
  };

  D.runBulkAttrs = function () {
    const refs = state.checkedIds.slice();
    const doc = UI.currentDoc();
    if (!refs.length || !doc) return;
    const updates = [];
    let error = '';
    Array.from(document.querySelectorAll('#bulk-attr-rows .bulk-attr-row')).forEach(function (row) {
      if (error) return;
      const enable = row.querySelector('[data-bulk-enable]');
      if (!enable || !enable.checked) return;
      const attrId = row.dataset.attrId;
      const def = (doc.attributes || {})[attrId] || { id: attrId, type: 'string' };
      const input = row.querySelector('[data-bulk-value]');
      let value = input ? input.value : '';
      if (def.type === 'enum' && def.multiValued) {
        value = String(value).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        value.forEach(function (key) {
          if (!(def.values || []).some(function (v) { return v.key === key; })) error = 'Unknown value "' + key + '" for ' + (def.name || attrId) + '.';
        });
      } else if (def.type === 'bool') {
        if (value === '') value = '';
        else value = value === 'true';
      } else if (def.type === 'int') {
        if (value === '') value = '';
        else { value = parseInt(value, 10); if (isNaN(value)) error = 'Enter a whole number for ' + (def.name || attrId) + '.'; }
      } else if (def.type === 'real') {
        if (value === '') value = '';
        else { value = parseFloat(value); if (isNaN(value)) error = 'Enter a number for ' + (def.name || attrId) + '.'; }
      } else if (def.type === 'xhtml') {
        value = RM.sanitizeHtml(value);
      }
      updates.push({ attrId: attrId, def: def, value: value });
    });
    if (error) { UI.toast(error, 'error'); return; }
    if (!updates.length) { UI.toast('Tick at least one attribute to change.', 'error'); return; }
    let touched = 0;
    Store.commit('Bulk edit attributes', function (p) {
      refs.forEach(function (ref) {
        const f = RM.findObject(p, ref);
        if (!f) return;
        if (RM.deletedKeys(f.doc).has(f.doc.id + ':' + f.obj.id)) return;
        const changed = {};
        updates.forEach(function (u) {
          const old = f.obj[u.attrId];
          if (JSON.stringify(old === undefined ? '' : old) === JSON.stringify(u.value)) return;
          RM.flagIncomingSuspect(p, ref);
          f.obj[u.attrId] = u.value;
          changed[u.attrId] = { old: old, new: u.value };
        });
        if (Object.keys(changed).length) {
          touched += 1;
          RM.pushHistory(p, f.obj, state.user, { attributesChanged: changed });
          RM.touchDoc(f.doc, state.user);
        }
      });
    });
    UI.closeModal();
    UI.toast(touched ? 'Updated ' + touched + ' object' + (touched === 1 ? '' : 's') : 'No values changed.', touched ? 'success' : 'info');
  };

  D.bulkLinks = function () {
    const count = state.checkedIds.length;
    if (!count) { UI.toast('Select objects with the row checkboxes first.', 'info'); return; }
    const types = Object.keys(state.project.traceability || {});
    if (!types.length) { UI.toast('Define at least one link type first.', 'error'); return; }
    const typeOptions = types.map(function (t) {
      return '<option value="' + esc(t) + '">' + esc(RM.linkTypeConfig(state.project, t).name) + '</option>';
    }).join('');
    const candidates = [];
    (state.project.documents || []).forEach(function (doc) {
      RM.walkLive(doc, function (obj) {
        const ref = doc.id + '-' + obj.id;
        candidates.push({ ref: ref, doc: doc, obj: obj });
      });
    });
    const rows = candidates.map(function (c) {
      const text = RM.objectTitle(c.obj) || '(empty)';
      return '<label class="picker-row" data-doc="' + esc(c.doc.id) + '" data-search="' + esc((c.ref + ' ' + text + ' ' + c.doc.name).toLowerCase()) + '">' +
        '<input type="checkbox" value="' + esc(c.ref) + '" data-bulk-link-target>' +
        '<span class="id-chip">' + esc(c.ref) + '</span>' +
        '<span class="picker-title">' + esc(text) + '</span>' +
        '<span class="picker-doc">' + esc(c.doc.id) + '</span></label>';
    }).join('');
    UI.openModal({
      title: 'Bulk edit links',
      subtitle: 'Add or remove links on ' + count + ' selected object' + (count === 1 ? '' : 's') + '.',
      wide: true,
      body: '<div class="form-grid three">' +
        '<label class="field"><span class="field-label">Link type</span><select id="bulk-link-type">' + typeOptions + '</select></label>' +
        '<label class="field"><span class="field-label">Operation</span><select id="bulk-link-op"><option value="add">Add links</option><option value="remove">Remove links</option></select></label>' +
        '<label class="field"><span class="field-label">Find targets</span><div class="search-box">' + UI.icon('search') +
        '<input id="bulk-link-search" placeholder="Search target objects…" autocomplete="off" data-autofocus></div></label>' +
        '</div><div class="picker-list" id="bulk-link-targets">' + (rows || '<p class="muted">No live objects available.</p>') + '</div>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="bulk-links-run">Apply links</button>'
    });
  };

  D.filterBulkLinkTargets = function () {
    const q = String(val('bulk-link-search')).trim().toLowerCase();
    document.querySelectorAll('#bulk-link-targets .picker-row').forEach(function (row) {
      row.style.display = (!q || (row.dataset.search || '').indexOf(q) !== -1) ? '' : 'none';
    });
  };

  D.runBulkLinks = function () {
    const refs = state.checkedIds.slice();
    const type = val('bulk-link-type');
    const op = val('bulk-link-op') === 'remove' ? 'remove' : 'add';
    const targets = Array.from(document.querySelectorAll('#bulk-link-targets input[data-bulk-link-target]:checked')).map(function (x) { return x.value; });
    if (!refs.length) { UI.toast('Select source objects first.', 'error'); return; }
    if (!type || !targets.length) { UI.toast('Choose a link type and at least one target object.', 'error'); return; }
    let changed = 0;
    Store.commit(op === 'remove' ? 'Bulk remove links' : 'Bulk add links', function (p) {
      refs.forEach(function (ref) {
        const f = RM.findObject(p, ref);
        if (!f) return;
        if (RM.deletedKeys(f.doc).has(f.doc.id + ':' + f.obj.id)) return;
        let objChanged = false;
        targets.forEach(function (target) {
          if (target === ref) return;
          if (op === 'add') {
            if (RM.hasLink(f.obj, type, target)) return;
            RM.addLink(f.obj, type, target);
            RM.pushHistory(p, f.obj, state.user, { addedLink: { type: type, target: target } });
            objChanged = true;
          } else {
            if (!RM.hasLink(f.obj, type, target)) return;
            RM.removeLink(f.obj, type, target);
            RM.pushHistory(p, f.obj, state.user, { removedLink: { type: type, target: target } });
            objChanged = true;
          }
          changed += 1;
        });
        if (objChanged) RM.touchDoc(f.doc, state.user);
      });
    });
    UI.closeModal();
    UI.toast(changed ? (op === 'add' ? 'Added ' : 'Removed ') + changed + ' link' + (changed === 1 ? '' : 's') : 'No links changed.', changed ? 'success' : 'info');
  };

  /* ===================================================================== */
  /* Attachment preview                                                    */
  /* ===================================================================== */

  D.attachmentPreview = function (id) {
    const att = state.project.attachments && state.project.attachments[id];
    if (!att || !att.data) { UI.toast('Attachment data is not available.', 'error'); return; }
    const data = att.data;
    const mimeMatch = /^data:([^;,]+)/i.exec(data);
    const mime = mimeMatch ? mimeMatch[1].toLowerCase() : RM.mimeFromName(id);
    const size = Math.round((data.length * 3) / 4);
    let preview;
    if (/^image\//i.test(mime) && mime !== 'image/svg+xml') {
      preview = '<img class="attachment-preview-img" src="' + esc(data) + '" alt="' + esc(id) + '">';
    } else if (/^image\/svg\+xml$/i.test(mime)) {
      preview = '<img class="attachment-preview-img" src="' + esc(data) + '" alt="' + esc(id) + '">';
    } else if (mime === 'application/pdf') {
      preview = '<iframe class="attachment-frame" title="' + esc(id) + '" src="' + esc(data) + '"></iframe>';
    } else if (/^(text\/|application\/(json|xml|markdown))/i.test(mime) || /\.(txt|csv|json|md|log|xml)$/i.test(id)) {
      const text = RM.dataUrlToText(data);
      preview = '<pre class="attachment-text">' + esc(RM.truncate(text || '(empty file)', 30000)) + '</pre>';
    } else {
      preview = '<div class="attachment-preview-empty">' + UI.icon('doc') + '<p>' + esc(id) + '</p><p class="muted small">Preview is not available for this file type. Use Download to open it.</p></div>';
    }
    UI.openModal({
      title: 'Attachment preview',
      subtitle: id + ' · ' + (mime || 'file') + ' · ' + RM.byteSize(size),
      wide: true,
      body: '<div class="attachment-preview">' + preview + '</div>',
      footer: '<a class="btn btn-secondary" href="' + esc(data) + '" download="' + esc(id) + '">' + UI.icon('download') + 'Download</a>' +
        '<button class="btn btn-primary" data-action="modal-close">Close</button>'
    });
  };

  /* ===================================================================== */
  /* Export                                                                */
  /* ===================================================================== */

  const BUILTIN_EXPORT_PRESETS = {
    'builtin:full': { format: 'html', scope: 'all', cover: true, toc: true, pageBreaks: true },
    'builtin:review': { format: 'html', scope: 'all', cover: false, toc: true, pageBreaks: true },
    'builtin:csv': { format: 'csv', scope: 'all', cover: false, toc: false, pageBreaks: false },
    'builtin:git': { format: 'markdown', scope: 'all', cover: false, toc: true, pageBreaks: false }
  };
  const BUILTIN_EXPORT_LABELS = {
    'builtin:full': 'Full specification (HTML)',
    'builtin:review': 'Review report (HTML)',
    'builtin:csv': 'Traceability table (CSV)',
    'builtin:git': 'Git Markdown'
  };
  const DEFAULT_EXPORT_SETTINGS = { format: 'html', scope: 'all', cover: true, toc: true, pageBreaks: true };

  function savedPresetOptions() {
    const list = [];
    (state.project.exports || []).forEach(function (ex, index) {
      if (ex && ex.wishlist && ex.name) list.push({ index: index, preset: ex });
    });
    return list;
  }

  function exportPresetSettings(value) {
    if (!value) return null;
    if (BUILTIN_EXPORT_PRESETS[value]) return Object.assign({}, BUILTIN_EXPORT_PRESETS[value]);
    if (value.indexOf('saved:') === 0) {
      const index = parseInt(value.slice(6), 10);
      const ex = (state.project.exports || [])[index];
      if (ex && ex.wishlist) return Object.assign({}, ex.wishlist);
    }
    return null;
  }

  function exportSettingsFromModal() {
    return {
      format: val('export-format'),
      scope: val('export-scope'),
      cover: checked('export-cover'),
      toc: checked('export-toc'),
      pageBreaks: checked('export-page-breaks')
    };
  }

  function selectOptions(pairs, selected) {
    return pairs.map(function (pair) {
      return '<option value="' + esc(pair[0]) + '"' + (pair[0] === selected ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
    }).join('');
  }

  D.exportDialog = function (selectedPreset) {
    const doc = UI.currentDoc();
    const settings = exportPresetSettings(selectedPreset) || Object.assign({}, DEFAULT_EXPORT_SETTINGS);
    const saved = savedPresetOptions();
    const savedOpts = saved.map(function (item) {
      const value = 'saved:' + item.index;
      return '<option value="' + value + '"' + (selectedPreset === value ? ' selected' : '') + '>' + esc(item.preset.name) + '</option>';
    }).join('');
    const formatOpts = selectOptions([
      ['html', 'HTML specification (styled, printable)'],
      ['csv', 'CSV traceability table (Excel)'],
      ['markdown', 'Markdown specification'],
      ['reqw', 'ReqView project file (.reqw)']
    ], settings.format || 'html');
    const scopeOpts = (doc ? '<option value="current"' + (settings.scope === 'current' ? ' selected' : '') + '>Current document — ' + esc(doc.name) + '</option>' : '') +
      '<option value="all"' + (settings.scope !== 'current' ? ' selected' : '') + '>All documents</option>';
    const presetSelect = '<option value=""' + (!selectedPreset ? ' selected' : '') + '>Default (HTML specification)</option>' +
      Object.keys(BUILTIN_EXPORT_PRESETS).map(function (value) {
        return '<option value="' + value + '"' + (selectedPreset === value ? ' selected' : '') + '>' + esc(BUILTIN_EXPORT_LABELS[value]) + '</option>';
      }).join('') + savedOpts;
    UI.openModal({
      title: 'Export',
      subtitle: 'Generate a shareable specification or a ReqView-compatible project file.',
      wide: true,
      body: '<div class="form-grid three">' +
        '<label class="field"><span class="field-label">Preset</span><select id="export-preset" data-autofocus>' + presetSelect + '</select></label>' +
        '<label class="field"><span class="field-label">Format</span><select id="export-format">' + formatOpts + '</select></label>' +
        '<label class="field"><span class="field-label">Scope</span><select id="export-scope">' + scopeOpts + '</select></label>' +
        '</div>' +
        '<div class="settings-section export-options"><h3>Report options</h3><div class="sr-options">' +
        '<label class="chk compact"><input type="checkbox" id="export-cover"' + (settings.cover !== false ? ' checked' : '') + '> Cover page</label>' +
        '<label class="chk compact"><input type="checkbox" id="export-toc"' + (settings.toc !== false ? ' checked' : '') + '> Table of contents</label>' +
        '<label class="chk compact"><input type="checkbox" id="export-page-breaks"' + (settings.pageBreaks !== false ? ' checked' : '') + '> Page break before each document</label>' +
        '</div><p class="form-note">Cover page, contents and page breaks apply to HTML/print output; contents also adds a document list to Markdown.</p></div>' +
        '<div class="form-grid two export-preset-row">' +
        '<label class="field"><span class="field-label">Save current settings as preset</span>' +
        '<div class="inline-field"><input id="export-preset-name" placeholder="Preset name" maxlength="60" autocomplete="off">' +
        '<button class="btn btn-secondary" data-action="export-save-preset">Save preset</button>' +
        '<button class="btn btn-ghost" data-action="export-delete-preset" title="Delete the selected saved preset">Delete saved</button></div></label>' +
        '</div>' +
        '<p class="form-note">HTML and Markdown exports include descriptions, attributes and traceability. CSV contains one row per object with all attributes and links. CSV cells that start with =, +, - or @ get a leading apostrophe so spreadsheets show them as text. Deleted objects are left out of every export.</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="export-run">' + UI.icon('download') + 'Export</button>'
    });
  };

  D.applyExportPreset = function () {
    const value = val('export-preset');
    const settings = exportPresetSettings(value) || Object.assign({}, DEFAULT_EXPORT_SETTINGS);
    const setVal = function (id, v) { const el = document.getElementById(id); if (el) el.value = v; };
    const setChk = function (id, v) { const el = document.getElementById(id); if (el) el.checked = !!v; };
    setVal('export-format', settings.format || 'html');
    setVal('export-scope', settings.scope === 'current' && !UI.docById(state.currentDocId) ? 'all' : (settings.scope || 'all'));
    setChk('export-cover', settings.cover !== false);
    setChk('export-toc', settings.toc !== false);
    setChk('export-page-breaks', settings.pageBreaks !== false);
    const nameInput = document.getElementById('export-preset-name');
    if (nameInput && value.indexOf('saved:') === 0) {
      const index = parseInt(value.slice(6), 10);
      const ex = (state.project.exports || [])[index];
      if (ex && ex.name) nameInput.value = ex.name;
    }
  };

  D.saveExportPreset = function () {
    const name = val('export-preset-name').trim();
    if (!name) { UI.toast('Enter a preset name.', 'error'); return; }
    const settings = exportSettingsFromModal();
    const list = state.project.exports || [];
    let existingIndex = -1;
    list.forEach(function (ex, index) {
      if (ex && ex.wishlist && ex.name === name) existingIndex = index;
    });
    Store.commit('Save export preset', function (p) {
      if (!Array.isArray(p.exports)) p.exports = [];
      const preset = {
        name: name,
        wishlist: {
          format: settings.format,
          scope: settings.scope,
          cover: settings.cover,
          toc: settings.toc,
          pageBreaks: settings.pageBreaks
        }
      };
      if (existingIndex >= 0) p.exports[existingIndex] = Object.assign({}, p.exports[existingIndex], preset);
      else p.exports.push(preset);
    });
    const savedIndex = existingIndex >= 0 ? existingIndex : (state.project.exports.length - 1);
    UI.closeModal();
    UI.toast('Preset "' + name + '" saved', 'success');
    D.exportDialog('saved:' + savedIndex);
  };

  D.deleteExportPreset = function () {
    const value = val('export-preset');
    if (value.indexOf('saved:') !== 0) { UI.toast('Select a saved preset to delete.', 'info'); return; }
    const index = parseInt(value.slice(6), 10);
    Store.commit('Delete export preset', function (p) {
      if (Array.isArray(p.exports) && p.exports[index]) p.exports.splice(index, 1);
    });
    UI.closeModal();
    UI.toast('Preset deleted', 'success');
    D.exportDialog();
  };

  D.runExport = function () {
    const settings = exportSettingsFromModal();
    const format = settings.format;
    const scope = settings.scope;
    const docs = scope === 'current' ? [state.currentDocId] : state.project.documents.map(function (d) { return d.id; });
    const options = { cover: settings.cover, toc: settings.toc, pageBreaks: settings.pageBreaks };
    const base = RM.safeFilename(state.project.id, 'project');
    let filename = '';
    if (format === 'reqw') {
      filename = RM.IO.downloadProject(state.project);
    } else if (format === 'html') {
      filename = base + '-' + (scope === 'current' ? RM.safeFilename(state.currentDocId, 'document') : 'specification') + '.html';
      RM.download(filename, RM.IO.exportHtml(state.project, docs, options), 'text/html');
    } else if (format === 'csv') {
      filename = base + '-traceability.csv';
      RM.download(filename, RM.IO.exportCsv(state.project, docs), 'text/csv');
    } else if (format === 'markdown') {
      filename = base + '-' + (scope === 'current' ? RM.safeFilename(state.currentDocId, 'document') : 'specification') + '.md';
      RM.download(filename, RM.IO.exportMarkdown(state.project, docs, { toc: settings.toc }), 'text/markdown');
    }
    UI.closeModal();
    UI.toast('Downloaded ' + filename, 'success');
  };

  D.printDialog = function () {
    const doc = UI.currentDoc();
    UI.openModal({
      title: 'Print',
      subtitle: 'Print the current document or the whole project, with control over page breaks.',
      body: '<div class="form-grid">' +
        '<label class="field"><span class="field-label">Scope</span><select id="print-scope" data-autofocus>' +
        (doc ? '<option value="current">Current document — ' + esc(doc.name) + '</option>' : '') +
        '<option value="all">All documents</option></select></label></div>' +
        '<div class="sr-options print-options">' +
        '<label class="chk compact"><input type="checkbox" id="print-cover" checked> Cover page</label>' +
        '<label class="chk compact"><input type="checkbox" id="print-toc"> Table of contents</label>' +
        '<label class="chk compact"><input type="checkbox" id="print-page-breaks"> Page break before each document</label>' +
        '</div><p class="form-note">The print layout uses the same styled report as HTML export. Use your browser print dialog to choose a printer or Save as PDF.</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="print-run">' + UI.icon('print') + 'Print</button>'
    });
  };

  D.runPrint = function () {
    const scope = val('print-scope');
    const docs = scope === 'current' ? [state.currentDocId] : state.project.documents.map(function (d) { return d.id; });
    const options = {
      cover: checked('print-cover'),
      toc: checked('print-toc'),
      pageBreaks: checked('print-page-breaks')
    };
    UI.closeModal();
    UI.doPrint({ docIds: docs, options: options });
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
        '<label class="field"><span class="field-label">Notes</span>' +
        '<textarea id="baseline-notes" rows="3" placeholder="Optional: release scope, review outcome, linked commit or tag…"></textarea></label>' +
        '<p class="form-note">Baselines are stored in this browser. For shared baselines, save the project folder and create a Git tag.</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="baseline-create-confirm">Create baseline</button>'
    });
  };

  D.createBaseline = function () {
    const name = val('baseline-name').trim();
    if (!name) { UI.toast('Enter a baseline name.', 'error'); return; }
    const b = Store.createBaseline(name, val('baseline-notes').trim());
    if (!b) { UI.toast('Could not store the baseline — local storage may be full.', 'error'); return; }
    UI.closeModal();
    if (state.view === 'baselines') UI.renderView();
    UI.toast('Baseline "' + name + '" created', 'success');
  };

  D.editBaselineNotes = function (id) {
    const baseline = Store.getBaseline(id);
    if (!baseline) return;
    UI.openModal({
      title: 'Baseline notes',
      subtitle: baseline.name + ' · ' + RM.formatDateTime(baseline.createdOn),
      body: '<label class="field"><span class="field-label">Notes</span>' +
        '<textarea id="baseline-notes-edit" rows="6" data-autofocus placeholder="Release scope, review outcome, linked commit or tag…">' + esc(baseline.notes || '') + '</textarea></label>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-primary" data-action="save-baseline-notes">Save notes</button>'
    });
    UI.modalContext.baselineId = id;
  };

  D.saveBaselineNotes = function () {
    const id = UI.modalContext.baselineId;
    if (!id) return;
    Store.updateBaseline(id, { notes: val('baseline-notes-edit').trim() });
    UI.closeModal();
    UI.toast('Baseline notes saved', 'success');
  };

  function changesHtml(changes) {
    return '<ul class="diff-changes">' + changes.map(function (c) {
      return '<li><span class="diff-field">' + esc(c.label) + '</span>' +
        '<span class="diff-old">' + esc(RM.truncate(c.old || '—', 180)) + '</span>' +
        '<span class="diff-arrow">→</span>' +
        '<span class="diff-new">' + esc(RM.truncate(c.new || '—', 180)) + '</span></li>';
    }).join('') + '</ul>';
  }

  function diffBody(diff) {
    const s = diff.summary;
    let html = '<div class="diff-summary">' +
      '<div class="diff-stat"><b>' + s.added + '</b><span>added</span></div>' +
      '<div class="diff-stat"><b>' + s.removed + '</b><span>removed</span></div>' +
      '<div class="diff-stat"><b>' + s.changed + '</b><span>changed</span></div>' +
      '<div class="diff-stat' + (s.suspect ? ' warn' : '') + '"><b>' + s.suspect + '</b><span>suspect links</span></div>' +
      '</div>';
    if (!s.added && !s.removed && !s.changed) {
      html += '<p class="muted diff-empty">No differences between this baseline and the current project.</p>';
    }
    if (diff.added.length) {
      html += '<section class="diff-section"><h3>Added <span class="badge tone-green">' + diff.added.length + '</span></h3><div class="diff-rows">' +
        diff.added.slice(0, 120).map(function (e) {
          return '<div class="diff-row"><span class="badge tone-green">+</span><button class="ref-link" data-action="link-open" data-target="' + esc(e.ref) + '">' + esc(e.ref) + '</button>' +
            '<span class="diff-title">' + esc(RM.truncate(e.title, 100)) + '</span><span class="muted small">' + esc(e.docId) + '</span></div>';
        }).join('') + '</div>' + (diff.added.length > 120 ? '<p class="muted small">Showing 120 of ' + diff.added.length + '.</p>' : '') + '</section>';
    }
    if (diff.removed.length) {
      html += '<section class="diff-section"><h3>Removed <span class="badge tone-red">' + diff.removed.length + '</span></h3><div class="diff-rows">' +
        diff.removed.slice(0, 120).map(function (e) {
          return '<div class="diff-row"><span class="badge tone-red">−</span><button class="ref-link" data-action="link-open" data-target="' + esc(e.ref) + '">' + esc(e.ref) + '</button>' +
            '<span class="diff-title">' + esc(RM.truncate(e.title, 100)) + '</span><span class="muted small">' + esc(e.docId) + '</span></div>';
        }).join('') + '</div>' + (diff.removed.length > 120 ? '<p class="muted small">Showing 120 of ' + diff.removed.length + '.</p>' : '') + '</section>';
    }
    if (diff.changed.length) {
      html += '<section class="diff-section"><h3>Changed <span class="badge tone-amber">' + diff.changed.length + '</span></h3>' +
        diff.changed.slice(0, 120).map(function (e) {
          return '<div class="diff-changed"><div class="diff-row"><span class="badge tone-amber">~</span>' +
            '<button class="ref-link" data-action="link-open" data-target="' + esc(e.ref) + '">' + esc(e.ref) + '</button>' +
            '<span class="diff-title">' + esc(RM.truncate(e.title, 100)) + '</span><span class="muted small">' + esc(e.docId) + '</span></div>' +
            changesHtml(e.changes) + '</div>';
        }).join('') + (diff.changed.length > 120 ? '<p class="muted small">Showing 120 of ' + diff.changed.length + '.</p>' : '') + '</section>';
    }
    if (diff.suspectImpact.length) {
      html += '<section class="diff-section"><h3>Suspect link impact <span class="badge tone-amber">' + diff.suspectImpact.length + '</span></h3><div class="diff-rows">' +
        diff.suspectImpact.slice(0, 80).map(function (s) {
          return '<div class="diff-row"><span class="badge suspect">suspect</span>' +
            '<button class="ref-link" data-action="link-open" data-target="' + esc(s.sourceRef) + '">' + esc(s.sourceRef) + '</button>' +
            '<span class="muted small">' + esc(RM.linkTypeConfig(state.project, s.type).name) + ' →</span>' +
            '<button class="ref-link" data-action="link-open" data-target="' + esc(s.targetRef) + '">' + esc(s.targetRef) + '</button>' +
            (s.targetChanged ? '<span class="badge tone-amber">target changed</span>' : '') +
            (s.sourceChanged ? '<span class="badge tone-blue">source changed</span>' : '') + '</div>';
        }).join('') + '</div>' + (diff.suspectImpact.length > 80 ? '<p class="muted small">Showing 80 of ' + diff.suspectImpact.length + '.</p>' : '') + '</section>';
    }
    return html;
  }

  D.showBaselineDiff = function (id) {
    const baseline = Store.getBaseline(id);
    if (!baseline) return;
    const diff = RM.diffProjects(baseline.project, state.project);
    UI.openModal({
      title: 'Baseline comparison',
      subtitle: baseline.name + ' · ' + RM.formatDateTime(baseline.createdOn) +
        ((baseline.createdBy && baseline.createdBy.name) ? ' · ' + baseline.createdBy.name : ''),
      wide: true,
      body: (baseline.notes ? '<p class="baseline-notes">' + esc(baseline.notes) + '</p>' : '') +
        '<p class="form-note diff-direction">Comparing baseline (before) with the current working copy (after). Click any ID to open it.</p>' +
        diffBody(diff),
      footer: '<button class="btn btn-ghost" data-action="modal-close">Close</button>' +
        '<button class="btn btn-secondary" data-action="baseline-restore" data-id="' + esc(id) + '">Restore this baseline…</button>'
    });
  };

  D.baselineRestoreConfirm = function (id) {
    const baseline = Store.getBaseline(id);
    if (!baseline) return;
    const diff = RM.diffProjects(baseline.project, state.project);
    UI.openModal({
      title: 'Restore baseline?',
      subtitle: baseline.name + ' · ' + RM.formatDateTime(baseline.createdOn),
      wide: true,
      body: (baseline.notes ? '<p class="baseline-notes">' + esc(baseline.notes) + '</p>' : '') +
        '<p class="confirm-text">Restoring “' + esc(baseline.name) + '” replaces the working copy with this snapshot. Current changes can be undone with Ctrl+Z.</p>' +
        '<h3 class="diff-heading">What changes if you restore</h3>' + diffBody(diff),
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-secondary" data-action="baseline-diff" data-id="' + esc(id) + '">Compare first</button>' +
        '<button class="btn btn-danger" data-action="baseline-restore-confirm">Restore baseline</button>'
    });
    UI.modalContext.baselineId = id;
  };

  D.confirmRestoreBaseline = function () {
    const id = UI.modalContext.baselineId;
    if (!id) return;
    Store.restoreBaseline(id);
    UI.closeModal();
    UI.toast('Baseline restored', 'success');
  };

  D.compareObjectBaseline = function (ref) {
    const baselines = Store.listBaselines();
    if (!baselines.length) { UI.toast('Create a baseline first to compare objects.', 'info'); return; }
    const options = baselines.map(function (b) {
      return '<option value="' + esc(b.id) + '">' + esc(b.name) + ' · ' + esc(RM.formatDate(b.createdOn)) + '</option>';
    }).join('');
    UI.openModal({
      title: 'Compare object with baseline',
      subtitle: ref,
      wide: true,
      body: '<label class="field"><span class="field-label">Baseline</span><select id="obj-compare-baseline">' + options + '</select></label>' +
        '<div id="obj-compare-preview" class="obj-compare-preview" role="status" aria-live="polite"></div>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Close</button>'
    });
    UI.modalContext.ref = ref;
    D.refreshObjectCompare();
  };

  D.refreshObjectCompare = function () {
    const ref = UI.modalContext.ref;
    const out = document.getElementById('obj-compare-preview');
    if (!ref || !out) return;
    const baseline = Store.getBaseline(val('obj-compare-baseline'));
    if (!baseline) { out.innerHTML = '<p class="muted">Select a baseline.</p>'; return; }
    const diff = RM.diffProjects(baseline.project, state.project);
    const added = diff.added.find(function (e) { return e.ref === ref; });
    const removed = diff.removed.find(function (e) { return e.ref === ref; });
    const changed = diff.changed.find(function (e) { return e.ref === ref; });
    let html = '<p class="muted small">Baseline: ' + esc(baseline.name) + (baseline.notes ? ' — ' + esc(baseline.notes) : '') + '</p>';
    if (added) html += '<p><span class="badge tone-green">Added</span> This object did not exist in the baseline.</p>';
    else if (removed) html += '<p><span class="badge tone-red">Removed</span> This object existed in the baseline but is not in the current project.</p>';
    else if (changed) html += '<h4>Changes since baseline</h4>' + changesHtml(changed.changes);
    else html += '<p class="diff-empty"><span class="badge tone-green">Unchanged</span> This object matches the selected baseline.</p>';
    out.innerHTML = html;
  };

  D.showFindings = function (kind, docId) {
    const labels = {
      uncovered: ['Coverage gaps', 'Requirements without a satisfy link (outgoing or incoming).'],
      orphans: ['Orphan requirements', 'Requirements with no incoming links from any live object.'],
      unverified: ['Unverified requirements', 'Requirements without an incoming verify link from a test or review.'],
      unlinked: ['Unlinked requirements', 'Requirements without any outgoing links.']
    };
    const meta = labels[kind] || labels.uncovered;
    const all = RM.analysisFindings(state.project);
    let list = all[kind] || [];
    if (docId) list = list.filter(function (item) { return item.docId === docId; });
    const doc = docId ? UI.docById(docId) : null;
    const rows = list.map(function (item) {
      return '<div class="finding-row"><button class="ref-link" data-action="link-open" data-target="' + esc(item.ref) + '">' + esc(item.ref) + '</button>' +
        '<span class="finding-title">' + esc(RM.truncate(item.title, 110)) + '</span>' +
        '<span class="muted small">' + esc(item.docName) + ' · ' + item.incoming + ' incoming</span></div>';
    }).join('');
    UI.openModal({
      title: meta[0],
      subtitle: (doc ? 'Document ' + doc.name + ' · ' : 'All documents · ') + list.length + ' requirement' + (list.length === 1 ? '' : 's'),
      wide: true,
      body: '<p class="form-note">' + esc(meta[1]) + ' Click an ID to open the requirement.</p>' +
        (rows ? '<div class="finding-list">' + rows + '</div>' : '<p class="muted diff-empty">No ' + esc(meta[0].toLowerCase()) + ' found.</p>'),
      footer: '<button class="btn btn-ghost" data-action="modal-close">Close</button>'
    });
  };

  D.showSuspectImpact = function () {
    const groups = RM.suspectImpact(state.project);
    const body = groups.length ? groups.map(function (g) {
      const types = Object.keys(g.types).map(function (t) {
        return esc(RM.linkTypeConfig(state.project, t).name) + ' (' + g.types[t] + ')';
      }).join(', ');
      const direct = g.direct.map(function (d) {
        return '<li><button class="ref-link" data-action="link-open" data-target="' + esc(d.ref) + '">' + esc(d.ref) + '</button> ' +
          '<span class="muted small">' + esc(d.typeName) + '</span> ' + esc(RM.truncate(d.title, 80)) + '</li>';
      }).join('');
      const indirect = g.indirect.map(function (d) {
        return '<li><button class="ref-link" data-action="link-open" data-target="' + esc(d.ref) + '">' + esc(d.ref) + '</button> ' +
          '<span class="muted small">via ' + esc(d.via) + '</span> ' + esc(RM.truncate(d.title, 80)) + '</li>';
      }).join('');
      return '<div class="impact-group"><div class="impact-head"><div>' +
        '<button class="ref-link" data-action="link-open" data-target="' + esc(g.targetRef) + '">' + esc(g.targetRef) + '</button> ' +
        '<strong>' + esc(RM.truncate(g.targetTitle, 90)) + '</strong></div>' +
        '<span class="muted small">Changed ' + esc(g.lastChanged ? RM.formatDateTime(g.lastChanged) : 'unknown time') +
        (g.lastChangedBy ? ' by ' + esc(g.lastChangedBy) : '') + '</span></div>' +
        '<p class="muted small">Affected link types: ' + (types || '—') + '</p>' +
        '<h4>Directly affected by suspect links <span class="badge tone-amber">' + g.direct.length + '</span></h4>' +
        '<ul class="impact-list">' + direct + '</ul>' +
        (indirect ? '<h4>Downstream objects <span class="badge tone-blue">' + g.indirect.length + '</span></h4><ul class="impact-list">' + indirect + '</ul>' : '') +
        '</div>';
    }).join('') : '<p class="muted diff-empty">No suspect links. Every link points at an unchanged target.</p>';
    UI.openModal({
      title: 'Suspect link impact analysis',
      subtitle: groups.length + ' changed target' + (groups.length === 1 ? '' : 's') + ' · ' +
        groups.reduce(function (n, g) { return n + g.direct.length; }, 0) + ' directly affected link' +
        (groups.reduce(function (n, g) { return n + g.direct.length; }, 0) === 1 ? '' : 's'),
      wide: true,
      body: body,
      footer: '<button class="btn btn-ghost" data-action="modal-close">Close</button>'
    });
  };

  /* ===================================================================== */
  /* Help dialogs                                                          */
  /* ===================================================================== */

  D.shortcuts = function () {
    const rows = [
      ['Ctrl+S', 'Save project (file download or folder write)'],
      ['Ctrl+Shift+S', 'Save As File'],
      ['Ctrl+O', 'Open project file'],
      ['Ctrl+F', 'Search the current document'],
      ['Ctrl+Shift+F', 'Project-wide search and replace'],
      ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
      ['Ctrl+P', 'Print with scope, cover, contents and page-break options'],
      ['Alt+N', 'Add a requirement'],
      ['Alt+S', 'Add a section'],
      ['Alt+↑ / Alt+↓', 'Move the selected object up / down'],
      ['Alt+← / Alt+→', 'Outdent / indent the selected object'],
      ['Space', 'Toggle the selected row for bulk actions'],
      ['Delete', 'Delete the selected object (or purge a deleted one)'],
      ['↑ ↓ Home End', 'Move between rows in the table'],
      ['Enter', 'Show the inspector for the focused row'],
      ['← →', 'Switch inspector tabs when a tab is focused'],
      ['?', 'Open this shortcut list'],
      ['Esc', 'Close dialog, menu, drawer or clear search']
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
        '<pre>project.json\ndocuments/NEEDS.json\ndocuments/SRS.json\nattachments/…\n.gitattributes</pre>' +
        '<p>Each document is a separate file, so two engineers can edit different documents without merge conflicts. JSON keys are written in a stable order with LF line endings, and a <code>.gitattributes</code> file keeps diffs clean in Git.</p></div>' +
        '<div class="help-section"><h3>2. Commit and review</h3>' +
        '<pre>git init\ngit add .\ngit commit -m "Add requirements baseline v1.0"</pre>' +
        '<p>Because the format is plain JSON, diffs are readable and reviewable in GitHub, GitLab, Bitbucket or Azure DevOps.</p></div>' +
        '<div class="help-section"><h3>3. Baseline with tags</h3>' +
        '<pre>git tag -a v1.0 -m "Requirements baseline v1.0"\ngit push origin main --tags</pre>' +
        '<p>Tags are immutable references to the whole project at a commit. Check out a tag to inspect a historical baseline.</p></div>' +
        '<div class="help-section"><h3>4. Collaborate without conflicts</h3>' +
        '<ul><li>Pull before editing, and commit/push when done.</li><li>Use one document per owner where possible.</li>' +
        '<li>If files change on disk while the folder is open, WishList detects the drift on window focus or via <strong>File → Check Folder for Changes</strong> and offers to reload or keep your local copy.</li>' +
        '<li>Recent Chromium browsers remember the folder handle between sessions; reconnect from the banner to save directly again.</li>' +
        '<li>Treat <code>project.json</code> as shared configuration: coordinate changes to link types and hierarchy.</li></ul></div>' +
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
        '<tr><td>Views / filters</td><td>Per-document table search and filters with editable saved views. Imported ReqView view metadata is preserved on the document; WishList views store their filter settings in a <code>wishlist</code> property.</td></tr>' +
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
