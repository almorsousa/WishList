/* WishList — inspector tabs, matrix, dashboard, baselines, activity. */
(function () {
  'use strict';
  const RM = window.RM;
  const UI = RM.UI;
  const Store = RM.Store;
  const state = Store.state;
  const esc = RM.escapeHtml;
  const V = (UI.views = UI.views || {});

  /* ===================================================================== */
  /* Links tab                                                             */
  /* ===================================================================== */

  V.linksTab = function (sel, ref) {
    const project = UI.project();
    const obj = sel.obj;
    const types = Object.keys(project.traceability || {});
    Object.keys(obj.links || {}).forEach(function (t) { if (types.indexOf(t) === -1) types.push(t); });

    const outgoing = types.map(function (type) {
      const cfg = RM.linkTypeConfig(project, type);
      const links = RM.getLinks(obj, type);
      const items = links.map(function (link) {
        const info = RM.linkTargetInfo(project, link);
        const suspect = info.found && RM.isSuspect(link, info.found.obj);
        return '<div class="link-item">' +
          '<button class="link-item-main" data-action="link-open" data-target="' + esc(info.id) + '">' +
          '<span class="id-chip">' + esc(info.id) + '</span>' +
          '<span class="link-item-title">' + esc(info.title || '(missing)') + '</span></button>' +
          (suspect ? '<span class="badge suspect">suspect</span>' : '') +
          (suspect ? '<button class="mini-btn warn" data-action="clear-suspect" data-source="' + esc(ref) + '" data-type="' + esc(type) + '" data-target="' + esc(info.id) + '">Clear</button>' : '') +
          '<button class="mini-icon" data-action="link-remove" data-type="' + esc(type) + '" data-target="' + esc(info.id) + '" title="Remove link">×</button>' +
          '</div>';
      }).join('');
      return '<div class="link-group">' +
        '<div class="link-group-head"><div><span class="link-type-name">' + esc(cfg.name) + '</span>' +
        '<span class="link-type-dir">' + esc(cfg.source) + ' → ' + esc(cfg.target) + '</span></div>' +
        '<button class="mini-btn" data-action="link-add" data-type="' + esc(type) + '">+ Add</button></div>' +
        (items || '<p class="link-empty">No ' + esc(cfg.name.toLowerCase()) + ' links yet.</p>') +
        '</div>';
    }).join('');

    const incoming = RM.incomingLinks(project, ref);
    const groups = {};
    incoming.forEach(function (entry) {
      if (!groups[entry.type]) groups[entry.type] = [];
      groups[entry.type].push(entry);
    });
    const incomingHtml = Object.keys(groups).map(function (type) {
      const cfg = RM.linkTypeConfig(project, type);
      const items = groups[type].map(function (entry) {
        const sourceRef = entry.sourceDoc.id + '-' + entry.sourceObj.id;
        const suspect = RM.isSuspect(entry.link, obj);
        return '<div class="link-item">' +
          '<button class="link-item-main" data-action="link-open" data-target="' + esc(sourceRef) + '">' +
          '<span class="id-chip">' + esc(sourceRef) + '</span>' +
          '<span class="link-item-title">' + esc(RM.objectTitle(entry.sourceObj)) + '</span></button>' +
          (suspect ? '<span class="badge suspect">suspect</span>' : '') +
          (suspect ? '<button class="mini-btn warn" data-action="clear-suspect" data-source="' + esc(sourceRef) + '" data-type="' + esc(type) + '" data-target="' + esc(ref) + '">Clear</button>' : '') +
          '</div>';
      }).join('');
      return '<div class="link-group">' +
        '<div class="link-group-head"><div><span class="link-type-name">' + esc(cfg.target) + '</span>' +
        '<span class="link-type-dir">incoming · ' + esc(cfg.name) + '</span></div></div>' + items + '</div>';
    }).join('');

    return '<div class="inspector-body-inner">' +
      '<div class="tab-section-head"><div><h4>Outgoing links</h4><p class="muted small">Links from this object to other project artifacts.</p></div></div>' +
      outgoing +
      '<div class="tab-section-head spaced"><div><h4>Incoming links</h4><p class="muted small">Links from other objects pointing at this one.</p></div></div>' +
      (incomingHtml || '<p class="link-empty">No incoming links.</p>') +
      '<p class="link-tip">' + UI.icon('info') + ' Tip: edit links from the traceability matrix or click a link to navigate.</p>' +
      '</div>';
  };

  /* ===================================================================== */
  /* Files tab                                                             */
  /* ===================================================================== */

  V.filesTab = function (sel, ref) {
    const project = UI.project();
    const ids = sel.obj.attachments || [];
    const items = ids.map(function (id) {
      const att = project.attachments[id];
      if (!att) return '';
      const data = att.data || '';
      const isImage = RM.isImageDataUrl(data);
      const size = Math.round((data.length * 3) / 4);
      return '<div class="attachment-card">' +
        '<button class="attachment-thumb-btn" data-action="attachment-preview" data-id="' + esc(id) + '" title="Preview ' + esc(id) + '" aria-label="Preview ' + esc(id) + '">' +
        (isImage ? '<img class="attachment-thumb" src="' + esc(data) + '" alt="' + esc(id) + '">' : '<span class="attachment-file">' + UI.icon('doc') + '</span>') +
        '</button>' +
        '<div class="attachment-info"><div class="attachment-name" title="' + esc(id) + '">' + esc(id) + '</div>' +
        '<div class="muted small">' + (isImage ? 'Image' : 'File') + ' · ' + RM.byteSize(size) + '</div></div>' +
        '<button class="mini-btn" data-action="attachment-preview" data-id="' + esc(id) + '">Preview</button>' +
        '<button class="mini-icon" data-action="attachment-remove" data-id="' + esc(id) + '" title="Remove attachment" aria-label="Remove attachment">×</button>' +
        '</div>';
    }).join('');

    return '<div class="inspector-body-inner files-dropzone" data-ref="' + esc(ref) + '">' +
      '<div class="tab-section-head"><div><h4>Attachments</h4><p class="muted small">Images, PDFs and other files referenced by this object. Drop files anywhere here to attach them.</p></div>' +
      '<button class="mini-btn" data-action="attachment-add">' + UI.icon('plus') + ' Add files</button></div>' +
      '<div class="files-drop-hint">' + UI.icon('paperclip') + '<span>Drop files to attach to ' + esc(ref) + '</span></div>' +
      (items || '<div class="empty-inline">' + UI.icon('paperclip') + '<p>No attachments yet. Drop files here or use Add files.</p></div>') +
      '<p class="link-tip">' + UI.icon('info') + ' Attachments are stored inside the project (Base64 in <code>.reqw</code>, separate files in project folders).</p>' +
      '</div>';
  };

  /* ===================================================================== */
  /* Discussion tab                                                        */
  /* ===================================================================== */

  V.discussionTab = function (sel, ref) {
    const all = (sel.obj.discussion || []).slice().sort(function (a, b) {
      return String(a.date || '').localeCompare(String(b.date || ''));
    });
    const openCount = all.filter(function (c) { return !c.resolved; }).length;
    const comments = UI.discussionShowResolved ? all : all.filter(function (c) { return !c.resolved; });
    const list = comments.map(function (c) {
      const author = c.author || { name: 'Unknown' };
      return '<div class="comment' + (c.resolved ? ' resolved' : '') + '">' +
        '<div class="comment-head"><span class="avatar-sm">' + esc(RM.initials(author.name)) + '</span>' +
        '<strong>' + esc(author.name) + '</strong><span class="muted small">' + esc(RM.formatDateTime(c.date)) + '</span>' +
        (c.resolved ? '<span class="badge tone-green">Resolved</span>' : '') + '</div>' +
        '<div class="comment-text">' + esc(c.comment).replace(/\n/g, '<br>') + '</div>' +
        '<div class="comment-actions">' +
        '<button class="mini-btn" data-action="comment-resolve" data-guid="' + esc(c.guid) + '">' + (c.resolved ? 'Reopen' : 'Resolve') + '</button>' +
        '<button class="mini-btn danger" data-action="comment-delete" data-guid="' + esc(c.guid) + '">Delete</button>' +
        '</div></div>';
    }).join('');

    return '<div class="inspector-body-inner">' +
      '<div class="tab-section-head"><div><h4>Discussion</h4><p class="muted small">' + openCount + ' open · ' + (all.length - openCount) + ' resolved. Review comments are stored with the object and travel with the project.</p></div></div>' +
      (all.length ? '<label class="check-row comment-filter"><input type="checkbox" id="discussion-show-resolved"' + (UI.discussionShowResolved ? ' checked' : '') + '> <span>Show resolved comments</span></label>' : '') +
      (list || '<div class="empty-inline">' + UI.icon('comment') + '<p>' + (all.length ? 'No open comments.' : 'No comments yet. Start the review.') + '</p></div>') +
      '<div class="comment-new"><textarea id="comment-input" rows="3" placeholder="Write a review comment…"></textarea>' +
      '<button class="btn btn-primary" data-action="comment-add">' + UI.icon('comment') + 'Add comment</button></div>' +
      '</div>';
  };

  /* ===================================================================== */
  /* History tab                                                           */
  /* ===================================================================== */

  V.historyTab = function (sel, ref) {
    const history = (sel.obj.history || []).slice().reverse();
    const enabled = RM.historyEnabled(state.project);
    const items = history.map(function (h) {
      const user = h.changedBy || { name: 'Unknown' };
      return '<div class="history-item">' +
        '<span class="history-dot"></span>' +
        '<div class="history-main"><div class="history-summary">' + esc(RM.historySummary(h)) + '</div>' +
        '<div class="history-meta">' + esc(user.name) + ' · ' + esc(RM.formatDateTime(h.changedOn)) + '</div></div>' +
        '</div>';
    }).join('');

    return '<div class="inspector-body-inner">' +
      '<div class="tab-section-head"><div><h4>Change history</h4><p class="muted small">' +
      (enabled ? 'Every edit is recorded with author and timestamp.' : 'History recording is disabled in project settings.') + '</p></div>' +
      (Store.listBaselines().length ? '<button class="mini-btn" data-action="compare-object-baseline" data-ref="' + esc(ref) + '">Compare with baseline</button>' : '') +
      '</div>' +
      (items || '<div class="empty-inline">' + UI.icon('clock') + '<p>No history recorded yet.</p></div>') +
      '<p class="link-tip">' + UI.icon('info') + ' Baselines capture the full project at a point in time. Git captures the history of the JSON files.</p>' +
      '</div>';
  };

  /* ===================================================================== */
  /* Traceability matrix                                                   */
  /* ===================================================================== */

  V.matrix = function () {
    const project = UI.project();
    const data = RM.matrixData(project, state.matrix);
    const sourceDoc = data.sourceDoc;
    const targetDoc = data.targetDoc;

    if (!sourceDoc || !targetDoc) {
      UI.els.view.innerHTML = '<div class="empty-state"><div class="empty-icon">' + UI.icon('matrix') + '</div><h2>Not enough documents</h2><p>Create at least two documents to build a traceability matrix.</p></div>';
      return;
    }

    if (!data.totalSource || !data.totalTarget) {
      UI.els.view.innerHTML = '<div class="empty-state"><div class="empty-icon">' + UI.icon('matrix') + '</div><h2>No requirements to compare</h2><p>The selected documents need requirement objects (not only sections).</p></div>';
      return;
    }

    const cfg = RM.linkTypeConfig(project, data.type);
    const sourceObjs = data.sourceObjs;
    const targetObjs = data.targetObjs;
    const filtered = !!(state.matrix.query || state.matrix.unlinkedOnly);
    const summary =
      '<div class="matrix-summary"><div><span class="matrix-kicker">' + esc(cfg.name) + '</span>' +
      '<h2>' + esc(sourceDoc.name) + ' <span class="muted">→</span> ' + esc(targetDoc.name) + '</h2>' +
      '<p class="muted">Click a cell to create or remove a link. Changes are recorded in object history.' +
      (filtered ? ' Filter is active.' : '') + '</p></div>' +
      '<div class="matrix-metric"><b>' + data.linked + '</b><span>of ' + sourceObjs.length + ' linked</span><em>' + data.pct + '%</em></div></div>';

    if (!sourceObjs.length || !targetObjs.length) {
      const emptyText = state.matrix.unlinkedOnly && !state.matrix.query
        ? 'All source requirements are already linked to the target document.'
        : 'No requirements match the matrix filter.';
      UI.els.view.innerHTML =
        '<div class="matrix-view">' + summary +
        '<div class="empty-state small"><div class="empty-icon">' + UI.icon('search') + '</div>' +
        '<h2>No matching requirements</h2><p>' + esc(emptyText) + '</p>' +
        '<button class="btn btn-secondary" data-action="matrix-clear-filter">Clear matrix filter</button></div></div>';
      return;
    }

    const header = '<thead><tr><th class="matrix-corner"><span>' + esc(sourceDoc.id) + ' ↓ / ' + esc(targetDoc.id) + ' →</span></th>' +
      targetObjs.map(function (obj) {
        return '<th class="matrix-col" title="' + esc(RM.objectTitle(obj)) + '"><span class="matrix-col-label">' + esc(targetDoc.id) + '-' + obj.id + '</span></th>';
      }).join('') + '</tr></thead>';

    const rows = sourceObjs.map(function (obj) {
      const sourceRef = sourceDoc.id + '-' + obj.id;
      const cells = targetObjs.map(function (target) {
        const targetRef = targetDoc.id + '-' + target.id;
        const on = RM.hasLink(obj, data.type, targetRef);
        return '<td class="matrix-cell-wrap"><button class="matrix-cell' + (on ? ' on' : '') + '" data-action="matrix-toggle" data-source="' + sourceRef + '" data-target="' + targetRef + '" title="' +
          esc(sourceRef + ' ' + cfg.name + ' ' + targetRef) + '" aria-label="' + esc(sourceRef + ' ' + cfg.name + ' ' + targetRef) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + (on ? '<span></span>' : '') + '</button></td>';
      }).join('');
      return '<tr><th class="matrix-row"><button class="matrix-row-btn" data-action="link-open" data-target="' + sourceRef + '">' +
        '<span class="id-chip">' + sourceRef + '</span><span class="matrix-row-title">' + esc(RM.objectTitle(obj)) + '</span></button></th>' + cells + '</tr>';
    }).join('');

    UI.els.view.innerHTML =
      '<div class="matrix-view">' + summary +
      '<div class="table-wrap matrix-wrap"><table class="matrix-table">' + header + '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="matrix-foot">' + UI.icon('info') + ' Showing ' + sourceObjs.length + ' of ' + data.totalSource + ' source objects and ' +
      targetObjs.length + ' of ' + data.totalTarget + ' target objects.' +
      (state.matrix.unlinkedOnly ? ' Unlinked sources only.' : '') +
      ' Links are stored on the source object.</p>' +
      '</div>';
  };

  /* ===================================================================== */
  /* Dashboard                                                             */
  /* ===================================================================== */

  V.dashboard = function () {
    const project = UI.project();
    const stats = RM.projectStats(project);
    const docs = project.documents;
    const findings = RM.analysisFindings(project);

    const cards = [
      ['Documents', stats.documents, 'doc'],
      ['Requirements', stats.requirements, 'doc'],
      ['Traceability links', stats.links, 'link'],
      ['Suspect links', stats.suspect, 'alert'],
      ['Open risks', stats.openRisks, 'alert']
    ].map(function (c) {
      return '<div class="dash-card"><div class="dash-card-icon">' + UI.icon(c[2]) + '</div>' +
        '<div><div class="dash-num">' + c[1] + '</div><div class="dash-label">' + c[0] + '</div></div></div>';
    }).join('');

    const coverage = docs.map(function (doc) {
      const cov = RM.coverage(project, doc.id);
      const s = RM.docStats(doc);
      return '<div class="coverage-card">' +
        '<div class="coverage-head"><div><h3>' + esc(doc.name) + '</h3><span class="muted small">' + esc(doc.id) + ' · ' + s.requirements + ' requirements</span></div>' +
        '<span class="id-chip">' + esc(doc.id) + '</span></div>' +
        progress('Has links', cov.pctLinked, cov.linked, cov.total, { kind: 'unlinked', doc: doc.id, hint: 'Show requirements without outgoing links' }) +
        progress('Satisfied', cov.pctSatisfied, cov.satisfied, cov.total, { kind: 'uncovered', doc: doc.id, hint: 'Show requirements without a satisfy link' }) +
        progress('Verified', cov.pctVerified, cov.verified, cov.total, { kind: 'unverified', doc: doc.id, hint: 'Show requirements without a verifying test link' }) +
        statusBar(doc) +
        '</div>';
    }).join('');

    const events = RM.recentActivity(project, 8);
    const recent = events.map(activityRow).join('');
    const suspects = RM.suspectEntries(project);
    const impactGroups = RM.suspectImpact(project);
    const suspectRows = suspects.slice(0, 40).map(function (s) {
      return '<div class="activity-item">' + UI.icon('alert') +
        '<div class="activity-main"><div class="activity-line"><button class="ref-link" data-action="link-open" data-target="' + esc(s.sourceRef) + '">' + esc(s.sourceRef) + '</button> ' +
        esc(RM.linkTypeConfig(project, s.type).name) + ' → <button class="ref-link" data-action="link-open" data-target="' + esc(s.targetRef) + '">' + esc(s.targetRef) + '</button></div>' +
        '<div class="activity-meta">' + esc(RM.truncate(s.sourceTitle, 70)) + ' → ' + esc(RM.truncate(s.targetTitle, 70)) + '</div></div>' +
        '<button class="mini-btn warn" data-action="clear-suspect" data-source="' + esc(s.sourceRef) + '" data-type="' + esc(s.type) + '" data-target="' + esc(s.targetRef) + '">Clear</button></div>';
    }).join('');
    const suspectPanel = '<div class="dash-panel dash-suspect"><div class="panel-head"><div><h2>Suspect links</h2><span class="muted small">' +
      (suspects.length ? suspects.length + ' to review across ' + impactGroups.length + ' changed target' + (impactGroups.length === 1 ? '' : 's') : 'none to review') + '</span></div>' +
      (suspects.length ? '<button class="mini-btn" data-action="suspect-impact">' + UI.icon('alert') + ' Analyze impact</button>' : '') + '</div>' +
      (suspectRows || '<p class="muted">Every link points at an unchanged target.</p>') +
      (suspects.length > 40 ? '<p class="muted small">Showing 40 of ' + suspects.length + '.</p>' : '') + '</div>';

    function analysisCard(label, count, hint, kind) {
      return '<button class="analysis-card' + (count ? ' has-findings' : '') + '" data-action="drilldown" data-kind="' + kind + '" title="' + esc(hint) + '">' +
        '<span class="analysis-num">' + count + '</span><span class="analysis-label">' + esc(label) + '</span>' +
        '<span class="analysis-hint">' + esc(hint) + '</span></button>';
    }
    const analysisPanel = '<div class="dash-panel dash-analysis"><div class="panel-head"><div><h2>Analysis</h2>' +
      '<span class="muted small">Click a finding to see the affected requirements</span></div></div>' +
      '<div class="analysis-cards">' +
      analysisCard('Coverage gaps', findings.uncovered.length, 'Requirements without a satisfy link', 'uncovered') +
      analysisCard('Orphan requirements', findings.orphans.length, 'Requirements with no incoming links', 'orphans') +
      analysisCard('Unverified requirements', findings.unverified.length, 'Requirements with no verifying test link', 'unverified') +
      analysisCard('Unlinked requirements', findings.unlinked.length, 'Requirements with no outgoing links', 'unlinked') +
      '</div></div>';

    UI.els.view.innerHTML =
      '<div class="dashboard-view">' +
      '<div class="dash-hero"><div><span class="matrix-kicker">Project overview</span><h2>' + esc(project.id) + '</h2>' +
      '<p>' + esc(project.description || '') + '</p></div>' +
      '<div class="dash-hero-meta"><span>' + esc(docs.length) + ' documents</span><span>' + esc(stats.objects) + ' objects</span><span>' + esc(stats.attachments) + ' attachments</span></div></div>' +
      '<div class="dash-cards">' + cards + '</div>' +
      suspectPanel +
      analysisPanel +
      '<div class="dash-grid"><div class="dash-panel"><div class="panel-head"><h2>Requirements coverage</h2><span class="muted small">Across all documents</span></div>' +
      '<div class="coverage-grid">' + coverage + '</div></div>' +
      '<div class="dash-panel"><div class="panel-head"><h2>Recent activity</h2><button class="mini-btn" data-action="view-activity">View all</button></div>' +
      '<div class="activity-list">' + (recent || '<p class="muted">No activity yet.</p>') + '</div></div></div>' +
      '</div>';
  };

  function progress(label, pct, value, total, opts) {
    const o = opts || {};
    if (!o.kind) {
      return '<div class="progress-row"><span class="progress-label">' + label + '</span>' +
        '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
        '<span class="progress-value">' + value + '/' + total + ' · ' + pct + '%</span></div>';
    }
    return '<button type="button" class="progress-row is-clickable" data-action="drilldown" data-kind="' + o.kind + '"' +
      (o.doc ? ' data-doc="' + esc(o.doc) + '"' : '') + ' title="' + esc(o.hint || 'Show findings') + '">' +
      '<span class="progress-label">' + label + '</span>' +
      '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
      '<span class="progress-value">' + value + '/' + total + ' · ' + pct + '%</span></button>';
  }

  function statusBar(doc) {
    const dist = RM.statusDistribution(doc);
    const total = dist.reduce(function (n, d) { return n + d.count; }, 0);
    if (!total) return '<p class="muted small status-empty">No status values recorded.</p>';
    const segments = dist.filter(function (d) { return d.count; }).map(function (d) {
      return '<span class="status-seg tone-' + d.tone + '" style="width:' + (d.count / total * 100).toFixed(2) + '%" title="' + esc(d.label) + ': ' + d.count + '"></span>';
    }).join('');
    const legend = dist.filter(function (d) { return d.count; }).map(function (d) {
      return '<span class="legend-item"><span class="legend-dot tone-' + d.tone + '"></span>' + esc(d.label) + ' <b>' + d.count + '</b></span>';
    }).join('');
    return '<div class="status-bar">' + segments + '</div><div class="status-legend">' + legend + '</div>';
  }

  /* ===================================================================== */
  /* Baselines                                                             */
  /* ===================================================================== */

  V.baselines = function () {
    const list = Store.listBaselines();
    const items = list.map(function (b) {
      const stats = RM.projectStats(b.project);
      const notes = b.notes && String(b.notes).trim() ? '<p class="baseline-notes">' + esc(b.notes) + '</p>' : '';
      return '<div class="baseline-card">' +
        '<div class="baseline-main"><div class="baseline-title">' + UI.icon('baseline') + '<h3>' + esc(b.name) + '</h3></div>' +
        '<p class="muted small">' + esc(RM.formatDateTime(b.createdOn)) + ' · ' + esc((b.createdBy && b.createdBy.name) || 'Unknown') + '</p>' +
        notes +
        '<div class="baseline-stats"><span>' + stats.documents + ' documents</span><span>' + stats.objects + ' objects</span><span>' + stats.links + ' links</span></div></div>' +
        '<div class="baseline-actions">' +
        '<button class="btn btn-secondary" data-action="baseline-diff" data-id="' + esc(b.id) + '">' + UI.icon('matrix') + 'Compare</button>' +
        '<button class="btn btn-secondary" data-action="baseline-restore" data-id="' + esc(b.id) + '">' + UI.icon('undo') + 'Restore</button>' +
        '<button class="btn btn-ghost" data-action="baseline-edit-notes" data-id="' + esc(b.id) + '">Notes</button>' +
        '<button class="btn btn-ghost" data-action="baseline-export" data-id="' + esc(b.id) + '">' + UI.icon('download') + 'Export .reqw</button>' +
        '<button class="icon-btn danger" data-action="baseline-delete" data-id="' + esc(b.id) + '" title="Delete baseline" aria-label="Delete baseline">' + UI.icon('trash') + '</button>' +
        '</div></div>';
    }).join('');

    UI.els.view.innerHTML =
      '<div class="baselines-view">' +
      '<div class="baseline-intro"><div><h2>Project baselines</h2><p class="muted">Immutable snapshots of the whole project, stored locally. Restoring a baseline is undoable. For team baselines, save a project folder and tag the commit in Git.</p></div>' +
      '<button class="btn btn-primary" data-action="baseline-create">' + UI.icon('plus') + 'New baseline</button></div>' +
      (items || '<div class="empty-state small"><div class="empty-icon">' + UI.icon('baseline') + '</div><h2>No baselines yet</h2><p>Create a snapshot before a review or release.</p><button class="btn btn-primary" data-action="baseline-create">New baseline</button></div>') +
      '<div class="baseline-note">' + UI.icon('git') + '<div><strong>Git-native alternative</strong><p>Save the project as a folder, commit it, and create an annotated tag: <code>git tag -a v1.0 -m "Requirements baseline v1.0"</code>.</p></div></div>' +
      '</div>';
  };

  /* ===================================================================== */
  /* Activity                                                              */
  /* ===================================================================== */

  V.activity = function () {
    const events = RM.recentActivity(UI.project(), 300);
    const items = events.map(activityRow).join('');
    UI.els.view.innerHTML =
      '<div class="activity-view"><div class="activity-head"><div><h2>Project activity</h2><p class="muted">' + events.length + ' recorded events from object history and discussions.</p></div></div>' +
      '<div class="activity-list large">' + (items || '<div class="empty-inline">' + UI.icon('clock') + '<p>No activity recorded yet.</p></div>') + '</div></div>';
  };

  function activityRow(e) {
    const ref = e.doc.id + '-' + e.obj.id;
    const user = e.user || { name: 'Unknown' };
    const summary = e.kind === 'comment'
      ? 'commented: ' + RM.truncate(e.comment.comment, 90)
      : RM.historySummary(e.change);
    const iconName = e.kind === 'comment' ? 'comment' : 'clock';
    return '<div class="activity-item">' +
      '<span class="activity-icon">' + UI.icon(iconName) + '</span>' +
      '<div class="activity-main"><div class="activity-line"><strong>' + esc(user.name) + '</strong> ' + esc(summary) + ' ' +
      '<button class="ref-link" data-action="link-open" data-target="' + ref + '">' + ref + '</button></div>' +
      '<div class="activity-meta">' + esc(e.doc.name) + ' · ' + esc(RM.formatDateTime(e.date)) + '</div></div></div>';
  }
})();
