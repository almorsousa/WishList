/* ReqForge — application store: state, undo/redo, autosave, baselines. */
(function () {
  'use strict';
  const RM = (window.RM = window.RM || {});

  const STATE_KEY = 'reqforge.state.v1';
  const BASELINE_KEY = 'reqforge.baselines.v1';
  const UNDO_LIMIT = 80;

  const state = {
    project: null,
    currentDocId: null,
    selectedId: null,
    view: 'documents',
    search: '',
    statusAttr: 'status',
    statusFilter: '',
    missingOnly: false,
    collapsed: {},
    showInspector: true,
    user: Object.assign({}, RM.DEFAULT_USER),
    folderName: null,
    mode: 'local',
    dirty: false,
    lastSavedAt: null,
    persistError: false,
    matrix: { type: 'satisfy', sourceDoc: 'SRS', targetDoc: 'NEEDS' },
    theme: 'light'
  };

  let listeners = [];
  let undoStack = [];
  let redoStack = [];
  let pendingCheckpoint = null;
  let persistTimer = null;

  function emit(type, payload) {
    listeners.forEach(function (fn) {
      try { fn(type, payload || {}); } catch (err) {
        if (window.console) console.error('[ReqForge] listener failed', err);
      }
    });
  }

  function serializeState() {
    return {
      project: state.project,
      currentDocId: state.currentDocId,
      selectedId: state.selectedId,
      view: state.view,
      search: state.search,
      statusAttr: state.statusAttr,
      statusFilter: state.statusFilter,
      missingOnly: state.missingOnly,
      collapsed: state.collapsed,
      showInspector: state.showInspector,
      user: state.user,
      folderName: state.folderName,
      mode: state.mode,
      matrix: state.matrix,
      theme: state.theme
    };
  }

  function persistNow() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(serializeState()));
      state.persistError = false;
    } catch (err) {
      state.persistError = true;
      emit('storage-error', { error: err });
    }
  }

  const persistSoon = RM.debounce(persistNow, 400);

  function init() {
    let restored = null;
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (raw) restored = JSON.parse(raw);
    } catch (err) {
      restored = null;
    }

    if (restored && restored.project && Array.isArray(restored.project.documents) && restored.project.documents.length) {
      state.project = RM.normalizeProject(restored.project);
      state.currentDocId = restored.currentDocId || state.project.documents[0].id;
      state.selectedId = restored.selectedId || null;
      state.view = restored.view || 'documents';
      state.search = restored.search || '';
      state.statusAttr = restored.statusAttr || 'status';
      state.statusFilter = restored.statusFilter || '';
      state.missingOnly = !!restored.missingOnly;
      state.collapsed = restored.collapsed || {};
      state.showInspector = restored.showInspector !== false;
      state.user = Object.assign({}, RM.DEFAULT_USER, restored.user || {});
      state.folderName = restored.folderName || null;
      state.mode = restored.mode === 'folder' ? 'folder' : 'local';
      state.matrix = restored.matrix || state.matrix;
      state.theme = restored.theme || 'light';
      state.dirty = false;
      state.lastSavedAt = new Date().toISOString();
    } else {
      state.project = RM.normalizeProject(RM.buildSampleProject());
      state.currentDocId = state.project.documents[0].id;
      state.view = 'documents';
      state.dirty = true;
      persistNow();
    }

    ensureSelection();
    ensureMatrix();
  }

  function ensureSelection() {
    if (state.selectedId && !RM.findObject(state.project, state.selectedId)) state.selectedId = null;
    if (!state.currentDocId || !RM.getDoc(state.project, state.currentDocId)) {
      state.currentDocId = state.project.documents.length ? state.project.documents[0].id : null;
    }
  }

  function ensureMatrix() {
    const docs = state.project.documents.map(function (d) { return d.id; });
    if (!docs.includes(state.matrix.sourceDoc)) state.matrix.sourceDoc = docs[0] || null;
    if (!docs.includes(state.matrix.targetDoc)) {
      state.matrix.targetDoc = docs.find(function (d) { return d !== state.matrix.sourceDoc; }) || docs[0] || null;
    }
    if (!state.project.traceability[state.matrix.type]) {
      state.matrix.type = Object.keys(state.project.traceability)[0] || 'reference';
    }
  }

  function snapshot() { return JSON.stringify(state.project); }

  function pushUndo(label, before) {
    undoStack.push({ label: label, before: before });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack.length = 0;
  }

  function commit(label, fn) {
    const before = snapshot();
    const result = fn(state.project);
    const after = snapshot();
    if (before === after) return result;
    pushUndo(label || 'Edit', before);
    state.dirty = true;
    persistSoon();
    emit('commit', { label: label });
    return result;
  }

  function mutate(fn) {
    const result = fn(state.project);
    state.dirty = true;
    persistSoon();
    return result;
  }

  function checkpoint(label) {
    pendingCheckpoint = { label: label || 'Edit', before: snapshot() };
  }

  function commitCheckpoint(opts) {
    if (!pendingCheckpoint) return false;
    const before = pendingCheckpoint.before;
    const label = pendingCheckpoint.label;
    pendingCheckpoint = null;
    const after = snapshot();
    if (before === after) return false;
    pushUndo(label, before);
    state.dirty = true;
    persistSoon();
    emit('commit', { label: label, silent: !!(opts && opts.silent) });
    return true;
  }

  function undo() {
    if (!undoStack.length) return false;
    const entry = undoStack.pop();
    redoStack.push({ label: entry.label, after: snapshot() });
    state.project = RM.normalizeProject(JSON.parse(entry.before));
    state.dirty = true;
    ensureSelection();
    ensureMatrix();
    persistNow();
    emit('restore', { label: entry.label });
    return true;
  }

  function redo() {
    if (!redoStack.length) return false;
    const entry = redoStack.pop();
    undoStack.push({ label: entry.label, before: snapshot() });
    state.project = RM.normalizeProject(JSON.parse(entry.after));
    state.dirty = true;
    ensureSelection();
    ensureMatrix();
    persistNow();
    emit('restore', { label: entry.label });
    return true;
  }

  function setProject(project, meta) {
    const m = meta || {};
    state.project = RM.normalizeProject(project);
    state.currentDocId = state.project.documents.length ? state.project.documents[0].id : null;
    state.selectedId = null;
    state.search = '';
    state.statusFilter = '';
    state.missingOnly = false;
    state.collapsed = {};
    state.mode = m.mode || 'local';
    state.folderName = m.folderName || null;
    state.dirty = false;
    state.lastSavedAt = new Date().toISOString();
    undoStack = [];
    redoStack = [];
    ensureMatrix();
    persistNow();
    emit('project', { source: m.source || 'open' });
  }

  function markSaved(meta) {
    const m = meta || {};
    if (m.mode) state.mode = m.mode;
    if (m.folderName !== undefined) state.folderName = m.folderName;
    state.dirty = false;
    state.lastSavedAt = new Date().toISOString();
    persistNow();
    emit('saved', { mode: state.mode });
  }

  function setDoc(docId) {
    if (!RM.getDoc(state.project, docId)) return;
    state.currentDocId = docId;
    state.selectedId = null;
    state.search = '';
    state.statusFilter = '';
    state.missingOnly = false;
    state.view = 'documents';
    persistSoon();
    emit('doc', { docId: docId });
  }

  function select(ref) {
    state.selectedId = ref || null;
    if (ref) {
      const found = RM.findObject(state.project, ref);
      if (found && found.doc.id !== state.currentDocId) {
        state.currentDocId = found.doc.id;
      }
    }
    persistSoon();
    emit('select', { id: state.selectedId });
  }

  function setView(view) {
    state.view = view;
    if (view === 'documents' && !RM.getDoc(state.project, state.currentDocId)) {
      state.currentDocId = state.project.documents[0] ? state.project.documents[0].id : null;
    }
    persistSoon();
    emit('view', { view: view });
  }

  function setSearch(query) {
    state.search = query;
    persistSoon();
    emit('filter');
  }

  function setStatusFilter(value) {
    state.statusFilter = value || '';
    persistSoon();
    emit('filter');
  }

  function setMissingOnly(value) {
    state.missingOnly = !!value;
    persistSoon();
    emit('filter');
  }

  function toggleCollapse(key) {
    if (state.collapsed[key]) delete state.collapsed[key];
    else state.collapsed[key] = true;
    persistSoon();
    emit('collapse', { key: key });
  }

  function setInspector(show) {
    state.showInspector = !!show;
    persistSoon();
    emit('inspector');
  }

  function setMatrix(patch) {
    Object.assign(state.matrix, patch || {});
    persistSoon();
    emit('matrix');
  }

  function setUser(user) {
    state.user = Object.assign({}, state.user, user || {});
    persistNow();
    emit('user');
  }

  function setTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    persistNow();
    emit('theme');
  }

  /* ---------------- baselines ---------------- */

  function listBaselines() {
    try {
      const raw = localStorage.getItem(BASELINE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (err) {
      return [];
    }
  }

  function writeBaselines(list) {
    try {
      localStorage.setItem(BASELINE_KEY, JSON.stringify(list));
      return true;
    } catch (err) {
      return false;
    }
  }

  function createBaseline(name) {
    const list = listBaselines();
    const baseline = {
      id: RM.uid(),
      name: name || ('Baseline ' + (list.length + 1)),
      createdOn: RM.now(),
      createdBy: Object.assign({}, state.user),
      project: RM.deepClone(state.project)
    };
    list.unshift(baseline);
    while (list.length > 20) list.pop();
    if (!writeBaselines(list)) return null;
    emit('baselines');
    return baseline;
  }

  function restoreBaseline(id) {
    const baseline = listBaselines().find(function (b) { return b.id === id; });
    if (!baseline) return false;
    const before = snapshot();
    pushUndo('Restore baseline ' + baseline.name, before);
    state.project = RM.normalizeProject(RM.deepClone(baseline.project));
    state.dirty = true;
    ensureSelection();
    ensureMatrix();
    persistNow();
    emit('restore', { label: 'Restore baseline' });
    return true;
  }

  function deleteBaseline(id) {
    const list = listBaselines().filter(function (b) { return b.id !== id; });
    writeBaselines(list);
    emit('baselines');
  }

  function exportBaseline(id) {
    const baseline = listBaselines().find(function (b) { return b.id === id; });
    if (!baseline) return null;
    return { baseline: baseline, project: RM.normalizeProject(RM.deepClone(baseline.project)) };
  }

  /* ---------------- subscriptions ---------------- */

  function subscribe(fn) {
    listeners.push(fn);
    return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
  }

  RM.Store = {
    state: state,
    init: init,
    subscribe: subscribe,
    emit: emit,
    commit: commit,
    mutate: mutate,
    checkpoint: checkpoint,
    commitCheckpoint: commitCheckpoint,
    undo: undo,
    redo: redo,
    canUndo: function () { return undoStack.length > 0; },
    canRedo: function () { return redoStack.length > 0; },
    undoLabel: function () { return undoStack.length ? undoStack[undoStack.length - 1].label : ''; },
    redoLabel: function () { return redoStack.length ? redoStack[redoStack.length - 1].label : ''; },
    setProject: setProject,
    markSaved: markSaved,
    setDoc: setDoc,
    select: select,
    setView: setView,
    setSearch: setSearch,
    setStatusFilter: setStatusFilter,
    setMissingOnly: setMissingOnly,
    toggleCollapse: toggleCollapse,
    setInspector: setInspector,
    setMatrix: setMatrix,
    setUser: setUser,
    setTheme: setTheme,
    persistNow: persistNow,
    listBaselines: listBaselines,
    createBaseline: createBaseline,
    restoreBaseline: restoreBaseline,
    deleteBaseline: deleteBaseline,
    exportBaseline: exportBaseline
  };
})();
