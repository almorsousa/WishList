/* WishList — documents table and inspector (shell + details). */
(function () {
  'use strict';
  const RM = window.RM;
  const UI = RM.UI;
  const Store = RM.Store;
  const state = Store.state;
  const esc = RM.escapeHtml;
  const V = (UI.views = UI.views || {});

  let pendingText = null;

  /* ===================================================================== */
  /* Documents table                                                       */
  /* ===================================================================== */

  function filterState(doc) {
    const statusDef = RM.statusAttr(doc);
    const status = statusDef ? state.statusFilter : '';
    return {
      q: String(state.search || '').trim(),
      status: status,
      missing: !!state.missingOnly,
      active: !!(String(state.search || '').trim() || status || state.missingOnly)
    };
  }

  function matchesFilter(doc, obj, f) {
    if (f.q && !RM.objectMatches(doc, obj, f.q)) return false;
    if (obj.heading) {
      if (f.status || f.missing) return false;
      return true;
    }
    if (f.status) {
      const def = RM.statusAttr(doc);
      if (!def || String(obj[def.id] || '') !== f.status) return false;
    }
    if (f.missing && RM.hasOutgoing(obj)) return false;
    return true;
  }

  function computeVisible(doc, f) {
    const visible = new Set();
    function visit(list) {
      let any = false;
      (list || []).forEach(function (obj) {
        const key = doc.id + ':' + obj.id;
        const self = matchesFilter(doc, obj, f);
        let child = false;
        if (obj.children && obj.children.length) child = visit(obj.children);
        if (self || child) { visible.add(key); any = true; }
      });
      return any;
    }
    visit(doc.data);
    return visible;
  }

  V.documents = function () {
    const doc = UI.currentDoc();
    if (!doc) {
      UI.els.view.innerHTML = '<div class="empty-state"><div class="empty-icon">' + UI.icon('doc') + '</div>' +
        '<h2>No document selected</h2><p>Create a document to start capturing requirements.</p>' +
        '<button class="btn btn-primary" data-action="new-doc">New document</button></div>';
      return;
    }

    const f = filterState(doc);
    const collapsed = new Set(Object.keys(state.collapsed).filter(function (k) {
      return k.indexOf(doc.id + ':') === 0;
    }));
    const all = RM.flattenDocument(doc, f.active ? new Set() : collapsed);
    const visible = f.active ? computeVisible(doc, f) : null;
    const items = visible ? all.filter(function (item) { return visible.has(doc.id + ':' + item.obj.id); }) : all;
    const attrs = RM.docAttrDefs(doc);
    const total = RM.countObjects(doc);

    const head = '<thead><tr>' +
      '<th class="col-check"><input type="checkbox" id="row-check-all" aria-label="Select all live objects in this table" title="Select all visible objects"></th>' +
      '<th class="col-num">#</th>' +
      '<th class="col-id">ID</th>' +
      '<th class="col-desc">Description</th>' +
      attrs.map(function (a) {
        return '<th class="col-attr" title="' + esc(a.name || a.id) + '">' + esc(a.name || a.id) + '</th>';
      }).join('') +
      '<th class="col-links">Links</th>' +
      '</tr></thead>';

    const dead = RM.deletedKeys(doc);
    const rowRefs = items.map(function (item) { return doc.id + '-' + item.obj.id; });
    const focusRef = rowRefs.indexOf(state.selectedId) !== -1 ? state.selectedId : (rowRefs[0] || null);
    const body = items.map(function (item) {
      const ref = doc.id + '-' + item.obj.id;
      return rowHtml(doc, item, attrs, dead.has(doc.id + ':' + item.obj.id), ref === focusRef);
    }).join('');

    UI.els.view.innerHTML =
      '<div class="doc-view">' +
      (f.active ? '<div class="filter-summary">' + UI.icon('search') +
        '<span>Showing <strong>' + items.length + '</strong> of ' + total + ' objects</span>' +
        '<button class="mini-btn" data-action="clear-filters">Clear filters</button></div>' : '') +
      '<div class="table-wrap"><table class="req-table" role="grid" aria-label="' + esc(doc.name) + ' requirements"><colgroup>' +
      '<col style="width:38px"><col style="width:52px"><col style="width:96px"><col>' +
      attrs.map(function () { return '<col style="width:132px">'; }).join('') +
      '<col style="width:180px"></colgroup>' + head + '<tbody>' + body + '</tbody></table></div>' +
      (items.length ? '' : '<div class="table-empty">' + UI.icon('search') + '<p>No objects match the current filter.</p><button class="mini-btn" data-action="clear-filters">Clear filters</button></div>') +
      '</div>';

    UI.els.view.querySelectorAll('tr.is-deleted').forEach(function (tr) {
      tr.querySelectorAll('input, select').forEach(function (el) { el.disabled = true; });
    });
    if (V.refreshChecked) V.refreshChecked();
    ensureSelectedVisible();
  };

  function rowHtml(doc, item, attrs, dead, focusable) {
    const obj = item.obj;
    const ref = doc.id + '-' + obj.id;
    const selected = state.selectedId === ref;
    const checked = !dead && (state.checkedIds || []).indexOf(ref) !== -1;
    const isSection = !!obj.heading;
    const key = doc.id + ':' + obj.id;
    const hasChildren = !!(obj.children && obj.children.length);
    const collapsed = !!state.collapsed[key];
    const indent = 10 + item.depth * 18;
    const incoming = RM.incomingLinks(UI.project(), ref);
    const suspect = incoming.some(function (i) { return RM.isSuspect(i.link, obj); });
    const comments = (obj.discussion || []).filter(function (c) { return !c.resolved; }).length;
    const attachments = (obj.attachments || []).length;

    let badges = '';
    if (attachments) badges += '<span class="row-badge" title="' + attachments + ' attachment(s)">' + UI.icon('paperclip') + attachments + '</span>';
    if (comments) badges += '<span class="row-badge" title="' + comments + ' open comment(s)">' + UI.icon('comment') + comments + '</span>';
    if (suspect) badges += '<span class="row-badge suspect" title="Incoming link is suspect">' + UI.icon('alert') + '</span>';
    if (dead) badges += '<span class="row-badge deleted" title="Marked as deleted">Deleted</span>';

    return '<tr class="req-row' + (isSection ? ' section-row' : '') + (selected ? ' selected' : '') +
      (checked ? ' checked' : '') + (dead ? ' is-deleted' : '') +
      '" role="row" tabindex="' + (focusable ? '0' : '-1') + '" aria-selected="' + (selected ? 'true' : 'false') +
      '" data-action="select-object" data-id="' + ref + '">' +
      '<td class="col-check"><input type="checkbox" data-row-check value="' + ref + '" aria-label="Select ' + ref + '"' +
      (checked ? ' checked' : '') + (dead ? ' disabled' : '') + '></td>' +
      '<td class="col-num">' + item.number + '</td>' +
      '<td class="col-id">' + (isSection ? '' : '<span class="id-chip">' + ref + '</span>') + '</td>' +
      '<td class="col-desc"><div class="desc-inner" style="padding-left:' + indent + 'px">' +
      (dead ? '<span class="row-drag empty"></span>'
        : '<span class="row-drag" draggable="true" data-ref="' + ref + '" title="Drag to reorder" aria-label="Drag to reorder">' + UI.icon('more') + '</span>') +
      '<button class="caret' + (hasChildren ? '' : ' empty') + (collapsed ? ' collapsed' : '') + '" data-action="toggle-collapse" data-id="' + ref + '" tabindex="-1" aria-label="Toggle section">' +
      (hasChildren ? UI.icon('chevron') : '') + '</button>' +
      (isSection
        ? '<span class="section-title">' + esc(obj.heading) + '</span>'
        : '<span class="req-text' + (obj.text ? '' : ' empty') + '">' + (obj.text ? esc(RM.truncate(RM.stripHtml(obj.text), 240)) : '(empty description)') + '</span>') +
      badges + '</div></td>' +
      attrs.map(function (def) { return '<td class="col-attr">' + attrCell(doc, obj, def) + '</td>'; }).join('') +
      '<td class="col-links">' + linkSummary(doc, obj, ref, incoming, suspect) + '</td>' +
      '</tr>';
  }

  function attrCell(doc, obj, def) {
    const ref = doc.id + '-' + obj.id;
    const value = obj[def.id];
    if (def.type === 'enum' && !def.multiValued) {
      const options = ['<option value="">—</option>'].concat((def.values || []).map(function (v) {
        return '<option value="' + esc(v.key) + '"' + (value === v.key ? ' selected' : '') + '>' + esc(v.label || v.key) + '</option>';
      })).join('');
      const tone = def.id === 'status' && value ? RM.statusTone(value) : '';
      return '<select class="cell-select' + (tone ? ' tone-' + tone : '') + '" data-cell-attr="' + esc(def.id) + '" data-ref="' + ref + '" title="' + esc(def.name || def.id) + '">' + options + '</select>';
    }
    if (def.type === 'bool') {
      return '<input type="checkbox" class="cell-check" data-cell-attr="' + esc(def.id) + '" data-ref="' + ref + '"' + (value ? ' checked' : '') + '>';
    }
    const text = RM.attrLabel(def, value);
    return '<span class="cell-value" title="' + esc(text) + '">' + esc(RM.truncate(text, 70)) + '</span>';
  }

  function linkSummary(doc, obj, ref, incoming, suspect) {
    const chips = [];
    if (suspect) chips.push('<span class="link-chip suspect" title="A linked object changed">Suspect</span>');
    Object.keys(obj.links || {}).forEach(function (type) {
      const list = obj.links[type] || [];
      if (!list.length) return;
      const cfg = RM.linkTypeConfig(UI.project(), type);
      const targets = list.map(function (l) { return RM.linkTargetId(l); }).join(', ');
      chips.push('<button class="link-chip" data-action="show-links" data-id="' + ref + '" title="' + esc(cfg.name + ': ' + targets) + '">' +
        esc(cfg.name) + ' <b>' + list.length + '</b></button>');
    });
    if (incoming.length) {
      chips.push('<button class="link-chip in" data-action="show-links" data-id="' + ref + '" title="Incoming links">← ' + incoming.length + '</button>');
    }
    return chips.join('') || '<span class="cell-empty">—</span>';
  }

  function ensureSelectedVisible() {
    if (!state.selectedId) return;
    const row = UI.els.view.querySelector('tr[data-id="' + state.selectedId + '"]');
    if (row) row.scrollIntoView({ block: 'nearest' });
  }

  V.refreshSelection = function () {
    const rows = Array.from(UI.els.view.querySelectorAll('tr.req-row'));
    const hit = rows.find(function (tr) { return tr.dataset.id === state.selectedId; }) || null;
    rows.forEach(function (tr) {
      tr.classList.remove('selected');
      tr.setAttribute('aria-selected', 'false');
      tr.tabIndex = -1;
    });
    const stop = hit || rows[0];
    if (stop) stop.tabIndex = 0;
    if (!hit) return;
    hit.classList.add('selected');
    hit.setAttribute('aria-selected', 'true');
    hit.scrollIntoView({ block: 'nearest' });
  };

  V.refreshChecked = function () {
    const checked = new Set(state.checkedIds || []);
    const rows = Array.from(UI.els.view.querySelectorAll('tr.req-row'));
    rows.forEach(function (tr) {
      const ref = tr.dataset.id;
      const dead = tr.classList.contains('is-deleted');
      const isChecked = !dead && checked.has(ref);
      tr.classList.toggle('checked', isChecked);
      const box = tr.querySelector('input[data-row-check]');
      if (box) box.checked = isChecked;
    });
    const all = UI.els.view.querySelector('#row-check-all');
    if (all) {
      const boxes = Array.from(UI.els.view.querySelectorAll('tr.req-row:not(.is-deleted) input[data-row-check]'));
      const count = boxes.filter(function (box) { return box.checked; }).length;
      all.checked = boxes.length > 0 && count === boxes.length;
      all.indeterminate = count > 0 && count < boxes.length;
      all.disabled = boxes.length === 0;
    }
  };

  /* ===================================================================== */
  /* Inspector shell                                                       */
  /* ===================================================================== */

  V.inspector = function () {
    if (!state.showInspector) {
      UI.els.inspector.classList.add('hidden');
      UI.els.inspector.innerHTML = '';
      return;
    }
    UI.els.inspector.classList.remove('hidden');

    const sel = UI.selectedEntry();
    if (!sel) {
      UI.els.inspector.classList.add('is-empty');
      UI.els.inspector.innerHTML =
        '<div class="inspector-empty">' + UI.icon('doc') +
        '<h3>No object selected</h3><p>Select a requirement or section to edit its description, attributes, links, attachments and discussion.</p>' +
        '<button class="btn btn-primary" data-action="add-requirement">' + UI.icon('plus') + 'Add requirement</button></div>';
      return;
    }
    UI.els.inspector.classList.remove('is-empty');

    const ref = sel.doc.id + '-' + sel.obj.id;
    if (UI.lastSelectedRef !== ref) {
      UI.lastSelectedRef = ref;
      UI.inspectorTab = 'details';
    }

    const obj = sel.obj;
    const outCount = RM.outgoingCount(obj);
    const filesCount = (obj.attachments || []).length;
    const commentsCount = (obj.discussion || []).length;
    const historyCount = (obj.history || []).length;

    const dead = RM.deletedKeys(sel.doc).has(sel.doc.id + ':' + sel.obj.id);
    const tab = UI.inspectorTab;
    let body = '';
    if (tab === 'links') body = V.linksTab(sel, ref);
    else if (tab === 'files') body = V.filesTab(sel, ref);
    else if (tab === 'discussion') body = V.discussionTab(sel, ref);
    else if (tab === 'history') body = V.historyTab(sel, ref);
    else body = detailsTab(sel, ref);

    UI.els.inspector.innerHTML =
      '<div class="inspector-head">' +
      '<div class="inspector-head-main"><span class="id-chip">' + ref + '</span>' +
      '<span class="inspector-doc" title="' + esc(sel.doc.name) + '">' + esc(sel.doc.name) + '</span></div>' +
      '<div class="inspector-head-actions">' +
      '<button class="icon-btn" data-action="copy-id" title="Copy ID">' + UI.icon('copy') + '</button>' +
      '<button class="icon-btn" data-action="duplicate-object" title="Duplicate object">' + UI.icon('plus') + '</button>' +
      '<button class="icon-btn danger" data-action="delete-object" title="Delete object">' + UI.icon('trash') + '</button>' +
      '<button class="icon-btn" data-action="inspector-close" title="Close inspector">' + UI.icon('close') + '</button>' +
      '</div></div>' +
      '<div class="inspector-tabs" role="tablist" aria-label="Object details">' +
      tabBtn('details', 'Details', 0, tab) +
      tabBtn('links', 'Links', outCount, tab) +
      tabBtn('files', 'Files', filesCount, tab) +
      tabBtn('discussion', 'Discussion', commentsCount, tab) +
      tabBtn('history', 'History', historyCount, tab) +
      '</div>' +
      '<div class="inspector-scroll" role="tabpanel" aria-labelledby="inspector-tab-' + tab + '">' +
      (dead ? deletedBanner(ref) : '') + body + '</div>';
    if (dead) UI.lockForReadOnly(UI.els.inspector);
  };

  function tabBtn(id, label, count, active) {
    return '<button class="inspector-tab' + (active === id ? ' active' : '') + '" role="tab" id="inspector-tab-' + id +
      '" aria-selected="' + (active === id ? 'true' : 'false') + '" tabindex="' + (active === id ? '0' : '-1') +
      '" data-action="inspector-tab" data-tab="' + id + '">' +
      label + (count ? ' <span class="tab-count">' + count + '</span>' : '') + '</button>';
  }

  function deletedBanner(ref) {
    return '<div class="deleted-banner">' + UI.icon('trash') +
      '<span>' + esc(ref) + ' is marked as deleted. It is read-only until you restore it.</span>' +
      '<button class="mini-btn" data-action="undelete-object">Restore</button>' +
      '<button class="mini-btn danger" data-action="purge-object">Purge permanently</button></div>';
  }

  /* ===================================================================== */
  /* Details tab                                                           */
  /* ===================================================================== */

  function detailsTab(sel, ref) {
    const obj = sel.obj;
    const attrs = RM.docAttrDefs(sel.doc);
    const headingField = obj.heading !== undefined
      ? '<label class="field"><span class="field-label">Heading</span>' +
        '<input id="obj-heading" data-ref="' + ref + '" value="' + esc(obj.heading || '') + '" placeholder="Section heading"></label>'
      : '';

    return '<div class="inspector-body-inner">' +
      headingField +
      '<div class="field"><div class="field-label-row"><span class="field-label">Description</span><span class="field-hint">Rich text</span></div>' +
      '<div class="editor-shell"><div class="editor-toolbar">' +
      cmdBtn('bold', '<b>B</b>', 'Bold') +
      cmdBtn('italic', '<i>I</i>', 'Italic') +
      cmdBtn('underline', '<u>U</u>', 'Underline') +
      '<span class="editor-sep"></span>' +
      cmdBtn('insertUnorderedList', '•', 'Bulleted list') +
      cmdBtn('insertOrderedList', '1.', 'Numbered list') +
      cmdBtn('createLink', UI.icon('link'), 'Insert link') +
      '<span class="editor-sep"></span>' +
      cmdBtn('removeFormat', 'Tx', 'Clear formatting') +
      '</div>' +
      '<div id="rich-editor" class="rich-editor" contenteditable="true" data-ref="' + ref + '" data-placeholder="Describe the requirement…">' +
      RM.sanitizeHtml(obj.text || '') + '</div></div></div>' +
      '<div class="attrs-section"><div class="attrs-head"><h4>Attributes</h4><span class="muted small">' + attrs.length + ' defined</span></div>' +
      (attrs.length ? attrs.map(function (def) { return attrControl(def, obj, ref); }).join('') : '<p class="muted small">No custom attributes. Add them in Document Settings.</p>') +
      '</div>' +
      '<div class="structure-row">' +
      '<span class="structure-label">Structure</span>' +
      '<button class="mini-btn" data-action="move-up" title="Move up">' + UI.icon('arrow-up') + 'Up</button>' +
      '<button class="mini-btn" data-action="move-down" title="Move down">' + UI.icon('arrow-down') + 'Down</button>' +
      '<button class="mini-btn" data-action="indent-object" title="Indent">' + UI.icon('indent') + 'Indent</button>' +
      '<button class="mini-btn" data-action="outdent-object" title="Outdent">' + UI.icon('outdent') + 'Outdent</button>' +
      '</div>' +
      '<div class="object-meta">GUID <code>' + esc(obj.guid || '—') + '</code><br>' +
      'Created via ' + esc((obj.history && obj.history[0] && obj.history[0].structureAction) || 'import') + ' · ' + historyCount(obj) + ' history entries</div>' +
      '</div>';
  }

  function historyCount(obj) { return (obj.history || []).length; }

  function cmdBtn(cmd, label, title) {
    return '<button class="editor-btn" data-cmd="' + cmd + '" title="' + esc(title) + '">' + label + '</button>';
  }

  function attrControl(def, obj, ref) {
    const value = obj[def.id];
    const name = '<span class="attr-name">' + esc(def.name || def.id) +
      (def.hint ? '<span class="hint" title="' + esc(def.hint) + '">?</span>' : '') + '</span>';

    if (def.type === 'enum' && def.multiValued) {
      const boxes = (def.values || []).map(function (v) {
        const checked = Array.isArray(value) && value.indexOf(v.key) !== -1;
        return '<label class="chk"><input type="checkbox" data-attr="' + esc(def.id) + '" data-multi="1" data-ref="' + ref + '" value="' + esc(v.key) + '"' + (checked ? ' checked' : '') + '> ' + esc(v.label || v.key) + '</label>';
      }).join('');
      return '<div class="attr-field"><span class="attr-name">' + esc(def.name || def.id) + '</span><div class="attr-multi" data-attr-group="' + esc(def.id) + '">' + boxes + '</div></div>';
    }
    if (def.type === 'enum') {
      const options = ['<option value="">—</option>'].concat((def.values || []).map(function (v) {
        return '<option value="' + esc(v.key) + '"' + (value === v.key ? ' selected' : '') + '>' + esc(v.label || v.key) + '</option>';
      })).join('');
      return '<label class="attr-field">' + name + '<select data-attr="' + esc(def.id) + '" data-ref="' + ref + '">' + options + '</select></label>';
    }
    if (def.type === 'bool') {
      return '<label class="attr-field attr-check"><input type="checkbox" data-attr="' + esc(def.id) + '" data-ref="' + ref + '"' + (value ? ' checked' : '') + '><span class="attr-name">' + esc(def.name || def.id) + '</span></label>';
    }
    if (def.type === 'xhtml') {
      return '<label class="attr-field">' + name + '<textarea rows="3" data-attr="' + esc(def.id) + '" data-ref="' + ref + '" placeholder="' + esc(def.hint || '') + '">' + esc(value || '') + '</textarea></label>';
    }
    const type = def.type === 'int' || def.type === 'real' ? 'number' : def.type === 'date' ? 'date' : 'text';
    return '<label class="attr-field">' + name + '<input type="' + type + '" data-attr="' + esc(def.id) + '" data-ref="' + ref + '" value="' + esc(value == null ? '' : value) + '"' +
      (def.type === 'real' ? ' step="any"' : '') + ' placeholder="' + esc(def.hint || '') + '"></label>';
  }

  /* ===================================================================== */
  /* Rich text editing                                                     */
  /* ===================================================================== */

  V.execCommand = function (cmd) {
    const ed = document.getElementById('rich-editor');
    if (!ed) return;
    ed.focus();
    if (cmd === 'createLink') {
      const url = window.prompt('Link URL', 'https://');
      if (!url) return;
      document.execCommand('createLink', false, url);
    } else {
      document.execCommand(cmd, false, null);
    }
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  };

  V.editorFocus = function (e) {
    const ref = e.target.dataset.ref;
    const f = RM.findObject(UI.project(), ref);
    if (!f) return;
    pendingText = { ref: ref, old: f.obj.text || '' };
    Store.checkpoint('Edit description');
  };

  V.editorInput = function (e) {
    const ref = e.target.dataset.ref;
    const html = e.target.innerHTML;
    Store.mutate(function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      f.obj.text = html;
      RM.touchDoc(f.doc, state.user);
    });
    updateRowPreview(ref, RM.stripHtml(html));
  };

  V.editorBlur = function (e) {
    if (!pendingText) return;
    const ref = pendingText.ref;
    const old = pendingText.old;
    pendingText = null;
    const ed = document.getElementById('rich-editor');
    if (!ed || ed.dataset.ref !== ref) return;
    const clean = RM.sanitizeHtml(ed.innerHTML);
    if (clean !== ed.innerHTML) ed.innerHTML = clean;
    if (clean === old) return;
    Store.mutate(function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      RM.flagIncomingSuspect(p, ref);
      f.obj.text = clean;
      RM.pushHistory(p, f.obj, state.user, {
        attributesChanged: {
          text: { old: RM.truncate(old, 80), new: RM.truncate(clean, 80) }
        }
      });
      RM.touchDoc(f.doc, state.user);
    });
    Store.commitCheckpoint({ silent: true });
    updateRowPreview(ref, RM.stripHtml(clean));
  };

  function updateRowPreview(ref, text) {
    const row = UI.els.view.querySelector('tr[data-id="' + ref + '"]');
    if (!row) return;
    const span = row.querySelector('.req-text');
    if (!span) return;
    span.textContent = RM.truncate(text || '', 240) || '(empty description)';
    span.classList.toggle('empty', !text);
  }

  V.addAttachments = function () { UI.addAttachments(); };
})();
