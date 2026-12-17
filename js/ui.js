/* WishList — UI core: chrome, event wiring, actions, file operations. */
(function () {
  'use strict';
  const RM = window.RM;
  const Store = RM.Store;
  const state = Store.state;
  const esc = RM.escapeHtml;

  const UI = (RM.UI = RM.UI || {});
  UI.els = {};
  UI.modalContext = {};
  UI.inspectorTab = 'details';
  UI.lastSelectedRef = null;
  UI.modalReturnFocus = null;

  let folderHandle = null;
  let rememberedFolder = null;
  let folderSyncSignature = null;
  let folderDriftNotified = null;
  let folderDrift = null;
  let folderCheckBusy = false;
  let attachmentTargetRef = null;
  let storageWarned = false;
  let dragRef = null;
  let dragTarget = null;
  UI.discussionShowResolved = true;

  const persistMatrixSoon = RM.debounce(function () { Store.persistNow(); }, 400);

  UI.project = function () { return state.project; };
  UI.currentDoc = function () { return RM.getDoc(state.project, state.currentDocId); };
  UI.selectedEntry = function () { return state.selectedId ? RM.findObject(state.project, state.selectedId) : null; };
  UI.docById = function (id) { return RM.getDoc(state.project, id); };
  UI.icon = function (name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '"><use href="#i-' + name + '"></use></svg>';
  };
  UI.esc = esc;

  /* ===================================================================== */
  /* Initialization                                                        */
  /* ===================================================================== */

  UI.init = function () {
    UI.els.header = document.getElementById('app-header');
    UI.els.projectName = document.getElementById('header-project-name');
    UI.els.saveState = document.getElementById('header-save-state');
    UI.els.undo = document.getElementById('btn-undo');
    UI.els.redo = document.getElementById('btn-redo');
    UI.els.avatar = document.getElementById('user-avatar');
    UI.els.sidebar = document.getElementById('sidebar');
    UI.els.sideNav = document.getElementById('side-nav');
    UI.els.docList = document.getElementById('doc-list');
    UI.els.sidebarFoot = document.getElementById('sidebar-foot');
    UI.els.toolbar = document.getElementById('toolbar');
    UI.els.view = document.getElementById('view');
    UI.els.inspector = document.getElementById('inspector');
    UI.els.modalRoot = document.getElementById('modal-root');
    UI.els.toastRoot = document.getElementById('toast-root');
    UI.els.fileInput = document.getElementById('file-input');
    UI.els.folderInput = document.getElementById('folder-input');
    UI.els.attachmentInput = document.getElementById('attachment-input');
    UI.els.folderBanner = document.getElementById('folder-banner');

    applyTheme();
    wireEvents();
    Store.subscribe(onStoreEvent);
    UI.renderAll();
    UI.renderFolderBanner();
    UI.restoreRememberedFolder();
  };

  function applyTheme() {
    document.body.classList.toggle('theme-dark', state.theme === 'dark');
  }

  function onStoreEvent(type, payload) {
    switch (type) {
      case 'commit':
        UI.renderHeader();
        UI.renderSidebar();
        UI.renderToolbar();
        UI.renderView();
        UI.renderFolderBanner();
        if (!payload.silent) UI.views.inspector();
        break;
      case 'select':
        if (!state.showInspector && state.selectedId && window.matchMedia && window.matchMedia('(max-width: 760px)').matches) {
          Store.setInspector(true);
        }
        UI.renderSidebar();
        UI.renderToolbar();
        if (UI.views.refreshSelection) UI.views.refreshSelection();
        UI.views.inspector();
        break;
      case 'checked':
        UI.renderToolbar();
        if (UI.views.refreshChecked) UI.views.refreshChecked();
        break;
      case 'filter':
        UI.renderView();
        UI.syncFilterControls();
        break;
      case 'collapse':
        UI.renderView();
        break;
      case 'doc':
      case 'view':
      case 'restore':
        UI.renderAll();
        UI.renderFolderBanner();
        break;
      case 'project':
        if (payload.source !== 'folder-reload') {
          folderHandle = null;
          folderSyncSignature = null;
          folderDrift = null;
          folderDriftNotified = null;
          rememberedFolder = null;
          RM.IO.forgetFolderHandle();
        }
        UI.renderAll();
        UI.renderFolderBanner();
        break;
      case 'matrix':
        UI.renderToolbar();
        UI.renderView();
        break;
      case 'inspector':
        UI.views.inspector();
        break;
      case 'saved':
        UI.renderHeader();
        UI.renderSidebar();
        UI.renderFolderBanner();
        break;
      case 'user':
        UI.renderHeader();
        break;
      case 'theme':
        applyTheme();
        break;
      case 'baselines':
        if (state.view === 'baselines') UI.renderView();
        break;
      case 'baseline-error':
        UI.toast(payload.loadFailed
          ? 'Saved baselines cannot be read in this browser. They are unavailable for now.'
          : 'Baselines could not be saved in this browser. Export one as .reqw to keep a copy.', 'error');
        break;
      case 'storage-error':
        if (!storageWarned) {
          storageWarned = true;
          UI.toast('Local storage is full. Save the project to a folder or file to keep your changes.', 'error');
        }
        break;
      default:
        break;
    }
  }

  /* ===================================================================== */
  /* Chrome rendering                                                      */
  /* ===================================================================== */

  UI.renderAll = function () {
    UI.renderHeader();
    UI.renderSidebar();
    UI.renderToolbar();
    UI.renderView();
    UI.views.inspector();
  };

  UI.renderHeader = function () {
    const p = state.project;
    UI.els.projectName.textContent = p.id;
    let text = '';
    let tone = '';
    if (state.persistError) {
      text = 'Local storage full';
      tone = 'warn';
    } else if (state.dirty) {
      text = 'Unsaved changes';
      tone = 'warn';
    } else if (state.mode === 'folder') {
      text = 'Saved to folder' + (state.folderName ? ' · ' + state.folderName : '');
      tone = 'ok';
    } else {
      text = 'Saved locally · ' + RM.relativeTime(state.lastSavedAt);
      tone = 'ok';
    }
    UI.els.saveState.textContent = text;
    UI.els.saveState.className = 'save-state ' + tone;
    UI.els.undo.disabled = !Store.canUndo();
    UI.els.redo.disabled = !Store.canRedo();
    UI.els.undo.title = Store.canUndo() ? 'Undo ' + Store.undoLabel() + ' (Ctrl+Z)' : 'Nothing to undo';
    UI.els.redo.title = Store.canRedo() ? 'Redo ' + Store.redoLabel() + ' (Ctrl+Y)' : 'Nothing to redo';
    UI.els.avatar.textContent = RM.initials(state.user.name);
    UI.els.avatar.title = state.user.name + ' <' + state.user.email + '>';
  };

  UI.renderSidebar = function () {
    const items = [
      ['documents', 'Documents', 'doc'],
      ['matrix', 'Traceability', 'matrix'],
      ['dashboard', 'Dashboard', 'chart'],
      ['activity', 'Activity', 'clock'],
      ['baselines', 'Baselines', 'baseline']
    ];
    UI.els.sideNav.innerHTML = items.map(function (item) {
      const active = state.view === item[0];
      return '<button class="side-item' + (active ? ' active' : '') + '" data-action="view-' + item[0] + '">' +
        UI.icon(item[2]) + '<span>' + item[1] + '</span></button>';
    }).join('');

    const entries = docListEntries();
    UI.els.docList.innerHTML = entries.map(function (entry) {
      if (entry.type === 'group') {
        return '<div class="doc-group"><div class="doc-group-label">' + esc(entry.id) + '</div>' +
          entry.children.map(docItem).join('') + '</div>';
      }
      return docItem(entry.doc);
    }).join('') || '<p class="sidebar-empty">No documents yet.</p>';

    const p = state.project;
    const modeText = state.mode === 'folder'
      ? 'Project folder' + (state.folderName ? ': ' + state.folderName : '')
      : 'Local draft · autosaved';
    UI.els.sidebarFoot.innerHTML =
      '<div class="project-card">' +
      '<div class="project-card-top">' + UI.icon('git') + '<span>Git-native JSON</span></div>' +
      '<div class="project-card-id">' + esc(p.id) + '</div>' +
      '<div class="project-card-path" title="' + esc(modeText) + '">' + esc(modeText) + '</div>' +
      '<button class="link-btn" data-action="git-guide">Git workflow →</button>' +
      '</div>';
  };

  function docListEntries() {
    const p = state.project;
    const used = new Set();
    const entries = [];
    (p.hierarchy || []).forEach(function (item) {
      if (typeof item === 'string') {
        const doc = RM.getDoc(p, item);
        if (doc) { entries.push({ type: 'doc', doc: doc }); used.add(doc.id); }
      } else if (item && item.id) {
        const children = (item.children || []).map(function (id) {
          const doc = RM.getDoc(p, id);
          if (doc) used.add(doc.id);
          return doc;
        }).filter(Boolean);
        if (children.length) entries.push({ type: 'group', id: item.id, children: children });
      }
    });
    p.documents.forEach(function (doc) {
      if (!used.has(doc.id)) entries.push({ type: 'doc', doc: doc });
    });
    return entries;
  }

  function docItem(doc) {
    const active = state.view === 'documents' && state.currentDocId === doc.id;
    const count = RM.docStats(doc).requirements;
    return '<button class="doc-item' + (active ? ' active' : '') + '" data-action="select-doc" data-doc="' + esc(doc.id) + '" title="' + esc(doc.name) + '">' +
      UI.icon('doc') +
      '<span class="doc-item-main"><span class="doc-item-name">' + esc(doc.name) + '</span>' +
      '<span class="doc-item-meta">' + esc(doc.id) + ' · ' + count + ' req</span></span>' +
      '</button>';
  }

  UI.renderToolbar = function () {
    const doc = UI.currentDoc();
    let html = '';
    if (state.view === 'documents') {
      const statusDef = doc ? RM.statusAttr(doc) : null;
      const statusOptions = statusDef ? ['<option value="">All statuses</option>'].concat((statusDef.values || []).map(function (v) {
        return '<option value="' + esc(v.key) + '"' + (state.statusFilter === v.key ? ' selected' : '') + '>' + esc(v.label || v.key) + '</option>';
      })).join('') : '';
      const docViews = doc ? RM.docViews(doc) : {};
      const viewNames = Object.keys(docViews);
      const activeView = doc ? RM.matchSavedView(doc, {
        search: state.search, status: state.statusFilter, missingOnly: state.missingOnly
      }) : '';
      const viewOptions = '<option value="">All objects</option>' + viewNames.map(function (name) {
        const view = docViews[name];
        return '<option value="' + esc(name) + '"' + (name === activeView ? ' selected' : '') + '>' +
          esc(name) + (view && view.default ? ' ★' : '') + '</option>';
      }).join('');
      const bulk = state.checkedIds.length
        ? '<div class="toolbar-bulk" role="group" aria-label="Bulk actions"><span class="bulk-count">' + state.checkedIds.length + ' selected</span>' +
          '<button class="mini-btn" data-action="bulk-edit-attrs">Edit attributes…</button>' +
          '<button class="mini-btn" data-action="bulk-edit-links">Edit links…</button>' +
          '<button class="mini-btn" data-action="clear-checked">Clear</button></div>'
        : '';
      html =
        '<div class="toolbar-left">' +
        '<div class="crumb">' + UI.icon('doc') + '<span class="crumb-doc">' + (doc ? esc(doc.name) : 'No document') + '</span>' +
        (doc ? '<span class="crumb-meta">' + esc(doc.id) + ' · ' + RM.countObjects(doc) + ' objects</span>' : '') + '</div>' +
        '</div>' +
        '<div class="toolbar-right">' +
        (doc ? '<label class="toolbar-field saved-view-field"><span>View</span><select id="saved-view-select" class="toolbar-select" title="Saved views for this document">' + viewOptions + '</select></label>' +
          '<button class="icon-btn toolbar-icon" data-action="save-view" title="Save current filters as a view" aria-label="Save current filters as a view">' + UI.icon('save') + '</button>' +
          '<button id="delete-view-btn" class="icon-btn toolbar-icon danger' + (activeView ? '' : ' hidden') + '" data-action="delete-view" title="Delete saved view" aria-label="Delete saved view">' + UI.icon('trash') + '</button>' +
          '<span class="toolbar-sep"></span>' : '') +
        bulk +
        '<div class="search-box">' + UI.icon('search') +
        '<input id="search-input" type="search" placeholder="Search this document…" value="' + esc(state.search) + '" autocomplete="off">' +
        '<button id="search-clear-btn" class="search-clear' + (state.search ? '' : ' hidden') + '" data-action="clear-search" title="Clear search" aria-label="Clear search">×</button>' +
        '</div>' +
        (statusDef ? '<select id="status-filter" class="toolbar-select" title="Filter by status" aria-label="Filter by status">' + statusOptions + '</select>' : '') +
        '<button class="btn btn-ghost' + (state.missingOnly ? ' active' : '') + '" data-action="toggle-missing" title="Show requirements without outgoing links">' +
        UI.icon('alert') + '<span>Missing links</span></button>' +
        '<span class="toolbar-sep"></span>' +
        '<button class="btn btn-secondary" data-action="add-section">' + UI.icon('plus') + '<span>Section</span></button>' +
        '<button class="btn btn-primary" data-action="add-requirement">' + UI.icon('plus') + '<span>Requirement</span></button>' +
        '<button class="icon-btn toolbar-icon' + (state.showInspector ? ' active' : '') + '" data-action="toggle-inspector" title="Toggle inspector">' + UI.icon('eye') + '</button>' +
        '</div>';
    } else if (state.view === 'matrix') {
      const types = Object.keys(state.project.traceability || {});
      const docs = state.project.documents;
      const typeOpts = types.map(function (t) {
        return '<option value="' + esc(t) + '"' + (state.matrix.type === t ? ' selected' : '') + '>' + esc(RM.linkTypeConfig(state.project, t).name) + '</option>';
      }).join('');
      const docOpts = function (selected) {
        return docs.map(function (d) {
          return '<option value="' + esc(d.id) + '"' + (selected === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>';
        }).join('');
      };
      const unlinked = !!state.matrix.unlinkedOnly;
      html =
        '<div class="toolbar-left"><div class="crumb">' + UI.icon('matrix') + '<span class="crumb-doc">Traceability Matrix</span></div></div>' +
        '<div class="toolbar-right">' +
        '<div class="search-box matrix-search-box">' + UI.icon('search') +
        '<input id="matrix-filter" type="search" placeholder="Filter rows and columns…" value="' + esc(state.matrix.query || '') + '" autocomplete="off" aria-label="Filter matrix rows and columns"></div>' +
        '<button class="btn btn-ghost' + (unlinked ? ' active' : '') + '" data-action="matrix-unlinked" aria-pressed="' + (unlinked ? 'true' : 'false') + '" title="Show only source requirements without links to the target document">' +
        UI.icon('alert') + '<span>Unlinked only</span></button>' +
        '<button class="btn btn-secondary" data-action="matrix-export" title="Export the visible matrix as CSV">' + UI.icon('download') + '<span>Export CSV</span></button>' +
        '<span class="toolbar-sep"></span>' +
        '<label class="toolbar-field">Link type<select id="matrix-type" class="toolbar-select">' + typeOpts + '</select></label>' +
        '<label class="toolbar-field">From<select id="matrix-source" class="toolbar-select">' + docOpts(state.matrix.sourceDoc) + '</select></label>' +
        '<span class="matrix-arrow">→</span>' +
        '<label class="toolbar-field">To<select id="matrix-target" class="toolbar-select">' + docOpts(state.matrix.targetDoc) + '</select></label>' +
        '</div>';
    } else if (state.view === 'dashboard') {
      html = '<div class="toolbar-left"><div class="crumb">' + UI.icon('chart') + '<span class="crumb-doc">Project Dashboard</span></div></div>' +
        '<div class="toolbar-right"><button class="btn btn-secondary" data-action="dashboard-export">' + UI.icon('download') + '<span>Export HTML</span></button></div>';
    } else if (state.view === 'baselines') {
      html = '<div class="toolbar-left"><div class="crumb">' + UI.icon('baseline') + '<span class="crumb-doc">Baselines</span></div></div>' +
        '<div class="toolbar-right"><button class="btn btn-primary" data-action="baseline-create">' + UI.icon('plus') + '<span>New baseline</span></button></div>';
    } else if (state.view === 'activity') {
      html = '<div class="toolbar-left"><div class="crumb">' + UI.icon('clock') + '<span class="crumb-doc">Project Activity</span></div></div>' +
        '<div class="toolbar-right"><span class="toolbar-note">Audit trail from object history and discussions</span></div>';
    }
    UI.els.toolbar.innerHTML = html;
    const left = UI.els.toolbar.querySelector('.toolbar-left');
    if (left) {
      left.insertAdjacentHTML('afterbegin',
        '<button class="icon-btn drawer-toggle" data-action="toggle-sidebar" aria-controls="sidebar" aria-expanded="' +
        (document.body.classList.contains('sidebar-open') ? 'true' : 'false') + '" title="Documents and views" aria-label="Documents and views">' +
        UI.icon('doc') + '</button><h1 class="sr-only">' + esc(viewTitle(doc)) + '</h1>');
    }
  };

  function viewTitle(doc) {
    if (state.view === 'matrix') return 'Traceability matrix';
    if (state.view === 'dashboard') return 'Project dashboard';
    if (state.view === 'baselines') return 'Baselines';
    if (state.view === 'activity') return 'Project activity';
    return doc ? doc.name : 'Documents';
  }

  UI.renderView = function () {
    const view = state.view;
    if (view === 'matrix') UI.views.matrix();
    else if (view === 'dashboard') UI.views.dashboard();
    else if (view === 'baselines') UI.views.baselines();
    else if (view === 'activity') UI.views.activity();
    else UI.views.documents();
  };

  /* ===================================================================== */
  /* Events                                                                */
  /* ===================================================================== */

  function wireEvents() {
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', function (e) {
      if (e.target.closest('[data-cmd]')) e.preventDefault();
    });
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('dragend', onDragEnd);
    window.addEventListener('focus', function () { UI.checkFolderDrift(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) UI.checkFolderDrift(); });

    UI.els.fileInput.addEventListener('change', async function () {
      const file = UI.els.fileInput.files && UI.els.fileInput.files[0];
      UI.els.fileInput.value = '';
      if (!file) return;
      try {
        const text = await RM.readFileAsText(file);
        const result = RM.IO.loadProjectText(text);
        Store.setProject(result.project, { mode: 'local', source: 'file' });
        UI.toast('Opened ' + file.name, 'success');
        UI.showImportReport(result.report, file.name);
      } catch (err) {
        UI.toast(err.message || String(err), 'error');
      }
    });

    UI.els.folderInput.addEventListener('change', async function () {
      const files = UI.els.folderInput.files;
      if (!files || !files.length) return;
      try {
        const result = await RM.IO.loadFolderFromFileList(files);
        folderHandle = null;
        Store.setProject(result.project, { mode: 'folder', folderName: result.folderName });
        UI.toast('Opened folder ' + result.folderName, 'success');
        UI.showImportReport(result.report, result.folderName);
      } catch (err) {
        UI.toast(err.message || String(err), 'error');
      }
      UI.els.folderInput.value = '';
    });

    UI.els.attachmentInput.addEventListener('change', UI.views.addAttachments);
  }

  function clearDropClasses() {
    document.querySelectorAll('.drop-before, .drop-after, .drop-inside').forEach(function (row) {
      row.classList.remove('drop-before', 'drop-after', 'drop-inside');
    });
    dragTarget = null;
  }

  function endRowDrag() {
    document.querySelectorAll('tr.req-row.dragging').forEach(function (row) { row.classList.remove('dragging'); });
    clearDropClasses();
    dragRef = null;
  }

  function onDragStart(e) {
    const handle = e.target.closest && e.target.closest('.row-drag');
    if (!handle) return;
    const row = handle.closest('tr.req-row');
    if (!row || row.classList.contains('is-deleted')) { e.preventDefault(); return; }
    dragRef = row.dataset.id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragRef); } catch (err) { /* ignore */ }
    }
    row.classList.add('dragging');
  }

  function onDragOver(e) {
    if (dragRef) {
      const row = e.target.closest && e.target.closest('tr.req-row');
      if (!row) return;
      e.preventDefault();
      if (row.classList.contains('is-deleted') || row.dataset.id === dragRef) { clearDropClasses(); return; }
      const rect = row.getBoundingClientRect();
      const ratio = rect.height ? (e.clientY - rect.top) / rect.height : 0.5;
      const isSection = row.classList.contains('section-row');
      let pos;
      if (ratio < 0.33) pos = 'before';
      else if (ratio > 0.67) pos = 'after';
      else pos = isSection ? 'inside' : (ratio < 0.5 ? 'before' : 'after');
      if (dragTarget && dragTarget.row === row && dragTarget.pos === pos) return;
      clearDropClasses();
      dragTarget = { row: row, pos: pos };
      row.classList.add('drop-' + pos);
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      return;
    }
    const zone = e.target.closest && e.target.closest('.files-dropzone');
    if (zone && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') !== -1) {
      e.preventDefault();
      zone.classList.add('dragover');
      e.dataTransfer.dropEffect = 'copy';
    }
  }

  function onDragLeave(e) {
    const zone = e.target.closest && e.target.closest('.files-dropzone');
    if (zone && !(e.relatedTarget && zone.contains(e.relatedTarget))) zone.classList.remove('dragover');
  }

  function onDrop(e) {
    if (dragRef) {
      const row = e.target.closest && e.target.closest('tr.req-row');
      if (!row || !dragTarget || dragTarget.row !== row) { endRowDrag(); return; }
      e.preventDefault();
      const source = dragRef;
      const target = row.dataset.id;
      const pos = dragTarget.pos;
      endRowDrag();
      UI.moveObjectByDrag(source, target, pos);
      return;
    }
    const zone = e.target.closest && e.target.closest('.files-dropzone');
    if (zone && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      e.preventDefault();
      zone.classList.remove('dragover');
      const files = Array.from(e.dataTransfer.files);
      UI.addFilesToObject(zone.dataset.ref, files);
    }
  }

  function onDragEnd() {
    endRowDrag();
  }

  function onClick(e) {
    if (e.target.matches && e.target.matches('input[data-row-check]')) return;
    if (e.target.classList && e.target.classList.contains('modal-backdrop')) {
      closeModal();
      return;
    }
    if (document.body.classList.contains('sidebar-open') && !e.target.closest('#sidebar') && !e.target.closest('[data-action="toggle-sidebar"]')) {
      toggleSidebar(false);
    }
    const toggle = e.target.closest('[data-menu-toggle]');
    if (toggle) {
      e.stopPropagation();
      toggleMenu(toggle.dataset.menuToggle);
      return;
    }
    const cmdEl = e.target.closest('[data-cmd]');
    if (cmdEl) {
      e.preventDefault();
      UI.views.execCommand(cmdEl.dataset.cmd);
      return;
    }
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      e.preventDefault();
      closeMenus();
      UI.handleAction(actionEl.dataset.action, actionEl, e);
      return;
    }
    if (!e.target.closest('.menu')) closeMenus();
  }

  function onChange(e) {
    const t = e.target;
    if (t.id === 'status-filter') {
      Store.setStatusFilter(t.value);
      UI.renderToolbar();
      return;
    }
    if (t.id === 'matrix-type') { Store.setMatrix({ type: t.value }); return; }
    if (t.id === 'matrix-source') { Store.setMatrix({ sourceDoc: t.value }); return; }
    if (t.id === 'matrix-target') { Store.setMatrix({ targetDoc: t.value }); return; }
    if (t.id === 'saved-view-select') { UI.applySavedView(t.value); return; }
    if (t.id === 'row-check-all') { UI.toggleAllChecked(t.checked); return; }
    if (t.matches('[data-row-check]')) { Store.toggleChecked(t.value); return; }
    if (t.id === 'export-preset') { UI.dialogs.applyExportPreset(); return; }
    if (t.id === 'obj-compare-baseline' || t.id === 'obj-compare-baseline-select') { UI.dialogs.refreshObjectCompare(); return; }
    if (t.id === 'discussion-show-resolved') {
      UI.discussionShowResolved = t.checked;
      UI.inspectorTab = 'discussion';
      UI.views.inspector();
      return;
    }
    if (t.id && String(t.id).indexOf('sr-') === 0) { UI.dialogs.refreshSearchReplace(); return; }
    if (t.id === 'obj-heading') { UI.commitHeading(t.dataset.ref, t.value); return; }
    if (t.id === 'link-doc-filter') { UI.dialogs.filterLinkPicker(); return; }
    if (t.matches('[data-link-pick]')) { UI.dialogs.updatePickerCount(); return; }
    if (t.matches('[data-cell-attr]')) {
      const ref = t.dataset.ref;
      const attr = t.dataset.cellAttr;
      const value = t.type === 'checkbox' ? t.checked : t.value;
      UI.commitAttr(ref, attr, value);
      return;
    }
    if (t.matches('[data-attr]')) {
      const ref = t.dataset.ref;
      const attr = t.dataset.attr;
      if (t.dataset.multi === '1') {
        const group = t.closest('[data-attr-group]');
        const values = group ? Array.from(group.querySelectorAll('input[type=checkbox]:checked')).map(function (x) { return x.value; }) : [];
        UI.commitAttr(ref, attr, values);
      } else {
        const def = (UI.selectedEntry() && UI.selectedEntry().doc.attributes || {})[attr];
        let value = t.type === 'checkbox' ? t.checked : t.value;
        if (def && def.type === 'int') value = value === '' ? '' : parseInt(value, 10);
        if (def && def.type === 'real') value = value === '' ? '' : parseFloat(value);
        if (def && def.type === 'xhtml') value = RM.sanitizeHtml(value);
        UI.commitAttr(ref, attr, value);
      }
    }
  }

  function onInput(e) {
    const t = e.target;
    if (t.id === 'search-input') {
      Store.setSearch(t.value);
      return;
    }
    if (t.id === 'matrix-filter') {
      state.matrix.query = t.value;
      persistMatrixSoon();
      if (UI.views.matrix) UI.views.matrix();
      return;
    }
    if (t.id === 'bulk-link-search') {
      UI.dialogs.filterBulkLinkTargets();
      return;
    }
    if (t.id && String(t.id).indexOf('sr-') === 0) {
      UI.dialogs.refreshSearchReplace();
      return;
    }
    if (t.id === 'rich-editor') {
      UI.views.editorInput(e);
      return;
    }
    if (t.id === 'link-search') {
      UI.dialogs.filterLinkPicker();
      return;
    }
  }

  function onFocusIn(e) {
    if (e.target.id === 'rich-editor') UI.views.editorFocus(e);
  }

  function onFocusOut(e) {
    if (e.target.id === 'rich-editor') UI.views.editorBlur(e);
  }

  const INSPECTOR_TABS = ['details', 'links', 'files', 'discussion', 'history'];

  function onKeyDown(e) {
    const t = e.target;
    const tag = (t.tagName || '').toLowerCase();
    const editing = tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    const key = String(e.key || '').toLowerCase();

    if (UI.els.modalRoot.firstElementChild && key === 'tab') { trapFocus(e); return; }
    if (mod && e.shiftKey && key === 's') { e.preventDefault(); UI.doSaveAsFile(); return; }
    if (mod && e.shiftKey && key === 'f') { e.preventDefault(); UI.dialogs.searchReplace(); return; }
    if (mod && key === 's') { e.preventDefault(); UI.doSave(); return; }
    if (mod && key === 'o') { e.preventDefault(); UI.els.fileInput.click(); return; }
    if (mod && key === 'p') { e.preventDefault(); UI.dialogs.printDialog(); return; }
    if (mod && key === 'f') { e.preventDefault(); focusSearch(); return; }
    if (mod && key === 'z' && !editing) { e.preventDefault(); if (e.shiftKey) Store.redo(); else Store.undo(); return; }
    if (mod && key === 'y' && !editing) { e.preventDefault(); Store.redo(); return; }
    if (e.altKey && !mod && !editing && state.selectedId) {
      if (e.key === 'ArrowUp') { e.preventDefault(); UI.moveSelected(-1); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); UI.moveSelected(1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); UI.outdentSelected(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); UI.indentSelected(); return; }
    }
    if (!mod && !e.altKey && !editing && e.key === '?') { e.preventDefault(); UI.dialogs.shortcuts(); return; }
    if (e.altKey && key === 'n') { e.preventDefault(); UI.addObject(false); return; }
    if (e.altKey && key === 's' && !mod) { e.preventDefault(); UI.addObject(true); return; }
    if (e.key === 'Escape') {
      if (UI.els.modalRoot.firstElementChild) { closeModal(); return; }
      if (document.body.classList.contains('sidebar-open')) { toggleSidebar(false); return; }
      if (t.id === 'search-input') { Store.setSearch(''); UI.renderToolbar(); focusSearch(); return; }
      closeMenus();
      return;
    }
    if (t.classList && t.classList.contains('req-row')) {
      if (['arrowdown', 'arrowup', 'home', 'end'].indexOf(key) !== -1) {
        e.preventDefault();
        moveRowFocus(t, key);
        return;
      }
      if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        if (!t.classList.contains('is-deleted')) {
          Store.toggleChecked(t.dataset.id);
          t.focus();
        }
        return;
      }
      if (e.key === 'Enter' && !state.showInspector) { Store.setInspector(true); return; }
    }
    if (t.getAttribute && t.getAttribute('role') === 'tab' && (key === 'arrowleft' || key === 'arrowright')) {
      e.preventDefault();
      moveTabFocus(t, key === 'arrowright' ? 1 : -1);
      return;
    }
    if (e.key === 'Delete' && !editing && state.selectedId) {
      e.preventDefault();
      UI.deleteSelected();
    }
  }

  /* Keeps Tab focus inside an open dialog. */
  function trapFocus(e) {
    const root = UI.els.modalRoot;
    const items = Array.from(root.querySelectorAll('button, [href], input, select, textarea, [tabindex]')).filter(function (el) {
      return !el.disabled && el.tabIndex !== -1 && el.offsetParent !== null;
    });
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !root.contains(active))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (active === last || !root.contains(active))) { e.preventDefault(); first.focus(); }
  }

  function moveRowFocus(row, key) {
    const rows = Array.from(UI.els.view.querySelectorAll('tr.req-row'));
    const index = rows.indexOf(row);
    const target = key === 'arrowdown' ? rows[index + 1]
      : key === 'arrowup' ? rows[index - 1]
      : key === 'home' ? rows[0] : rows[rows.length - 1];
    if (!target) return;
    Store.select(target.dataset.id);
    target.focus();
    target.scrollIntoView({ block: 'nearest' });
  }

  function moveTabFocus(el, step) {
    const index = INSPECTOR_TABS.indexOf(el.dataset.tab);
    const next = INSPECTOR_TABS[(index + step + INSPECTOR_TABS.length) % INSPECTOR_TABS.length];
    UI.inspectorTab = next;
    UI.views.inspector();
    const button = UI.els.inspector.querySelector('[role="tab"][data-tab="' + next + '"]');
    if (button) button.focus();
  }

  function toggleSidebar(force) {
    const open = typeof force === 'boolean' ? force : !document.body.classList.contains('sidebar-open');
    document.body.classList.toggle('sidebar-open', open);
    document.querySelectorAll('[data-action="toggle-sidebar"]').forEach(function (btn) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  function focusSearch() {
    if (state.view !== 'documents') Store.setView('documents');
    setTimeout(function () {
      const input = document.getElementById('search-input');
      if (input) { input.focus(); input.select(); }
    }, 30);
  }

  function toggleMenu(name) {
    const menu = document.querySelector('.menu[data-menu="' + name + '"]');
    if (!menu) return;
    const wasOpen = menu.classList.contains('open');
    closeMenus();
    if (!wasOpen) menu.classList.add('open');
  }

  function closeMenus() {
    document.querySelectorAll('.menu.open').forEach(function (m) { m.classList.remove('open'); });
  }

  /* ===================================================================== */
  /* Actions                                                               */
  /* ===================================================================== */

  UI.handleAction = async function (action, el, event) {
    if (action === 'select-doc' || action.indexOf('view-') === 0) toggleSidebar(false);
    try {
      switch (action) {
        case 'new-project': UI.dialogs.newProject(); break;
        case 'open-file': UI.els.fileInput.click(); break;
        case 'open-folder': await UI.doOpenFolder(); break;
        case 'folder-check': await UI.checkFolderDrift(true); break;
        case 'folder-reload': await UI.reloadFolder(); break;
        case 'folder-drift-dismiss': UI.dismissFolderDrift(); break;
        case 'folder-reconnect': await UI.reconnectFolder(); break;
        case 'folder-forget': await UI.forgetRememberedFolder(); break;
        case 'save': await UI.doSave(); break;
        case 'save-as-file': UI.doSaveAsFile(); break;
        case 'save-as-folder': await UI.doSaveAsFolder(); break;
        case 'export': UI.dialogs.exportDialog(); break;
        case 'print': UI.dialogs.printDialog(); break;
        case 'print-run': UI.dialogs.runPrint(); break;
        case 'undo': Store.undo(); break;
        case 'redo': Store.redo(); break;
        case 'add-requirement': UI.addObject(false); break;
        case 'add-section': UI.addObject(true); break;
        case 'delete-object': UI.deleteSelected(); break;
        case 'purge-object': UI.purgeSelected(); break;
        case 'find': focusSearch(); break;
        case 'search-replace': UI.dialogs.searchReplace(); break;
        case 'sr-run': UI.dialogs.runReplaceAll(); break;
        case 'new-doc': UI.dialogs.newDocument(); break;
        case 'doc-settings': UI.dialogs.docSettings(); break;
        case 'project-settings': UI.dialogs.projectSettings(); break;
        case 'link-types': UI.dialogs.projectSettings('links'); break;
        case 'show-baselines': Store.setView('baselines'); break;
        case 'view-documents': Store.setView('documents'); break;
        case 'view-matrix': Store.setView('matrix'); break;
        case 'view-dashboard': Store.setView('dashboard'); break;
        case 'view-activity': Store.setView('activity'); break;
        case 'view-baselines': Store.setView('baselines'); break;
        case 'toggle-inspector': Store.setInspector(!state.showInspector); break;
        case 'toggle-theme': Store.setTheme(state.theme === 'dark' ? 'light' : 'dark'); break;
        case 'shortcuts': UI.dialogs.shortcuts(); break;
        case 'about': UI.dialogs.about(); break;
        case 'compat': UI.dialogs.compatibility(); break;
        case 'git-guide': UI.dialogs.gitGuide(); break;
        case 'select-doc': Store.setDoc(el.dataset.doc); break;
        case 'select-object': Store.select(el.dataset.id); break;
        case 'save-view': UI.dialogs.saveView(); break;
        case 'save-view-confirm': UI.dialogs.saveViewConfirm(); break;
        case 'delete-view': UI.deleteActiveView(); break;
        case 'clear-checked': Store.clearChecked(); break;
        case 'bulk-edit-attrs': UI.dialogs.bulkAttrs(); break;
        case 'bulk-edit-links': UI.dialogs.bulkLinks(); break;
        case 'bulk-attrs-run': UI.dialogs.runBulkAttrs(); break;
        case 'bulk-links-run': UI.dialogs.runBulkLinks(); break;
        case 'export-save-preset': UI.dialogs.saveExportPreset(); break;
        case 'export-delete-preset': UI.dialogs.deleteExportPreset(); break;
        case 'toggle-collapse': Store.toggleCollapse(state.currentDocId + ':' + String(el.dataset.id).replace(/^.*-(\d+)$/, '$1')); break;
        case 'show-links': UI.selectAndShowLinks(el.dataset.id); break;
        case 'clear-search': Store.setSearch(''); UI.renderToolbar(); focusSearch(); break;
        case 'clear-filters':
          state.search = '';
          state.statusFilter = '';
          state.missingOnly = false;
          Store.persistNow();
          UI.renderAll();
          break;
        case 'toggle-missing':
          Store.setMissingOnly(!state.missingOnly);
          UI.renderToolbar();
          break;
        case 'inspector-close': Store.setInspector(false); break;
        case 'inspector-tab':
          UI.inspectorTab = el.dataset.tab;
          UI.views.inspector();
          break;
        case 'duplicate-object': UI.duplicateSelected(); break;
        case 'move-up': UI.moveSelected(-1); break;
        case 'move-down': UI.moveSelected(1); break;
        case 'indent-object': UI.indentSelected(); break;
        case 'outdent-object': UI.outdentSelected(); break;
        case 'copy-id': copyText(state.selectedId); break;
        case 'link-add': UI.dialogs.linkPicker(el.dataset.type); break;
        case 'link-open': openRef(el.dataset.target); if (UI.els.modalRoot.firstElementChild) closeModal(); break;
        case 'link-remove': UI.removeLink(el.dataset.type, el.dataset.target); break;
        case 'clear-suspect': UI.clearSuspect(el.dataset.source, el.dataset.type, el.dataset.target); break;
        case 'attachment-add':
          attachmentTargetRef = state.selectedId;
          UI.els.attachmentInput.click();
          break;
        case 'attachment-preview': UI.previewAttachment(el.dataset.id); break;
        case 'attachment-remove': UI.removeAttachment(el.dataset.id); break;
        case 'comment-add': UI.addComment(); break;
        case 'comment-resolve': UI.resolveComment(el.dataset.guid); break;
        case 'comment-delete': UI.deleteComment(el.dataset.guid); break;
        case 'matrix-toggle': UI.toggleMatrixLink(el.dataset.source, el.dataset.target); break;
        case 'matrix-unlinked': Store.setMatrix({ unlinkedOnly: !state.matrix.unlinkedOnly }); break;
        case 'matrix-clear-filter': Store.setMatrix({ query: '', unlinkedOnly: false }); break;
        case 'matrix-export': UI.exportMatrixCsv(); break;
        case 'baseline-create': UI.dialogs.baselineCreate(); break;
        case 'baseline-restore': UI.restoreBaseline(el.dataset.id); break;
        case 'baseline-restore-confirm': UI.dialogs.confirmRestoreBaseline(); break;
        case 'baseline-diff': UI.dialogs.showBaselineDiff(el.dataset.id); break;
        case 'baseline-edit-notes': UI.dialogs.editBaselineNotes(el.dataset.id); break;
        case 'save-baseline-notes': UI.dialogs.saveBaselineNotes(); break;
        case 'baseline-export': UI.exportBaseline(el.dataset.id); break;
        case 'baseline-delete': UI.deleteBaseline(el.dataset.id); break;
        case 'compare-object-baseline': UI.dialogs.compareObjectBaseline(el.dataset.ref); break;
        case 'drilldown': UI.dialogs.showFindings(el.dataset.kind, el.dataset.doc); break;
        case 'suspect-impact': UI.dialogs.showSuspectImpact(); break;
        case 'dashboard-export': UI.exportDashboard(); break;
        case 'toggle-sidebar': toggleSidebar(); break;
        case 'undelete-object': UI.undeleteSelected(); break;
        case 'modal-close': closeModal(); break;
        case 'confirm-yes':
          if (UI.modalContext.onYes) UI.modalContext.onYes();
          closeModal();
          break;
        case 'create-project': UI.dialogs.createProject(); break;
        case 'create-doc': UI.dialogs.createDoc(); break;
        case 'save-project-settings': UI.dialogs.saveProjectSettings(); break;
        case 'save-doc-settings': UI.dialogs.saveDocSettings(); break;
        case 'delete-document': UI.dialogs.deleteDocument(el.dataset.doc); break;
        case 'add-link-type': UI.dialogs.addLinkTypeRow(); break;
        case 'remove-link-type': el.closest('.link-type-row').remove(); break;
        case 'add-attr-row': UI.dialogs.addAttrRow(); break;
        case 'remove-attr-row': el.closest('.attr-row').remove(); break;
        case 'link-picker-add': UI.dialogs.addPickedLinks(); break;
        case 'baseline-create-confirm': UI.dialogs.createBaseline(); break;
        case 'export-run': UI.dialogs.runExport(); break;
        default: break;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (window.console) console.error(err);
      UI.toast(err.message || String(err), 'error');
    }
  };

  function openRef(ref) {
    if (!ref) return;
    if (state.view !== 'documents') Store.setView('documents');
    Store.select(ref);
  }
  UI.openRef = openRef;

  function copyText(text) {
    if (!text) return;
    const done = function () { UI.toast('Copied ' + text, 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (err) { /* ignore */ }
    ta.remove();
  }

  /* ===================================================================== */
  /* Editing operations                                                    */
  /* ===================================================================== */

  UI.addObject = function (isSection) {
    const doc = UI.currentDoc();
    if (!doc) { UI.toast('Create a document first.', 'error'); return; }
    const sel = UI.selectedEntry();
    let parentId = null;
    let index = null;
    if (sel && sel.doc.id === doc.id) {
      if (sel.obj.heading) {
        parentId = sel.obj.id;
      } else {
        parentId = sel.parent ? sel.parent.id : null;
        const list = sel.parent ? (sel.parent.children || []) : doc.data;
        index = list.indexOf(sel.obj) + 1;
      }
    }
    let newRef = null;
    Store.commit(isSection ? 'Add section' : 'Add requirement', function (p) {
      const d = RM.getDoc(p, doc.id);
      const data = isSection ? { heading: 'New section', text: '', index: index } : { text: '', index: index };
      const obj = RM.createObject(d, data, parentId, state.user, p);
      newRef = d.id + '-' + obj.id;
    });
    if (newRef) {
      Store.select(newRef);
      setTimeout(function () {
        if (isSection) focusHeading();
        else focusEditor();
      }, 60);
    }
  };

  function focusEditor() {
    const ed = document.getElementById('rich-editor');
    if (!ed) return;
    ed.focus();
    const range = document.createRange();
    range.selectNodeContents(ed);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function focusHeading() {
    const input = document.getElementById('obj-heading');
    if (input) { input.focus(); input.select(); }
  }

  UI.deleteSelected = function () {
    const sel = UI.selectedEntry();
    if (!sel) return;
    if (RM.deletedKeys(sel.doc).has(sel.doc.id + ':' + sel.obj.id)) {
      UI.purgeSelected();
      return;
    }
    const label = sel.obj.heading ? '"' + sel.obj.heading + '"' : sel.doc.id + '-' + sel.obj.id;
    UI.confirmDialog('Delete object?', 'Delete ' + label + ' and all of its children? Incoming links to the deleted objects will be removed. This can be undone with Ctrl+Z.', function () {
      Store.commit('Delete object', function (p) {
        RM.removeObject(p, sel.doc.id, sel.obj.id);
      });
      Store.select(null);
      UI.toast('Object deleted', 'success');
    });
  };

  UI.purgeSelected = function () {
    const sel = UI.selectedEntry();
    if (!sel) return;
    const key = sel.doc.id + ':' + sel.obj.id;
    if (!RM.deletedKeys(sel.doc).has(key)) {
      UI.toast('Select a deleted object to purge it permanently.', 'info');
      return;
    }
    const label = sel.obj.heading ? '"' + sel.obj.heading + '"' : sel.doc.id + '-' + sel.obj.id;
    UI.confirmDialog('Purge deleted object?', 'Permanently remove ' + label + ' and everything inside it from the project data? Links to these objects and unused attachments are removed too. It cannot be restored from the deleted list (Ctrl+Z still reverts in this session).', function () {
      let removed = 0;
      Store.commit('Purge deleted object', function (p) {
        removed = RM.purgeObject(p, sel.doc.id, sel.obj.id);
      });
      Store.select(null);
      UI.toast(removed ? 'Object permanently purged' : 'Object could not be purged.', removed ? 'success' : 'info');
    }, 'Purge permanently');
  };

  UI.duplicateSelected = function () {
    const sel = UI.selectedEntry();
    if (!sel) return;
    if (RM.deletedKeys(sel.doc).has(sel.doc.id + ':' + sel.obj.id)) {
      UI.toast('Restore the object before duplicating it.', 'info');
      return;
    }
    let newRef = null;
    Store.commit('Duplicate object', function (p) {
      const f = RM.findObject(p, sel.doc.id + '-' + sel.obj.id);
      if (!f) return;
      const copy = RM.cloneSubtree(f.doc, f.obj, p);
      RM.insertAfter(f.doc, f.obj.id, copy);
      newRef = f.doc.id + '-' + copy.id;
    });
    if (newRef) { Store.select(newRef); UI.toast('Object duplicated', 'success'); }
  };

  UI.moveSelected = function (direction) {
    const sel = UI.selectedEntry();
    if (!sel) return;
    let ok = false;
    Store.commit(direction < 0 ? 'Move up' : 'Move down', function (p) {
      const d = RM.getDoc(p, sel.doc.id);
      ok = RM.moveObject(d, sel.obj.id, direction);
      if (ok) recordStructure(p, d, sel.obj.id, direction < 0 ? 'SwapUp' : 'SwapDown');
    });
    if (!ok) UI.toast('Cannot move further.', 'info');
  };

  UI.indentSelected = function () {
    const sel = UI.selectedEntry();
    if (!sel) return;
    let ok = false;
    Store.commit('Indent object', function (p) {
      const d = RM.getDoc(p, sel.doc.id);
      ok = RM.indentObject(d, sel.obj.id);
      if (ok) recordStructure(p, d, sel.obj.id, 'Demote');
    });
    if (!ok) UI.toast('No previous sibling to indent under.', 'info');
  };

  UI.outdentSelected = function () {
    const sel = UI.selectedEntry();
    if (!sel) return;
    let ok = false;
    Store.commit('Outdent object', function (p) {
      const d = RM.getDoc(p, sel.doc.id);
      ok = RM.outdentObject(d, sel.obj.id);
      if (ok) recordStructure(p, d, sel.obj.id, 'Promote');
    });
    if (!ok) UI.toast('Object is already at the top level.', 'info');
  };

  function recordStructure(p, doc, objectId, action) {
    const found = RM.findInDoc(doc, objectId);
    if (!found) return;
    RM.pushHistory(p, found.obj, state.user, { structureAction: action });
    RM.touchDoc(doc, state.user);
  }

  const READ_ONLY_ACTIONS = ['undelete-object', 'inspector-tab', 'inspector-close', 'copy-id', 'delete-object',
    'purge-object', 'toggle-collapse', 'select-object', 'link-open', 'show-links', 'attachment-preview'];

  /* Deleted objects are read-only: lock every editing control inside the given container. */
  UI.lockForReadOnly = function (root) {
    root.querySelectorAll('[contenteditable="true"]').forEach(function (el) { el.setAttribute('contenteditable', 'false'); });
    root.querySelectorAll('input, select, textarea').forEach(function (el) { el.disabled = true; });
    root.querySelectorAll('button[data-action]').forEach(function (btn) {
      if (READ_ONLY_ACTIONS.indexOf(btn.dataset.action) === -1) btn.disabled = true;
    });
  };

  UI.undeleteSelected = function () {
    const sel = UI.selectedEntry();
    if (!sel) return;
    const ref = sel.doc.id + '-' + sel.obj.id;
    let restored = 0;
    Store.commit('Restore object', function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      const chain = [];
      let node = RM.findInDoc(f.doc, f.obj.id);
      while (node) {
        chain.push(node.obj);
        node = node.parent ? RM.findInDoc(f.doc, node.parent.id) : null;
      }
      chain.forEach(function (obj) {
        if (obj.deleted !== true) return;
        obj.deleted = false;
        restored += 1;
        RM.pushHistory(p, obj, state.user, { attributesChanged: { deleted: { old: true, new: false } } });
      });
      RM.touchDoc(f.doc, state.user);
    });
    UI.toast(restored ? 'Object restored' : 'Object is not deleted.', restored ? 'success' : 'info');
  };

  UI.showImportReport = function (report, name) {
    const items = (report.repairs || []).map(function (text) {
      return { label: 'Repaired', tone: 'amber', text: text };
    }).concat((report.warnings || []).map(function (text) {
      return { label: 'Check', tone: 'blue', text: text };
    }));
    if (!items.length) return;
    UI.openModal({
      title: 'Import report',
      subtitle: name + ' opened with changes or warnings.',
      body: '<ul class="report-list">' + items.map(function (item) {
        return '<li><span class="badge tone-' + item.tone + '">' + item.label + '</span> ' + esc(item.text) + '</li>';
      }).join('') + '</ul><p class="form-note">Repairs apply to the open copy. Saving the project writes them to the file.</p>',
      footer: '<button class="btn btn-primary" data-action="modal-close">Close</button>'
    });
  };

  UI.commitAttr = function (ref, attrId, value) {
    Store.commit('Edit ' + attrId, function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      const old = f.obj[attrId];
      if (JSON.stringify(old) === JSON.stringify(value)) return;
      RM.flagIncomingSuspect(p, ref);
      f.obj[attrId] = value;
      RM.pushHistory(p, f.obj, state.user, { attributesChanged: {} });
      f.obj.history[f.obj.history.length - 1].attributesChanged[attrId] = { old: old, new: value };
      RM.touchDoc(f.doc, state.user);
    });
  };

  UI.commitHeading = function (ref, value) {
    Store.commit('Edit heading', function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      const old = f.obj.heading;
      if (old === value) return;
      RM.flagIncomingSuspect(p, ref);
      f.obj.heading = value;
      RM.pushHistory(p, f.obj, state.user, { attributesChanged: { heading: { old: old, new: value } } });
      RM.touchDoc(f.doc, state.user);
    });
  };

  UI.removeLink = function (type, target) {
    const ref = state.selectedId;
    Store.commit('Remove link', function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      RM.removeLink(f.obj, type, target);
      RM.pushHistory(p, f.obj, state.user, { removedLink: { type: type, target: target } });
      RM.touchDoc(f.doc, state.user);
    });
    UI.toast('Link removed', 'success');
  };

  UI.clearSuspect = function (sourceRef, type, targetRef) {
    Store.commit('Clear suspect link', function (p) {
      const source = RM.findObject(p, sourceRef);
      if (!source) return;
      const links = RM.getLinks(source.obj, type);
      const link = links.find(function (l) { return RM.linkTargetId(l) === targetRef; });
      if (!link || typeof link !== 'object') return;
      RM.clearSuspect(link);
      RM.pushHistory(p, source.obj, state.user, { clearedLinkSuspect: { type: type, target: targetRef } });
      RM.touchDoc(source.doc, state.user);
    });
    UI.toast('Suspect flag cleared', 'success');
  };

  UI.toggleMatrixLink = function (sourceRef, targetRef) {
    Store.commit('Toggle link', function (p) {
      const f = RM.findObject(p, sourceRef);
      if (!f) return;
      const type = state.matrix.type;
      if (RM.hasLink(f.obj, type, targetRef)) {
        RM.removeLink(f.obj, type, targetRef);
        RM.pushHistory(p, f.obj, state.user, { removedLink: { type: type, target: targetRef } });
      } else {
        RM.addLink(f.obj, type, targetRef);
        RM.pushHistory(p, f.obj, state.user, { addedLink: { type: type, target: targetRef } });
      }
      RM.touchDoc(f.doc, state.user);
    });
  };

  UI.addComment = function () {
    const input = document.getElementById('comment-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) { UI.toast('Write a comment first.', 'error'); return; }
    const ref = state.selectedId;
    Store.commit('Add comment', function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      if (!f.obj.discussion) f.obj.discussion = [];
      f.obj.discussion.push({
        guid: RM.uid(),
        comment: text,
        resolved: false,
        date: RM.now(),
        author: { name: state.user.name, email: state.user.email, company: state.user.company || '' }
      });
      RM.pushHistory(p, f.obj, state.user, { addedComment: text });
      RM.touchDoc(f.doc, state.user);
    });
    input.value = '';
    UI.toast('Comment added', 'success');
  };

  UI.resolveComment = function (guid) {
    const ref = state.selectedId;
    Store.commit('Resolve comment', function (p) {
      const f = RM.findObject(p, ref);
      if (!f || !f.obj.discussion) return;
      const c = f.obj.discussion.find(function (x) { return x.guid === guid; });
      if (!c) return;
      c.resolved = !c.resolved;
      RM.pushHistory(p, f.obj, state.user, { resolvedComment: c.resolved });
      RM.touchDoc(f.doc, state.user);
    });
  };

  UI.deleteComment = function (guid) {
    const ref = state.selectedId;
    Store.commit('Delete comment', function (p) {
      const f = RM.findObject(p, ref);
      if (!f || !f.obj.discussion) return;
      const c = f.obj.discussion.find(function (x) { return x.guid === guid; });
      if (!c) return;
      f.obj.discussion = f.obj.discussion.filter(function (x) { return x.guid !== guid; });
      RM.pushHistory(p, f.obj, state.user, { removedComment: c.comment });
      RM.touchDoc(f.doc, state.user);
    });
  };

  UI.removeAttachment = function (id) {
    const ref = state.selectedId;
    Store.commit('Remove attachment', function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      f.obj.attachments = (f.obj.attachments || []).filter(function (a) { return a !== id; });
      RM.pushHistory(p, f.obj, state.user, { removedAttachment: id });
      RM.touchDoc(f.doc, state.user);
      const stillUsed = RM.allObjects(p).some(function (entry) {
        return (entry.obj.attachments || []).includes(id);
      });
      if (!stillUsed) delete p.attachments[id];
    });
    UI.toast('Attachment removed', 'success');
  };

  UI.addAttachments = async function () {
    const files = Array.from(UI.els.attachmentInput.files || []);
    UI.els.attachmentInput.value = '';
    if (!files.length || !attachmentTargetRef) return;
    await UI.addFilesToObject(attachmentTargetRef, files);
  };

  UI.addFilesToObject = async function (ref, files) {
    const list = Array.from(files || []);
    if (!ref || !list.length) return;
    const found = RM.findObject(state.project, ref);
    if (!found) { UI.toast('Select an object before dropping attachments.', 'error'); return; }
    if (RM.deletedKeys(found.doc).has(found.doc.id + ':' + found.obj.id)) {
      UI.toast('Restore the object before adding attachments.', 'info');
      return;
    }
    const pending = [];
    let index = (found.obj.attachments || []).length;
    for (const file of list) {
      try {
        const data = await RM.readFileAsDataUrl(file);
        index += 1;
        const id = RM.safeFilename(found.doc.id + '-' + found.obj.id + '_' + index + '_' + file.name, 'attachment');
        pending.push({ id: id, data: data });
      } catch (err) {
        UI.toast('Cannot read ' + file.name, 'error');
      }
    }
    if (!pending.length) return;
    Store.commit('Add attachment', function (p) {
      const f = RM.findObject(p, ref);
      if (!f) return;
      if (!f.obj.attachments) f.obj.attachments = [];
      pending.forEach(function (item) {
        p.attachments[item.id] = { data: item.data };
        f.obj.attachments.push(item.id);
        RM.pushHistory(p, f.obj, state.user, { addedAttachment: item.id });
      });
      RM.touchDoc(f.doc, state.user);
    });
    UI.toast(pending.length + ' attachment' + (pending.length > 1 ? 's' : '') + ' added', 'success');
  };

  UI.previewAttachment = function (id) {
    if (UI.dialogs && UI.dialogs.attachmentPreview) UI.dialogs.attachmentPreview(id);
  };

  UI.exportMatrixCsv = function () {
    const data = RM.matrixData(state.project, state.matrix);
    if (!data.sourceDoc || !data.targetDoc) { UI.toast('Choose source and target documents first.', 'error'); return; }
    const filename = RM.safeFilename(state.project.id, 'project') + '-matrix-' +
      RM.safeFilename(data.sourceDoc.id, 'source') + '-' + RM.safeFilename(data.targetDoc.id, 'target') + '.csv';
    RM.download(filename, RM.IO.exportMatrixCsv(state.project, state.matrix), 'text/csv');
    UI.toast('Downloaded ' + filename, 'success');
  };

  UI.selectAndShowLinks = function (ref) {
    Store.select(ref);
    UI.inspectorTab = 'links';
    UI.views.inspector();
  };

  /* ---------------- saved views and bulk selection ---------------- */

  UI.applySavedView = function (name) {
    const doc = UI.currentDoc();
    if (!doc) return;
    if (!name) {
      state.search = '';
      state.statusFilter = '';
      state.missingOnly = false;
      Store.persistNow();
      UI.renderToolbar();
      UI.renderView();
      return;
    }
    const meta = RM.savedViewMeta(doc, name);
    if (!meta) {
      UI.toast('This imported ReqView view has no WishList filter settings.', 'info');
      UI.renderToolbar();
      return;
    }
    state.search = meta.search || '';
    state.statusFilter = meta.status || '';
    state.missingOnly = !!meta.missingOnly;
    Store.persistNow();
    UI.renderToolbar();
    UI.renderView();
    UI.toast('Applied view "' + name + '"', 'success');
  };

  UI.deleteActiveView = function () {
    const doc = UI.currentDoc();
    if (!doc) return;
    const name = RM.matchSavedView(doc, {
      search: state.search, status: state.statusFilter, missingOnly: state.missingOnly
    });
    if (!name) { UI.toast('Select a saved view first.', 'info'); return; }
    UI.confirmDialog('Delete saved view?', 'Delete view "' + name + '" from "' + doc.name + '"? The current filters stay active.', function () {
      Store.commit('Delete saved view', function (p) {
        const d = RM.getDoc(p, doc.id);
        if (d && d.views && d.views[name]) {
          delete d.views[name];
          if (!Object.keys(d.views).length) delete d.views;
          RM.touchDoc(d, state.user);
        }
      });
      UI.toast('View deleted', 'success');
    }, 'Delete view');
  };

  UI.syncFilterControls = function () {
    const doc = UI.currentDoc();
    const active = doc ? RM.matchSavedView(doc, {
      search: state.search, status: state.statusFilter, missingOnly: state.missingOnly
    }) : '';
    const select = document.getElementById('saved-view-select');
    if (select) select.value = active;
    const del = document.getElementById('delete-view-btn');
    if (del) del.classList.toggle('hidden', !active);
    const clear = document.getElementById('search-clear-btn');
    if (clear) clear.classList.toggle('hidden', !state.search);
  };

  UI.toggleAllChecked = function (checked) {    const inputs = Array.from(UI.els.view.querySelectorAll('tr.req-row:not(.is-deleted) input[data-row-check]'));
    const refs = inputs.map(function (x) { return x.value; });
    if (checked) Store.setChecked(state.checkedIds.concat(refs));
    else Store.setChecked(state.checkedIds.filter(function (ref) { return refs.indexOf(ref) === -1; }));
  };

  /* ---------------- drag-and-drop reordering ---------------- */

  UI.moveObjectByDrag = function (sourceRef, targetRef, position) {
    const src = RM.findObject(state.project, sourceRef);
    const tgt = RM.findObject(state.project, targetRef);
    if (!src || !tgt || src.doc.id !== tgt.doc.id) return;
    if (src.doc.id !== state.currentDocId) return;
    let result = null;
    Store.commit('Move object', function (p) {
      const d = RM.getDoc(p, src.doc.id);
      result = RM.moveObjectTo(d, src.obj.id, tgt.obj.id, position);
      if (!result) return;
      const found = RM.findInDoc(d, src.obj.id);
      if (found) RM.pushHistory(p, found.obj, state.user, { structureAction: result.action });
      RM.touchDoc(d, state.user);
    });
    if (!result) UI.toast('Cannot move an object into itself or one of its children.', 'info');
    else Store.select(sourceRef);
  };

  /* ===================================================================== */
  /* File operations                                                       */
  /* ===================================================================== */

  function folderState() {
    return {
      active: !!folderHandle,
      handleName: folderHandle ? folderHandle.name : '',
      rememberedName: rememberedFolder && rememberedFolder.name ? rememberedFolder.name : '',
      drift: !!folderDrift
    };
  }
  UI.folderState = folderState;

  async function syncFolderSignature() {
    folderDrift = null;
    folderDriftNotified = null;
    if (!folderHandle) { folderSyncSignature = null; UI.renderFolderBanner(); return ''; }
    try {
      folderSyncSignature = await RM.IO.computeFolderSignature(folderHandle);
    } catch (err) {
      folderSyncSignature = null;
    }
    UI.renderFolderBanner();
    return folderSyncSignature;
  }

  UI.renderFolderBanner = function () {
    const el = UI.els.folderBanner;
    if (!el) return;
    let html = '';
    if (folderDrift && folderHandle) {
      html = '<div class="folder-banner-inner warn"><span class="banner-dot"></span>' +
        '<div class="banner-text"><strong>Project folder changed on disk.</strong> ' +
        'Reload to pick up external changes, or keep your local copy and save to overwrite.</div>' +
        '<div class="banner-actions"><button class="btn btn-primary" data-action="folder-reload">Reload folder</button>' +
        '<button class="btn btn-ghost" data-action="folder-drift-dismiss">Keep local copy</button></div></div>';
    } else if (state.mode === 'folder' && !folderHandle && rememberedFolder && rememberedFolder.handle) {
      const name = rememberedFolder.name || 'project folder';
      html = '<div class="folder-banner-inner info"><span class="banner-dot"></span>' +
        '<div class="banner-text"><strong>Reconnect to “' + esc(name) + '”.</strong> ' +
        'This browser remembered the folder from a previous session. Allow access to save directly again.</div>' +
        '<div class="banner-actions"><button class="btn btn-primary" data-action="folder-reconnect">Reconnect</button>' +
        '<button class="btn btn-ghost" data-action="folder-forget">Forget</button></div></div>';
    }
    if (!html) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = html;
  };

  UI.restoreRememberedFolder = function () {
    if (!RM.IO.recallFolderHandle) return Promise.resolve();
    return RM.IO.recallFolderHandle().then(function (record) {
      if (record && record.handle) {
        rememberedFolder = record;
        UI.renderFolderBanner();
      }
    }).catch(function () { /* ignore */ });
  };

  UI.checkFolderDrift = async function (manual) {
    if (!folderHandle) {
      if (manual) UI.toast(state.mode === 'folder'
        ? 'Reconnect to the remembered folder before checking for external changes.'
        : 'Open or save a project folder before checking for external changes.', 'info');
      return false;
    }
    if (folderCheckBusy) return false;
    folderCheckBusy = true;
    try {
      let sig = '';
      try { sig = await RM.IO.computeFolderSignature(folderHandle); }
      catch (err) { if (manual) UI.toast('Cannot read the project folder.', 'error'); return false; }
      if (!folderSyncSignature) {
        folderSyncSignature = sig;
        if (manual) UI.toast('Project folder is up to date.', 'success');
        return false;
      }
      if (sig !== folderSyncSignature && sig !== folderDriftNotified) {
        folderDrift = { signature: sig };
        folderDriftNotified = sig;
        UI.renderFolderBanner();
        if (manual) UI.toast('Project folder changed on disk. Choose Reload or Keep local copy.', 'info');
        return true;
      }
      if (manual) {
        UI.toast(folderDrift ? 'Folder changes are waiting for your decision in the banner above.' : 'Project folder is up to date.', folderDrift ? 'info' : 'success');
      }
      return false;
    } finally {
      folderCheckBusy = false;
    }
  };

  UI.dismissFolderDrift = function () {
    folderDrift = null;
    UI.renderFolderBanner();
    UI.toast('Local copy kept. Save to overwrite the project folder when ready.', 'info');
  };

  UI.reloadFolder = async function () {
    if (!folderHandle) { UI.toast('Reconnect or open the project folder first.', 'error'); return; }
    function doReload() {
      RM.IO.loadProjectFromDirectory(folderHandle).then(async function (result) {
        const name = folderHandle.name || state.folderName;
        Store.setProject(result.project, { mode: 'folder', folderName: name, source: 'folder-reload' });
        await syncFolderSignature();
        UI.toast('Reloaded folder ' + name, 'success');
        UI.showImportReport(result.report, name);
      }).catch(function (err) {
        UI.toast(err.message || String(err), 'error');
      });
    }
    if (state.dirty) {
      UI.confirmDialog('Reload folder?', 'The folder changed on disk. Reloading discards unsaved changes in the working copy.', doReload, 'Reload folder');
    } else {
      doReload();
    }
  };

  UI.reconnectFolder = async function () {
    if (!rememberedFolder || !rememberedFolder.handle) {
      UI.toast('No remembered folder is available. Open the project folder again.', 'info');
      return;
    }
    const handle = rememberedFolder.handle;
    try {
      if (handle.queryPermission) {
        let permission = await handle.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted' && handle.requestPermission) {
          permission = await handle.requestPermission({ mode: 'readwrite' });
        }
        if (permission !== 'granted') {
          UI.toast('Permission to reconnect the folder was not granted.', 'error');
          return;
        }
      }
    } catch (err) {
      UI.toast('Cannot request folder permission: ' + (err.message || String(err)), 'error');
      return;
    }
    folderHandle = handle;
    rememberedFolder = null;
    if (handle.name) state.folderName = handle.name;
    Store.persistNow();
    await syncFolderSignature();
    UI.renderHeader();
    UI.renderSidebar();
    UI.toast('Reconnected to folder ' + (handle.name || ''), 'success');
    if (state.dirty) UI.toast('You have unsaved changes. Use Save to write them to the folder.', 'info');
  };

  UI.forgetRememberedFolder = async function () {
    rememberedFolder = null;
    if (RM.IO.forgetFolderHandle) await RM.IO.forgetFolderHandle();
    UI.renderFolderBanner();
    UI.toast('Remembered folder forgotten', 'info');
  };

  UI.doOpenFolder = async function () {
    if (typeof window.showDirectoryPicker !== 'function') {
      UI.els.folderInput.click();
      return;
    }
    try {
      const result = await RM.IO.openFolder();
      Store.setProject(result.project, { mode: 'folder', folderName: result.folderName });
      folderHandle = result.handle;
      await syncFolderSignature();
      RM.IO.rememberFolderHandle(folderHandle);
      UI.toast('Opened folder ' + result.folderName, 'success');
      UI.showImportReport(result.report, result.folderName);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      UI.toast(err.message || String(err), 'error');
    }
  };

  UI.doSave = async function () {
    try {
      if (state.mode === 'folder' && folderHandle) {
        await RM.IO.saveFolder(state.project, folderHandle);
        Store.markSaved({ mode: 'folder', folderName: state.folderName });
        await syncFolderSignature();
        UI.toast('Project folder saved', 'success');
      } else if (state.mode === 'folder' && !folderHandle) {
        await UI.doSaveAsFolder();
      } else {
        const filename = RM.IO.downloadProject(state.project);
        Store.markSaved({ mode: 'local' });
        UI.toast('Downloaded ' + filename, 'success');
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      UI.toast(err.message || String(err), 'error');
    }
  };

  UI.doSaveAsFile = function () {
    try {
      const filename = RM.IO.downloadProject(state.project);
      Store.markSaved({ mode: state.mode === 'folder' ? 'folder' : 'local' });
      UI.toast('Downloaded ' + filename, 'success');
    } catch (err) {
      UI.toast(err.message || String(err), 'error');
    }
  };

  UI.doSaveAsFolder = async function () {
    try {
      const result = await RM.IO.saveFolderAs(state.project);
      folderHandle = result.handle;
      Store.markSaved({ mode: 'folder', folderName: result.folderName });
      RM.IO.rememberFolderHandle(folderHandle);
      await syncFolderSignature();
      UI.toast('Saved project folder ' + result.folderName, 'success');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      UI.toast(err.message || String(err), 'error');
    }
  };

  UI.doPrint = function (printOpts) {
    const o = printOpts || {};
    const docs = o.docIds && o.docIds.length ? o.docIds : [state.currentDocId];
    const html = RM.IO.exportHtml(state.project, docs, o.options || {});
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    document.body.appendChild(frame);
    frame.onload = function () {
      setTimeout(function () {
        try {
          frame.contentWindow.focus();
          frame.contentWindow.print();
        } catch (err) { /* ignore */ }
        setTimeout(function () { frame.remove(); }, 1500);
      }, 120);
    };
    frame.srcdoc = html;
  };

  UI.exportDashboard = function () {
    RM.download(RM.safeFilename(state.project.id, 'project') + '-dashboard.html', RM.IO.dashboardHtml(state.project), 'text/html');
    UI.toast('Dashboard exported', 'success');
  };

  UI.restoreBaseline = function (id) {
    if (!Store.getBaseline(id)) return;
    UI.dialogs.baselineRestoreConfirm(id);
  };

  UI.exportBaseline = function (id) {
    const result = Store.exportBaseline(id);
    if (!result) return;
    const filename = RM.safeFilename(result.baseline.name, 'baseline') + '.reqw';
    RM.download(filename, RM.IO.serializeProject(result.project), 'application/json');
    UI.toast('Downloaded ' + filename, 'success');
  };

  UI.deleteBaseline = function (id) {
    const baseline = Store.listBaselines().find(function (b) { return b.id === id; });
    if (!baseline) return;
    UI.confirmDialog('Delete baseline?', 'Delete baseline "' + baseline.name + '"? This cannot be undone.', function () {
      Store.deleteBaseline(id);
      UI.toast('Baseline deleted', 'success');
    });
  };

  /* ===================================================================== */
  /* Modals and toasts                                                     */
  /* ===================================================================== */

  UI.openModal = function (opts) {
    const returnTo = UI.els.modalRoot.firstElementChild ? UI.modalReturnFocus : document.activeElement;
    closeModal({ replacing: true });
    UI.modalReturnFocus = returnTo;
    const wide = opts.wide ? ' modal-wide' : '';
    UI.els.modalRoot.innerHTML =
      '<div class="modal-backdrop">' +
      '<div class="modal' + wide + '" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<div class="modal-head"><div><h2 id="modal-title">' + esc(opts.title || '') + '</h2>' +
      (opts.subtitle ? '<p class="modal-sub">' + esc(opts.subtitle) + '</p>' : '') + '</div>' +
      '<button class="icon-btn" data-action="modal-close" title="Close" aria-label="Close dialog">' + UI.icon('close') + '</button></div>' +
      '<div class="modal-body">' + (opts.body || '') + '</div>' +
      (opts.footer ? '<div class="modal-foot">' + opts.footer + '</div>' : '') +
      '</div></div>';
    UI.modalContext = {};
    if (opts.onMount) opts.onMount(UI.els.modalRoot.querySelector('.modal'));
    setTimeout(function () {
      const target = UI.els.modalRoot.querySelector('[data-autofocus], input:not([type=hidden]), select, textarea, .modal-foot .btn-primary');
      if (target) target.focus();
    }, 40);
  };

  function closeModal(opts) {
    const hadModal = !!UI.els.modalRoot.firstElementChild;
    UI.els.modalRoot.innerHTML = '';
    UI.modalContext = {};
    const back = UI.modalReturnFocus;
    UI.modalReturnFocus = null;
    if (hadModal && !(opts && opts.replacing) && back && document.body.contains(back) && typeof back.focus === 'function') {
      back.focus();
    }
  }
  UI.closeModal = closeModal;

  UI.confirmDialog = function (title, message, onYes, yesLabel) {
    UI.openModal({
      title: title,
      body: '<p class="confirm-text">' + esc(message) + '</p>',
      footer: '<button class="btn btn-ghost" data-action="modal-close">Cancel</button>' +
        '<button class="btn btn-danger" data-action="confirm-yes">' + esc(yesLabel || 'Confirm') + '</button>'
    });
    UI.modalContext.onYes = onYes;
  };

  UI.toast = function (message, type) {
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.innerHTML = '<span class="toast-icon">' + UI.icon(type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info') + '</span>' +
      '<span>' + esc(message) + '</span>';
    UI.els.toastRoot.appendChild(el);
    setTimeout(function () {
      el.classList.add('leaving');
      setTimeout(function () { el.remove(); }, 250);
    }, 3600);
  };
})();
