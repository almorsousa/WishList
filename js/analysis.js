/* WishList — pure analysis helpers: search/replace, diff, impact, findings, matrix data. */
(function () {
  'use strict';
  const RM = (window.RM = window.RM || {});

  /* ---------------- saved document views ---------------- */

  RM.docViews = function (doc) {
    return doc && doc.views && typeof doc.views === 'object' && !Array.isArray(doc.views) ? doc.views : {};
  };

  RM.savedViewMeta = function (doc, name) {
    const views = RM.docViews(doc);
    const view = views[name];
    if (!view || typeof view !== 'object') return null;
    return view.wishlist && typeof view.wishlist === 'object' ? view.wishlist : null;
  };

  RM.defaultSavedView = function (doc) {
    const views = RM.docViews(doc);
    const names = Object.keys(views);
    for (let i = 0; i < names.length; i += 1) {
      const view = views[names[i]];
      if (view && view.default && view.wishlist && typeof view.wishlist === 'object') {
        return { name: names[i], meta: view.wishlist };
      }
    }
    return null;
  };

  RM.matchSavedView = function (doc, filters) {
    const views = RM.docViews(doc);
    const names = Object.keys(views).sort();
    for (let i = 0; i < names.length; i += 1) {
      const meta = views[names[i]] && views[names[i]].wishlist;
      if (!meta) continue;
      if ((meta.search || '') === (filters.search || '') &&
          (meta.status || '') === (filters.status || '') &&
          !!meta.missingOnly === !!filters.missingOnly) {
        return names[i];
      }
    }
    return '';
  };

  /* ---------------- plain-text and HTML search/replace ---------------- */

  RM.countTextOccurrences = function (text, query, caseSensitive) {
    if (!query) return 0;
    const re = new RegExp(RM.escapeRegExp(query), caseSensitive ? 'g' : 'gi');
    const matches = String(text == null ? '' : text).match(re);
    return matches ? matches.length : 0;
  };

  RM.replaceText = function (value, find, replacement, opts) {
    const source = String(value == null ? '' : value);
    if (!find) return { value: source, count: 0 };
    const o = opts || {};
    const re = new RegExp(RM.escapeRegExp(find), o.caseSensitive ? 'g' : 'gi');
    let count = 0;
    const out = source.replace(re, function () {
      count += 1;
      return replacement == null ? '' : String(replacement);
    });
    return { value: out, count: count };
  };

  RM.replaceHtmlText = function (html, find, replacement, opts) {
    const source = String(html == null ? '' : html);
    if (!find) return { value: source, count: 0 };
    if (source.indexOf('<') === -1 && source.indexOf('&') === -1) {
      return RM.replaceText(source, find, replacement, opts);
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = source;
    let count = 0;
    const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let node;
    while ((node = walker.nextNode())) nodes.push(node);
    nodes.forEach(function (textNode) {
      const result = RM.replaceText(textNode.nodeValue, find, replacement, opts);
      if (result.count) {
        textNode.nodeValue = result.value;
        count += result.count;
      }
    });
    return { value: tpl.innerHTML, count: count };
  };

  RM.matchSnippet = function (text, query, caseSensitive, max) {
    const plain = String(text == null ? '' : text);
    const limit = max || 110;
    if (!query) return RM.truncate(plain, limit);
    const hay = caseSensitive ? plain : plain.toLowerCase();
    const needle = caseSensitive ? query : query.toLowerCase();
    const index = hay.indexOf(needle);
    if (index === -1) return RM.truncate(plain, limit);
    const radius = Math.max(16, Math.floor((limit - needle.length) / 2));
    const start = Math.max(0, index - radius);
    const end = Math.min(plain.length, index + needle.length + radius);
    return (start > 0 ? '…' : '') + plain.slice(start, end).trim() + (end < plain.length ? '…' : '');
  };

  RM.highlightQuery = function (text, query, caseSensitive) {
    const plain = String(text == null ? '' : text);
    if (!query) return RM.escapeHtml(plain);
    const re = new RegExp(RM.escapeRegExp(query), caseSensitive ? 'g' : 'gi');
    let html = '';
    let last = 0;
    let match;
    while ((match = re.exec(plain))) {
      html += RM.escapeHtml(plain.slice(last, match.index));
      html += '<mark>' + RM.escapeHtml(match[0]) + '</mark>';
      last = match.index + match[0].length;
      if (match[0].length === 0) re.lastIndex += 1;
    }
    html += RM.escapeHtml(plain.slice(last));
    return html;
  };

  function searchableAttrDefs(doc) {
    return RM.docAttrDefs(doc).filter(function (def) {
      return def.type === 'string' || def.type === 'xhtml';
    });
  }

  RM.searchProject = function (project, opts) {
    const o = opts || {};
    const query = String(o.query || '').trim();
    if (!query) return [];
    const fields = Object.assign({ heading: true, text: true, attrs: true }, o.fields || {});
    const docs = o.scopeDocId ? [RM.getDoc(project, o.scopeDocId)].filter(Boolean) : (project.documents || []);
    const matches = [];
    docs.forEach(function (doc) {
      const dead = RM.deletedKeys(doc);
      RM.walkDoc(doc, function (obj) {
        if (dead.has(doc.id + ':' + obj.id)) return;
        const ref = doc.id + '-' + obj.id;
        function push(field, label, sourceText, isHtml) {
          const count = isHtml
            ? RM.countTextOccurrences(RM.stripHtml(sourceText), query, o.caseSensitive)
            : RM.countTextOccurrences(sourceText, query, o.caseSensitive);
          if (!count) return;
          const plain = isHtml ? RM.stripHtml(sourceText) : String(sourceText || '');
          matches.push({
            docId: doc.id,
            docName: doc.name,
            ref: ref,
            objectId: obj.id,
            title: RM.objectTitle(obj),
            field: field,
            fieldLabel: label,
            count: count,
            isHtml: !!isHtml,
            snippet: RM.matchSnippet(plain, query, o.caseSensitive, 130)
          });
        }
        if (fields.heading && obj.heading) push('heading', 'Heading', obj.heading, false);
        if (fields.text && obj.text) push('text', 'Description', obj.text, true);
        if (fields.attrs) {
          searchableAttrDefs(doc).forEach(function (def) {
            const val = obj[def.id];
            if (val == null || val === '') return;
            if (def.type === 'xhtml') push('attr:' + def.id, def.name || def.id, val, true);
            else push('attr:' + def.id, def.name || def.id, val, false);
          });
        }
      });
    });
    return matches;
  };

  RM.replaceInProject = function (project, opts) {
    const o = opts || {};
    const query = String(o.query || '').trim();
    if (!query) return { count: 0, objects: 0, docs: [] };
    const fields = Object.assign({ heading: true, text: true, attrs: true }, o.fields || {});
    const replacement = o.replacement == null ? '' : String(o.replacement);
    const user = o.user || RM.DEFAULT_USER;
    const docs = o.scopeDocId ? [RM.getDoc(project, o.scopeDocId)].filter(Boolean) : (project.documents || []);
    let total = 0;
    let objectsChanged = 0;
    const changedDocs = [];
    docs.forEach(function (doc) {
      const dead = RM.deletedKeys(doc);
      let docChanged = false;
      RM.walkDoc(doc, function (obj) {
        if (dead.has(doc.id + ':' + obj.id)) return;
        const ref = doc.id + '-' + obj.id;
        const changed = {};
        let count = 0;
        if (fields.heading && obj.heading) {
          const res = RM.replaceText(obj.heading, query, replacement, o);
          if (res.count) { changed.heading = { old: obj.heading, new: res.value }; obj.heading = res.value; count += res.count; }
        }
        if (fields.text && obj.text) {
          const res = RM.replaceHtmlText(obj.text, query, replacement, o);
          if (res.count) {
            const clean = RM.sanitizeHtml(res.value);
            changed.text = { old: RM.truncate(RM.stripHtml(obj.text), 140), new: RM.truncate(RM.stripHtml(clean), 140) };
            obj.text = clean;
            count += res.count;
          }
        }
        if (fields.attrs) {
          searchableAttrDefs(doc).forEach(function (def) {
            const val = obj[def.id];
            if (val == null || val === '') return;
            let res;
            if (def.type === 'xhtml') {
              res = RM.replaceHtmlText(val, query, replacement, o);
              if (res.count) res.value = RM.sanitizeHtml(res.value);
            } else {
              res = RM.replaceText(val, query, replacement, o);
            }
            if (res.count) {
              changed[def.id] = { old: RM.attrLabel(def, val), new: RM.attrLabel(def, res.value) };
              obj[def.id] = res.value;
              count += res.count;
            }
          });
        }
        if (count) {
          total += count;
          objectsChanged += 1;
          docChanged = true;
          RM.flagIncomingSuspect(project, ref);
          RM.pushHistory(project, obj, user, { attributesChanged: changed });
        }
      });
      if (docChanged) {
        RM.touchDoc(doc, user);
        changedDocs.push(doc.id);
      }
    });
    return { count: total, objects: objectsChanged, docs: changedDocs };
  };

  /* ---------------- baseline / project diff ---------------- */

  const IGNORED_DIFF_KEYS = new Set([
    'id', 'guid', 'heading', 'text', 'children', 'links', 'attachments',
    'history', 'discussion', 'origin', 'helpRef', 'deleted'
  ]);

  function objectMap(project) {
    const map = new Map();
    (project.documents || []).forEach(function (doc) {
      RM.walkDoc(doc, function (obj) {
        const ref = doc.id + '-' + obj.id;
        if (!map.has(ref)) map.set(ref, { doc: doc, obj: obj, ref: ref });
      });
    });
    return map;
  }

  function linkSummary(obj) {
    if (!obj.links) return '';
    return Object.keys(obj.links).sort().map(function (type) {
      const targets = (obj.links[type] || []).map(RM.linkTargetId).filter(Boolean).slice().sort();
      return type + ': ' + targets.join(', ');
    }).join('; ');
  }

  function attrDisplayValue(doc, attrId, value) {
    const def = doc && doc.attributes && doc.attributes[attrId];
    if (def) return RM.attrLabel(def, value);
    if (value == null) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  function diffObject(docBase, a, docCur, b) {
    const changes = [];
    if ((a.heading || '') !== (b.heading || '')) {
      changes.push({ field: 'heading', label: 'Heading', old: a.heading || '', new: b.heading || '' });
    }
    if ((a.text || '') !== (b.text || '')) {
      changes.push({
        field: 'text',
        label: 'Description',
        old: RM.truncate(RM.stripHtml(a.text || ''), 260),
        new: RM.truncate(RM.stripHtml(b.text || ''), 260)
      });
    }
    if (!!a.deleted !== !!b.deleted) {
      changes.push({ field: 'deleted', label: 'Deleted', old: a.deleted ? 'Yes' : 'No', new: b.deleted ? 'Yes' : 'No' });
    }
    const keys = {};
    Object.keys(a).forEach(function (k) { if (!IGNORED_DIFF_KEYS.has(k)) keys[k] = true; });
    Object.keys(b).forEach(function (k) { if (!IGNORED_DIFF_KEYS.has(k)) keys[k] = true; });
    Object.keys(docBase.attributes || {}).forEach(function (k) { if (!IGNORED_DIFF_KEYS.has(k)) keys[k] = true; });
    Object.keys(docCur.attributes || {}).forEach(function (k) { if (!IGNORED_DIFF_KEYS.has(k)) keys[k] = true; });
    Object.keys(keys).sort().forEach(function (k) {
      if (JSON.stringify(a[k]) === JSON.stringify(b[k])) return;
      changes.push({
        field: k,
        label: (docCur.attributes[k] && docCur.attributes[k].name) || (docBase.attributes[k] && docBase.attributes[k].name) || k,
        old: attrDisplayValue(docBase, k, a[k]),
        new: attrDisplayValue(docCur, k, b[k])
      });
    });
    const linksA = linkSummary(a);
    const linksB = linkSummary(b);
    if (linksA !== linksB) {
      changes.push({ field: 'links', label: 'Links', old: linksA, new: linksB });
    }
    const attA = (a.attachments || []).slice().sort().join(', ');
    const attB = (b.attachments || []).slice().sort().join(', ');
    if (attA !== attB) changes.push({ field: 'attachments', label: 'Attachments', old: attA, new: attB });
    const commentsA = (a.discussion || []).length;
    const commentsB = (b.discussion || []).length;
    const resolvedA = (a.discussion || []).filter(function (c) { return c.resolved; }).length;
    const resolvedB = (b.discussion || []).filter(function (c) { return c.resolved; }).length;
    if (commentsA !== commentsB || resolvedA !== resolvedB || JSON.stringify(a.discussion || []) !== JSON.stringify(b.discussion || [])) {
      changes.push({
        field: 'discussion',
        label: 'Discussion',
        old: commentsA + ' comment' + (commentsA === 1 ? '' : 's') + ', ' + resolvedA + ' resolved',
        new: commentsB + ' comment' + (commentsB === 1 ? '' : 's') + ', ' + resolvedB + ' resolved'
      });
    }
    return changes;
  }

  RM.diffProjects = function (baseProject, currentProject) {
    const base = RM.normalizeProject(baseProject || {});
    const cur = RM.normalizeProject(currentProject || {});
    const baseMap = objectMap(base);
    const curMap = objectMap(cur);
    const added = [];
    const removed = [];
    const changed = [];
    const changedRefs = new Set();

    curMap.forEach(function (entry, ref) {
      const old = baseMap.get(ref);
      if (!old) {
        added.push({
          ref: ref, docId: entry.doc.id, docName: entry.doc.name, objectId: entry.obj.id,
          title: RM.objectTitle(entry.obj) || '(empty)', kind: entry.obj.heading ? 'section' : 'requirement',
          deleted: !!entry.obj.deleted
        });
        return;
      }
      const changes = diffObject(old.doc, old.obj, entry.doc, entry.obj);
      if (changes.length) {
        changedRefs.add(ref);
        changed.push({
          ref: ref, docId: entry.doc.id, docName: entry.doc.name, objectId: entry.obj.id,
          title: RM.objectTitle(entry.obj) || RM.objectTitle(old.obj) || '(empty)',
          kind: entry.obj.heading ? 'section' : 'requirement',
          deleted: !!entry.obj.deleted,
          changes: changes
        });
      }
    });
    baseMap.forEach(function (entry, ref) {
      if (curMap.has(ref)) return;
      removed.push({
        ref: ref, docId: entry.doc.id, docName: entry.doc.name, objectId: entry.obj.id,
        title: RM.objectTitle(entry.obj) || '(empty)', kind: entry.obj.heading ? 'section' : 'requirement',
        deleted: !!entry.obj.deleted
      });
    });

    added.sort(function (a, b) { return a.ref.localeCompare(b.ref); });
    removed.sort(function (a, b) { return a.ref.localeCompare(b.ref); });
    changed.sort(function (a, b) { return a.ref.localeCompare(b.ref); });

    const suspectImpact = RM.suspectEntries(cur).map(function (s) {
      return Object.assign({}, s, {
        targetChanged: changedRefs.has(s.targetRef),
        sourceChanged: changedRefs.has(s.sourceRef),
        typeName: RM.linkTypeConfig(cur, s.type).name
      });
    });

    return {
      added: added,
      removed: removed,
      changed: changed,
      suspectImpact: suspectImpact,
      summary: {
        added: added.length,
        removed: removed.length,
        changed: changed.length,
        suspect: suspectImpact.length,
        suspectImpacted: suspectImpact.filter(function (s) { return s.targetChanged || s.sourceChanged; }).length
      }
    };
  };

  /* ---------------- suspect-link impact analysis ---------------- */

  RM.suspectImpact = function (project) {
    const suspects = RM.suspectEntries(project);
    const live = RM.liveIds(project);
    const incoming = new Map();
    RM.allObjects(project).forEach(function (entry) {
      const sourceRef = RM.fullId(entry.doc, entry.obj);
      if (!live.has(sourceRef) || !entry.obj.links) return;
      Object.keys(entry.obj.links).forEach(function (type) {
        (entry.obj.links[type] || []).forEach(function (link) {
          const targetRef = RM.linkTargetId(link);
          if (!live.has(targetRef)) return;
          if (!incoming.has(targetRef)) incoming.set(targetRef, []);
          incoming.get(targetRef).push({
            sourceRef: sourceRef,
            sourceTitle: RM.objectTitle(entry.obj),
            sourceDocName: entry.doc.name,
            type: type,
            typeName: RM.linkTypeConfig(project, type).name
          });
        });
      });
    });

    const groups = new Map();
    suspects.forEach(function (s) {
      if (!groups.has(s.targetRef)) {
        const found = RM.findObject(project, s.targetRef);
        const obj = found ? found.obj : null;
        let last = null;
        if (obj) {
          (obj.history || []).forEach(function (h) {
            if (h.changedOn && (!last || h.changedOn > last.changedOn)) last = h;
          });
        }
        groups.set(s.targetRef, {
          targetRef: s.targetRef,
          targetTitle: s.targetTitle,
          found: !!found,
          lastChanged: last ? last.changedOn : (obj ? RM.lastChanged(obj) : null),
          lastChangedBy: last && last.changedBy ? last.changedBy.name : '',
          direct: [],
          directRefs: new Set(),
          types: {}
        });
      }
      const group = groups.get(s.targetRef);
      const key = s.sourceRef + '|' + s.type;
      if (!group.directRefs.has(key)) {
        group.directRefs.add(key);
        group.direct.push({
          ref: s.sourceRef,
          title: s.sourceTitle,
          type: s.type,
          typeName: RM.linkTypeConfig(project, s.type).name
        });
        group.types[s.type] = (group.types[s.type] || 0) + 1;
      }
    });

    const out = [];
    groups.forEach(function (group) {
      const visited = new Set([group.targetRef]);
      const frontier = [];
      group.direct.forEach(function (d) {
        if (!visited.has(d.ref)) { visited.add(d.ref); frontier.push(d.ref); }
      });
      const indirect = [];
      while (frontier.length) {
        const ref = frontier.shift();
        (incoming.get(ref) || []).forEach(function (entry) {
          if (visited.has(entry.sourceRef)) return;
          visited.add(entry.sourceRef);
          const item = {
            ref: entry.sourceRef,
            title: entry.sourceTitle,
            docName: entry.sourceDocName,
            type: entry.type,
            typeName: entry.typeName,
            via: ref
          };
          indirect.push(item);
          frontier.push(entry.sourceRef);
        });
      }
      out.push({
        targetRef: group.targetRef,
        targetTitle: group.targetTitle,
        found: group.found,
        lastChanged: group.lastChanged,
        lastChangedBy: group.lastChangedBy,
        direct: group.direct,
        indirect: indirect,
        types: group.types
      });
    });
    out.sort(function (a, b) { return String(b.lastChanged || '').localeCompare(String(a.lastChanged || '')); });
    return out;
  };

  /* ---------------- dashboard analysis findings ---------------- */

  RM.analysisFindings = function (project) {
    const live = RM.liveIds(project);
    const incoming = new Map();
    RM.allObjects(project).forEach(function (entry) {
      const sourceRef = RM.fullId(entry.doc, entry.obj);
      if (!live.has(sourceRef) || !entry.obj.links) return;
      Object.keys(entry.obj.links).forEach(function (type) {
        (entry.obj.links[type] || []).forEach(function (link) {
          const targetRef = RM.linkTargetId(link);
          if (!live.has(targetRef)) return;
          if (!incoming.has(targetRef)) incoming.set(targetRef, []);
          incoming.get(targetRef).push({ sourceRef: sourceRef, type: type });
        });
      });
    });
    const findings = { uncovered: [], orphans: [], unverified: [], unlinked: [] };
    (project.documents || []).forEach(function (doc) {
      RM.walkLive(doc, function (obj) {
        if (obj.heading) return;
        const ref = RM.fullId(doc, obj);
        const inc = incoming.get(ref) || [];
        const item = {
          ref: ref,
          docId: doc.id,
          docName: doc.name,
          title: RM.objectTitle(obj) || '(empty)',
          incoming: inc.length
        };
        const satisfied = !!((obj.links && (obj.links.satisfy || []).length) || inc.some(function (i) { return i.type === 'satisfy'; }));
        const verified = inc.some(function (i) { return i.type === 'verify'; });
        if (!satisfied) findings.uncovered.push(item);
        if (!inc.length) findings.orphans.push(item);
        if (!verified) findings.unverified.push(item);
        if (!RM.hasOutgoing(obj)) findings.unlinked.push(item);
      });
    });
    return findings;
  };

  /* ---------------- matrix data ---------------- */

  RM.matrixData = function (project, matrix) {
    const m = matrix || {};
    const sourceDoc = RM.getDoc(project, m.sourceDoc);
    const targetDoc = RM.getDoc(project, m.targetDoc);
    if (!sourceDoc || !targetDoc) {
      return { sourceDoc: sourceDoc, targetDoc: targetDoc, sourceObjs: [], targetObjs: [], totalSource: 0, totalTarget: 0, linked: 0, pct: 0 };
    }
    const type = m.type || Object.keys(project.traceability || {})[0] || 'reference';
    const query = String(m.query || '').trim();
    const allSource = [];
    RM.walkLive(sourceDoc, function (obj) { if (!obj.heading) allSource.push(obj); });
    const allTarget = [];
    RM.walkLive(targetDoc, function (obj) { if (!obj.heading) allTarget.push(obj); });
    let targetObjs = allTarget;
    if (query) targetObjs = targetObjs.filter(function (obj) { return RM.objectMatches(targetDoc, obj, query); });
    const allTargetRefs = new Set(allTarget.map(function (obj) { return targetDoc.id + '-' + obj.id; }));
    let sourceObjs = allSource;
    if (query) sourceObjs = sourceObjs.filter(function (obj) { return RM.objectMatches(sourceDoc, obj, query); });
    if (m.unlinkedOnly) {
      sourceObjs = sourceObjs.filter(function (obj) {
        return !RM.getLinks(obj, type).some(function (link) { return allTargetRefs.has(RM.linkTargetId(link)); });
      });
    }
    let linked = 0;
    sourceObjs.forEach(function (obj) {
      if (RM.getLinks(obj, type).some(function (link) { return allTargetRefs.has(RM.linkTargetId(link)); })) linked += 1;
    });
    return {
      sourceDoc: sourceDoc,
      targetDoc: targetDoc,
      type: type,
      sourceObjs: sourceObjs,
      targetObjs: targetObjs,
      totalSource: allSource.length,
      totalTarget: allTarget.length,
      linked: linked,
      pct: sourceObjs.length ? Math.round((linked / sourceObjs.length) * 100) : 0
    };
  };
})();
