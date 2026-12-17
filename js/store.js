/* WishList — application store: state, undo/redo, autosave, baselines. */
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
    checkedIds: [],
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
    matrix: { type: 'satisfy', sourceDoc: 'SRS', targetDoc: 'NEEDS', query: '', unlinkedOnly: false },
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
        if (window.console) console.error('[WishList] listener failed', err);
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
      state.matrix = Object.assign({}, state.matrix, restored.matrix || {});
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
    loadBaselines();
  }

  function ensureSelection() {
    if (state.selectedId && !RM.findObject(state.project, state.selectedId)) state.selectedId = null;
    if (!state.currentDocId || !RM.getDoc(state.project, state.currentDocId)) {
      state.currentDocId = state.project.documents.length ? state.project.documents[0].id : null;
    }
    ensureChecked();
  }

  function ensureChecked() {
    if (!Array.isArray(state.checkedIds)) state.checkedIds = [];
    const valid = [];
    state.checkedIds.forEach(function (ref) {
      const found = RM.findObject(state.project, ref);
      if (!found) return;
      if (RM.deletedKeys(found.doc).has(found.doc.id + ':' + found.obj.id)) return;
      if (valid.indexOf(ref) === -1) valid.push(ref);
    });
    state.checkedIds = valid;
  }

  function ensureMatrix() {
    const docs = state.project.documents.map(function (d) { return d.id; });
    if (!docs.includes(state.matrix.sourceDoc)) state.matrix.sourceDoc = docs[0] || null;
    if (!docs.includes(state.matrix.targetDoc) || state.matrix.targetDoc === state.matrix.sourceDoc) {
      state.matrix.targetDoc = docs.find(function (d) { return d !== state.matrix.sourceDoc; }) || state.matrix.sourceDoc || null;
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
    ensureSelection();
    ensureMatrix();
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
    state.checkedIds = [];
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
    state.checkedIds = [];
    state.search = '';
    state.statusFilter = '';
    state.missingOnly = false;
    const doc = RM.getDoc(state.project, docId);
    const defView = doc ? RM.defaultSavedView(doc) : null;
    if (defView) {
      state.search = defView.meta.search || '';
      state.statusFilter = defView.meta.status || '';
      state.missingOnly = !!defView.meta.missingOnly;
    }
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

  function toggleChecked(ref) {
    if (!ref) return;
    ensureChecked();
    const idx = state.checkedIds.indexOf(ref);
    if (idx === -1) state.checkedIds.push(ref);
    else state.checkedIds.splice(idx, 1);
    emit('checked');
  }

  function setChecked(refs) {
    state.checkedIds = Array.from(new Set(refs || []));
    ensureChecked();
    emit('checked');
  }

  function clearChecked() {
    if (!state.checkedIds.length) return;
    state.checkedIds = [];
    emit('checked');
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

  /* Baselines are full project copies, kept in IndexedDB so they do not compete with the
     working copy for the localStorage quota. The list is held in memory for synchronous use. */
  const BASELINE_DB = 'reqforge';
  const BASELINE_STORE = 'baselines';
  const BASELINE_LIMIT = 20;
  let baselines = [];

  function openBaselineDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB is not available in this browser.')); return; }
      const req = window.indexedDB.open(BASELINE_DB, 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore(BASELINE_STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Baseline storage cannot be opened.')); };
    });
  }

  function baselineTx(mode, work) {
    return openBaselineDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(BASELINE_STORE, mode);
        const request = work(tx.objectStore(BASELINE_STORE));
        tx.oncomplete = function () { db.close(); resolve(request ? request.result : undefined); };
        tx.onerror = function () { db.close(); reject(tx.error || new Error('Baseline storage failed.')); };
        tx.onabort = function () { db.close(); reject(tx.error || new Error('Baseline storage was aborted.')); };
      });
    });
  }

  function byNewest(a, b) {
    return String(b.createdOn || '').localeCompare(String(a.createdOn || ''));
  }

  function readLegacyBaselines() {
    try {
      const list = JSON.parse(localStorage.getItem(BASELINE_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (err) {
      return [];
    }
  }

  function loadBaselines() {
    const legacy = readLegacyBaselines();
    return baselineTx('readonly', function (store) { return store.getAll(); })
      .then(function (list) {
        baselines = (list || []).sort(byNewest);
        if (!legacy.length) return null;
        const known = new Set(baselines.map(function (b) { return b.id; }));
        const missing = legacy.filter(function (b) { return b && !known.has(b.id); });
        return baselineTx('readwrite', function (store) {
          missing.forEach(function (b) { store.put(b); });
          return null;
        }).then(function () {
          baselines = baselines.concat(missing).sort(byNewest);
          localStorage.removeItem(BASELINE_KEY);
        });
      })
      .catch(function (err) {
        baselines = legacy.slice().sort(byNewest);
        emit('baseline-error', { error: err, loadFailed: true });
      })
      .then(function () { emit('baselines'); });
  }

  function persistBaseline(baseline) {
    baselineTx('readwrite', function (store) { return store.put(baseline); })
      .catch(function (err) { emit('baseline-error', { error: err }); });
  }

  function forgetBaseline(id) {
    baselineTx('readwrite', function (store) { return store.delete(id); })
      .catch(function (err) { emit('baseline-error', { error: err }); });
  }

  function listBaselines() {
    return baselines.slice();
  }

  function createBaseline(name, notes) {
    const baseline = {
      id: RM.uid(),
      name: name || ('Baseline ' + (baselines.length + 1)),
      notes: notes || '',
      createdOn: RM.now(),
      createdBy: Object.assign({}, state.user),
      project: RM.deepClone(state.project)
    };
    baselines.unshift(baseline);
    while (baselines.length > BASELINE_LIMIT) forgetBaseline(baselines.pop().id);
    persistBaseline(baseline);
    emit('baselines');
    return baseline;
  }

  function updateBaseline(id, patch) {
    const baseline = baselines.find(function (b) { return b.id === id; });
    if (!baseline) return null;
    Object.assign(baseline, patch || {});
    persistBaseline(baseline);
    baselines.sort(byNewest);
    emit('baselines');
    return baseline;
  }

  function getBaseline(id) {
    return baselines.find(function (b) { return b.id === id; }) || null;
  }

  function restoreBaseline(id) {
    const baseline = baselines.find(function (b) { return b.id === id; });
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
    baselines = baselines.filter(function (b) { return b.id !== id; });
    forgetBaseline(id);
    emit('baselines');
  }

  function exportBaseline(id) {
    const baseline = baselines.find(function (b) { return b.id === id; });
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
    toggleChecked: toggleChecked,
    setChecked: setChecked,
    clearChecked: clearChecked,
    toggleCollapse: toggleCollapse,
    setInspector: setInspector,
    setMatrix: setMatrix,
    setUser: setUser,
    setTheme: setTheme,
    persistNow: persistNow,
    listBaselines: listBaselines,
    createBaseline: createBaseline,
    updateBaseline: updateBaseline,
    getBaseline: getBaseline,
    restoreBaseline: restoreBaseline,
    deleteBaseline: deleteBaseline,
    exportBaseline: exportBaseline
  };
})();
