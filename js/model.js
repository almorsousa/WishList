/* WishList — domain model and ReqView-compatible data structures. */
(function () {
  'use strict';
  const RM = (window.RM = window.RM || {});

  RM.FORMAT_VERSION = '2.22';
  RM.DEFAULT_USER = { name: 'Local User', email: 'local@example.com', company: '' };

  RM.RESERVED_ATTR_IDS = new Set([
    'id', 'guid', 'heading', 'text', 'deleted', 'children', 'attachments',
    'links', 'origin', 'history', 'discussion', 'helpRef'
  ]);

  RM.defaultTraceability = function () {
    return {
      satisfy: { name: 'Satisfies', source: 'Satisfies', target: 'Satisfied by' },
      verify: { name: 'Verifies', source: 'Verifies', target: 'Verified by' },
      mitigate: { name: 'Mitigates', source: 'Mitigates', target: 'Mitigated by' },
      implement: { name: 'Implements', source: 'Implements', target: 'Implemented by' },
      reference: { name: 'References', source: 'References', target: 'Referenced by' }
    };
  };

  /**
   * Normalizes imported or persisted project data so the UI can rely on the
   * optional parts of the ReqView schema being present.
   */
  RM.normalizeProject = function (input) {
    const p = RM.deepClone(input || {});
    p.id = p.id || 'PROJECT';
    p.description = p.description || '';
    p.documents = Array.isArray(p.documents) ? p.documents.filter(function (d) { return d && d.id; }) : [];
    p.attachments = p.attachments && typeof p.attachments === 'object' ? p.attachments : {};
    p.traceability = Object.assign(RM.defaultTraceability(), p.traceability || {});
    p.metadata = Object.assign({ format: RM.FORMAT_VERSION }, p.metadata || {});
    p.hierarchy = Array.isArray(p.hierarchy) ? p.hierarchy : [];
    p.linkedProjects = Array.isArray(p.linkedProjects) ? p.linkedProjects : [];
    p.exports = Array.isArray(p.exports) ? p.exports : [];

    p.documents.forEach(function (doc) {
      doc.id = String(doc.id);
      doc.name = doc.name || doc.id;
      doc.guid = doc.guid || RM.uid();
      doc.attributes = doc.attributes && typeof doc.attributes === 'object' ? doc.attributes : {};
      doc.data = Array.isArray(doc.data) ? doc.data : [];
      doc.metadata = Object.assign({ format: RM.FORMAT_VERSION }, doc.metadata || {});
      let maxId = 0;
      RM.walkDoc(doc, function (obj) {
        if (!obj.guid) obj.guid = RM.uid();
        if (!obj.history) obj.history = [];
        const n = parseInt(obj.id, 10);
        if (!isNaN(n) && n > maxId) maxId = n;
      });
      if (typeof doc.lastId !== 'number' || doc.lastId < maxId) doc.lastId = maxId;
    });
    return p;
  };

  RM.newProject = function (opts) {
    const o = opts || {};
    return {
      id: o.id || 'PROJECT',
      description: o.description || 'Requirements project',
      documents: [],
      hierarchy: [],
      traceability: RM.defaultTraceability(),
      linkedProjects: [],
      exports: [],
      metadata: { format: RM.FORMAT_VERSION, saveHistory: true },
      attachments: {}
    };
  };

  RM.newDocument = function (opts, user) {
    const o = opts || {};
    const now = RM.now();
    const author = user || RM.DEFAULT_USER;
    return {
      id: o.id,
      guid: RM.uid(),
      name: o.name || o.id,
      createdOn: now,
      createdBy: { name: author.name, email: author.email, company: author.company || '' },
      lastChangedOn: now,
      lastChangedBy: { name: author.name, email: author.email, company: author.company || '' },
      lastId: 0,
      attributes: o.attributes ? RM.deepClone(o.attributes) : {},
      data: [],
      metadata: { format: RM.FORMAT_VERSION }
    };
  };

  RM.enumAttr = function (name, values, extra) {
    return Object.assign({
      type: 'enum',
      name: name,
      values: values.map(function (v) {
        return typeof v === 'string' ? { key: v } : v;
      })
    }, extra || {});
  };

  /* Enumeration values flagged `default: true` are applied to new objects. */
  RM.attributeTemplates = {
    blank: function () { return {}; },
    needs: function () {
      return {
        type: RM.enumAttr('Type', [
          { key: 'US', label: 'User Story', default: true },
          { key: 'CON', label: 'Constraint' },
          { key: 'GOAL', label: 'Business Goal' }
        ]),
        status: RM.enumAttr('Status', [{ key: 'Draft', default: true }, 'Approved', 'Implemented', 'Rejected'], { hint: 'Lifecycle status' }),
        priority: RM.enumAttr('Priority', ['Must', { key: 'Should', default: true }, 'Could', "Won't"], { hint: 'MoSCoW priority' }),
        source: { type: 'string', name: 'Source', hint: 'Stakeholder or source document' }
      };
    },
    srs: function () {
      return {
        type: RM.enumAttr('Type', [
          { key: 'FR', label: 'Functional', default: true },
          { key: 'NFR', label: 'Non-functional' },
          { key: 'IF', label: 'Interface' },
          { key: 'CON', label: 'Constraint' }
        ]),
        status: RM.enumAttr('Status', [{ key: 'Draft', default: true }, 'In Review', 'Approved', 'Implemented', 'Verified']),
        priority: RM.enumAttr('Priority', ['Must', { key: 'Should', default: true }, 'Could', "Won't"]),
        verification: RM.enumAttr('Verification', [
          { key: 'Test', label: 'Test', default: true },
          { key: 'Analysis', label: 'Analysis' },
          { key: 'Inspection', label: 'Inspection' },
          { key: 'Demo', label: 'Demonstration' }
        ], { hint: 'Planned verification method' })
      };
    },
    tests: function () {
      return {
        type: RM.enumAttr('Type', ['Unit', 'Integration', { key: 'System', default: true }, 'Acceptance']),
        status: RM.enumAttr('Status', [{ key: 'Not Run', default: true }, 'Passed', 'Failed', 'Blocked']),
        owner: { type: 'string', name: 'Owner', hint: 'Test owner' }
      };
    },
    risks: function () {
      return {
        severity: RM.enumAttr('Severity', ['Low', { key: 'Medium', default: true }, 'High', 'Critical']),
        likelihood: RM.enumAttr('Likelihood', ['Low', { key: 'Medium', default: true }, 'High']),
        status: RM.enumAttr('Status', [{ key: 'Open', default: true }, 'Mitigated', 'Accepted', 'Closed']),
        action: { type: 'string', name: 'Corrective Action' }
      };
    },
    arch: function () {
      return {
        type: RM.enumAttr('Type', [{ key: 'Component', default: true }, 'Module', 'Interface', 'Data Store']),
        status: RM.enumAttr('Status', [{ key: 'Proposed', default: true }, 'Approved', 'Implemented', 'Deprecated']),
        technology: { type: 'string', name: 'Technology' }
      };
    }
  };

  RM.templateList = [
    { id: 'blank', label: 'Blank document' },
    { id: 'needs', label: 'User Needs / Stakeholder Requirements' },
    { id: 'srs', label: 'Software / System Requirements' },
    { id: 'tests', label: 'Verification Tests' },
    { id: 'risks', label: 'Risk Register (FMEA)' },
    { id: 'arch', label: 'Architecture' }
  ];

  RM.getDoc = function (project, docId) {
    return (project.documents || []).find(function (d) { return d.id === docId; }) || null;
  };

  RM.currentDoc = function (project, docId) { return RM.getDoc(project, docId); };

  RM.walkDoc = function (doc, fn, parent) {
    (doc.data || []).forEach(function (obj) {
      fn(obj, parent || null);
      if (obj.children && obj.children.length) RM.walkDoc({ data: obj.children }, fn, obj);
    });
  };

  RM.allObjects = function (project) {
    const out = [];
    (project.documents || []).forEach(function (doc) {
      RM.walkDoc(doc, function (obj, parent) {
        out.push({ doc: doc, obj: obj, parent: parent });
      });
    });
    return out;
  };

  RM.countObjects = function (doc) {
    let n = 0;
    RM.walkDoc(doc, function () { n += 1; });
    return n;
  };

  RM.countRequirements = function (doc) {
    let n = 0;
    RM.walkDoc(doc, function (obj) { if (!obj.heading) n += 1; });
    return n;
  };

  RM.createObject = function (doc, data, parentId, user, project) {
    const d = data || {};
    const author = user || RM.DEFAULT_USER;
    const obj = {
      id: String(++doc.lastId),
      guid: RM.uid()
    };
    if (d.heading !== undefined) obj.heading = d.heading;
    if (d.text !== undefined) obj.text = d.text;

    // Apply defaults for enumeration attributes.
    Object.keys(doc.attributes || {}).forEach(function (key) {
      const def = doc.attributes[key];
      if (!def || def.type !== 'enum' || def.multiValued) return;
      const defVal = (def.values || []).find(function (v) { return v.default; });
      if (defVal) obj[key] = defVal.key;
    });

    if (d.attributes && typeof d.attributes === 'object') {
      Object.keys(d.attributes).forEach(function (k) {
        if (d.attributes[k] !== undefined) obj[k] = d.attributes[k];
      });
    }
    if (d.links) obj.links = RM.deepClone(d.links);

    obj.history = RM.historyEnabled(project) ? [{
      changedOn: RM.now(),
      changedBy: { name: author.name, email: author.email, company: author.company || '' },
      structureAction: 'Create'
    }] : [];

    RM.insertObject(doc, obj, parentId, d.index);
    RM.touchDoc(doc, author);
    return obj;
  };

  RM.insertObject = function (doc, obj, parentId, index) {
    let list = doc.data;
    if (parentId) {
      const found = RM.findInDoc(doc, parentId);
      if (found) list = found.obj.children || (found.obj.children = []);
    }
    if (typeof index === 'number' && index >= 0 && index <= list.length) list.splice(index, 0, obj);
    else list.push(obj);
    return obj;
  };

  RM.findInDoc = function (doc, objectId, list, parent) {
    const target = String(objectId).replace(/^.*-(\d+)$/, '$1');
    const source = list || doc.data || [];
    for (let i = 0; i < source.length; i += 1) {
      const obj = source[i];
      if (String(obj.id) === target) return { doc: doc, obj: obj, parent: parent || null, index: i };
      if (obj.children && obj.children.length) {
        const hit = RM.findInDoc(doc, target, obj.children, obj);
        if (hit) return hit;
      }
    }
    return null;
  };

  /** Accepts both "12" and "SRS-12" (and "Project/SRS-12"). */
  RM.findObject = function (project, ref) {
    if (ref == null) return null;
    const text = String(ref);
    const m = /^(.+)-(\d+)$/.exec(text);
    let docId = null;
    let objectId = text;
    if (m) {
      docId = m[1].split('/').pop();
      objectId = m[2];
    }
    const docs = project.documents || [];
    if (docId) {
      const doc = docs.find(function (d) { return d.id === docId; });
      return doc ? RM.findInDoc(doc, objectId) : null;
    }
    for (let i = 0; i < docs.length; i += 1) {
      const hit = RM.findInDoc(docs[i], objectId);
      if (hit) return hit;
    }
    return null;
  };

  RM.fullId = function (doc, obj) { return doc.id + '-' + obj.id; };

  RM.touchDoc = function (doc, user) {
    const author = user || RM.DEFAULT_USER;
    doc.lastChangedOn = RM.now();
    doc.lastChangedBy = { name: author.name, email: author.email, company: author.company || '' };
  };

  RM.lastChanged = function (obj) {
    if (!obj || !obj.history || !obj.history.length) return null;
    return obj.history.reduce(function (max, h) {
      return h.changedOn && (!max || h.changedOn > max) ? h.changedOn : max;
    }, null);
  };

  RM.historyEnabled = function (project) {
    return !project || !project.metadata || project.metadata.saveHistory !== false;
  };

  RM.pushHistory = function (project, obj, user, change) {
    if (!RM.historyEnabled(project)) return;
    const author = user || RM.DEFAULT_USER;
    if (!obj.history) obj.history = [];
    obj.history.push(Object.assign({
      changedOn: RM.now(),
      changedBy: { name: author.name, email: author.email, company: author.company || '' }
    }, change || {}));
    if (obj.history.length > 300) obj.history.splice(0, obj.history.length - 300);
  };

  RM.removeObject = function (project, docId, objectId) {
    const doc = RM.getDoc(project, docId);
    if (!doc) return 0;
    const found = RM.findInDoc(doc, objectId);
    if (!found) return 0;
    const removedIds = [];
    (function collect(obj) {
      removedIds.push(RM.fullId(doc, obj));
      (obj.children || []).forEach(collect);
    })(found.obj);
    const list = found.parent ? (found.parent.children || []) : doc.data;
    const idx = list.indexOf(found.obj);
    if (idx >= 0) list.splice(idx, 1);
    RM.removeLinksTo(project, new Set(removedIds));
    return removedIds.length;
  };

  /** Permanently removes an object that is marked deleted (or inside a deleted section). */
  RM.purgeObject = function (project, docId, objectId) {
    const doc = RM.getDoc(project, docId);
    if (!doc) return 0;
    const found = RM.findInDoc(doc, objectId);
    if (!found) return 0;
    if (!RM.deletedKeys(doc).has(doc.id + ':' + found.obj.id)) return 0;
    const removedIds = [];
    const attachmentIds = [];
    (function collect(obj) {
      removedIds.push(RM.fullId(doc, obj));
      (obj.attachments || []).forEach(function (id) { attachmentIds.push(id); });
      (obj.children || []).forEach(collect);
    })(found.obj);
    const list = found.parent ? (found.parent.children || []) : doc.data;
    const idx = list.indexOf(found.obj);
    if (idx >= 0) list.splice(idx, 1);
    RM.removeLinksTo(project, new Set(removedIds));
    attachmentIds.forEach(function (id) {
      const stillUsed = RM.allObjects(project).some(function (entry) {
        return (entry.obj.attachments || []).indexOf(id) !== -1;
      });
      if (!stillUsed) delete project.attachments[id];
    });
    RM.touchDoc(doc, null);
    return removedIds.length;
  };

  /** Keys ("DOC:id") of objects that are deleted or sit inside a deleted section. */
  RM.deletedKeys = function (doc) {
    const out = new Set();
    (function walk(list, hidden) {
      (list || []).forEach(function (obj) {
        const gone = hidden || obj.deleted === true;
        if (gone) out.add(doc.id + ':' + obj.id);
        if (obj.children && obj.children.length) walk(obj.children, gone);
      });
    })(doc.data, false);
    return out;
  };

  /** Visits objects that are neither deleted nor inside a deleted section. */
  RM.walkLive = function (doc, fn) {
    const dead = RM.deletedKeys(doc);
    RM.walkDoc(doc, function (obj, parent) {
      if (!dead.has(doc.id + ':' + obj.id)) fn(obj, parent);
    });
  };

  RM.liveIds = function (project) {
    const ids = new Set();
    (project.documents || []).forEach(function (doc) {
      RM.walkLive(doc, function (obj) { ids.add(RM.fullId(doc, obj)); });
    });
    return ids;
  };

  RM.suspectEntries = function (project) {
    const live = RM.liveIds(project);
    const out = [];
    RM.allObjects(project).forEach(function (entry) {
      const sourceRef = RM.fullId(entry.doc, entry.obj);
      if (!entry.obj.links || !live.has(sourceRef)) return;
      Object.keys(entry.obj.links).forEach(function (type) {
        (entry.obj.links[type] || []).forEach(function (link) {
          const targetRef = RM.linkTargetId(link);
          const target = RM.findObject(project, targetRef);
          if (!target || !RM.isSuspect(link, target.obj)) return;
          out.push({
            sourceRef: sourceRef,
            sourceTitle: RM.objectTitle(entry.obj),
            type: type,
            targetRef: targetRef,
            targetTitle: RM.objectTitle(target.obj)
          });
        });
      });
    });
    return out;
  };

  /** Fatal problems in raw import data. An empty list means the file can be loaded. */
  RM.validateImport = function (raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.documents)) {
      return ['Not a ReqView project file.'];
    }
    if (!raw.documents.length) {
      return ['The project does not contain any documents. ReqView requires at least one document.'];
    }
    const errors = [];
    const docIds = {};
    raw.documents.forEach(function (doc, index) {
      if (!doc || typeof doc !== 'object') {
        errors.push('Document number ' + (index + 1) + ' is not an object.');
        return;
      }
      const id = doc.id == null ? '' : String(doc.id).trim();
      if (!id) {
        errors.push('Document number ' + (index + 1) + ' has no ID.');
        return;
      }
      if (docIds[id]) {
        errors.push('Two documents share the ID "' + id + '". Rename one of them and open the file again.');
        return;
      }
      docIds[id] = true;
      if (doc.data !== undefined && !Array.isArray(doc.data)) {
        errors.push('Document "' + id + '" has a data value that is not a list of objects.');
        return;
      }
      (function checkList(list) {
        (list || []).forEach(function (obj) {
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
            errors.push('Document "' + id + '" contains an entry that is not an object.');
            return;
          }
          if (obj.id != null && typeof obj.id !== 'string' && typeof obj.id !== 'number') {
            errors.push('Document "' + id + '" contains an object with an invalid ID.');
          }
          if (obj.children !== undefined && !Array.isArray(obj.children)) {
            errors.push('Document "' + id + '" has a children value that is not a list.');
          } else if (Array.isArray(obj.children)) {
            checkList(obj.children);
          }
        });
      })(doc.data);
    });
    return errors;
  };

  /** Repairs a normalized project in place and reports what changed. */
  RM.repairProject = function (project) {
    const report = { repairs: [], warnings: [] };
    project.documents.forEach(function (doc) {
      Object.keys(doc.attributes || {}).forEach(function (attrId) {
        if (!RM.RESERVED_ATTR_IDS.has(attrId)) return;
        delete doc.attributes[attrId];
        report.repairs.push('Document ' + doc.id + ': attribute "' + attrId + '" is a reserved object property and was ignored.');
      });

      const seen = new Set();
      (function fixIds(list) {
        (list || []).forEach(function (obj) {
          const current = obj.id == null ? '' : String(obj.id);
          if (!current) {
            doc.lastId += 1;
            obj.id = String(doc.lastId);
            report.repairs.push('Document ' + doc.id + ': an object without an ID was given the ID ' + doc.id + '-' + obj.id + '.');
          } else if (seen.has(current)) {
            doc.lastId += 1;
            obj.id = String(doc.lastId);
            report.repairs.push('Document ' + doc.id + ': duplicate ID ' + doc.id + '-' + current + ' was given the new ID ' +
              doc.id + '-' + obj.id + '. Links to ' + doc.id + '-' + current + ' still point at the first object with that ID.');
          } else {
            obj.id = current;
          }
          seen.add(obj.id);
          if (obj.children) fixIds(obj.children);
        });
      })(doc.data);
    });

    let droppedMissing = 0;
    let droppedMalformed = 0;
    RM.allObjects(project).forEach(function (entry) {
      const obj = entry.obj;
      if (!obj.links) return;
      Object.keys(obj.links).forEach(function (type) {
        const list = Array.isArray(obj.links[type]) ? obj.links[type] : [];
        obj.links[type] = list.filter(function (link) {
          const target = RM.linkTargetId(link);
          if (typeof target !== 'string' || !target) { droppedMalformed += 1; return false; }
          if (!RM.findObject(project, target)) { droppedMissing += 1; return false; }
          return true;
        });
        if (!obj.links[type].length) delete obj.links[type];
      });
      if (!Object.keys(obj.links).length) delete obj.links;
    });
    if (droppedMissing) {
      report.repairs.push('Removed ' + droppedMissing + ' link' + (droppedMissing === 1 ? '' : 's') + ' that pointed at objects missing from the file.');
    }
    if (droppedMalformed) {
      report.repairs.push('Removed ' + droppedMalformed + ' malformed link' + (droppedMalformed === 1 ? '' : 's') + '.');
    }

    const attachments = project.attachments || {};
    let droppedAttachments = 0;
    RM.allObjects(project).forEach(function (entry) {
      if (!Array.isArray(entry.obj.attachments)) return;
      const kept = entry.obj.attachments.filter(function (id) { return !!attachments[id]; });
      droppedAttachments += entry.obj.attachments.length - kept.length;
      entry.obj.attachments = kept;
    });
    if (droppedAttachments) {
      report.repairs.push('Removed ' + droppedAttachments + ' attachment reference' + (droppedAttachments === 1 ? '' : 's') + ' with no matching file.');
    }
    Object.keys(attachments).forEach(function (id) {
      if (!attachments[id] || !attachments[id].data) {
        report.warnings.push('Attachment "' + id + '" has no data and cannot be shown.');
      }
    });

    project.documents.forEach(function (doc) {
      RM.docAttrDefs(doc).filter(function (def) { return def.type === 'enum'; }).forEach(function (def) {
        const unknown = {};
        RM.walkDoc(doc, function (obj) {
          const raw = obj[def.id];
          (Array.isArray(raw) ? raw : [raw]).forEach(function (value) {
            if (value == null || value === '') return;
            if (!(def.values || []).some(function (v) { return v.key === value; })) unknown[value] = true;
          });
        });
        const list = Object.keys(unknown);
        if (list.length) {
          report.warnings.push('Document ' + doc.id + ': attribute "' + (def.name || def.id) +
            '" uses values that are not defined: ' + list.join(', ') + '.');
        }
      });
    });
    return report;
  };

  /** Validates, normalizes and repairs raw project data. Throws when the file cannot be used. */
  RM.importProject = function (raw) {
    const errors = RM.validateImport(raw);
    if (errors.length) {
      const more = errors.length > 1 ? ' (' + (errors.length - 1) + ' more problem' + (errors.length > 2 ? 's' : '') + ')' : '';
      throw new Error(errors[0] + more);
    }
    const project = RM.normalizeProject(raw);
    return { project: project, report: RM.repairProject(project) };
  };

  /** Removes a document and every link to or from its objects. Refuses to remove the last document. */
  RM.removeDocument = function (project, docId) {
    const doc = RM.getDoc(project, docId);
    if (!doc || project.documents.length <= 1) return false;
    const removed = new Set();
    RM.walkDoc(doc, function (obj) { removed.add(RM.fullId(doc, obj)); });
    project.documents = project.documents.filter(function (d) { return d.id !== docId; });
    project.hierarchy = (project.hierarchy || []).filter(function (item) {
      return item !== docId;
    }).map(function (item) {
      if (item && item.children) item.children = item.children.filter(function (id) { return id !== docId; });
      return item;
    });
    RM.removeLinksTo(project, removed);
    return true;
  };

  RM.removeLinksTo = function (project, idSet) {
    RM.allObjects(project).forEach(function (entry) {
      if (!entry.obj.links) return;
      Object.keys(entry.obj.links).forEach(function (type) {
        const kept = (entry.obj.links[type] || []).filter(function (link) {
          return !idSet.has(RM.linkTargetId(link));
        });
        if (kept.length) entry.obj.links[type] = kept;
        else delete entry.obj.links[type];
      });
      if (entry.obj.links && Object.keys(entry.obj.links).length === 0) delete entry.obj.links;
    });
  };

  RM.linkTargetId = function (link) {
    if (typeof link === 'string') return link;
    if (link && typeof link === 'object') return link.target;
    return null;
  };

  RM.linkTargetInfo = function (project, link) {
    const id = RM.linkTargetId(link);
    const found = RM.findObject(project, id);
    return {
      id: id,
      found: found,
      title: found ? RM.objectTitle(found.obj) : '(missing object)',
      suspect: found ? RM.isSuspect(link, found.obj) : false
    };
  };

  RM.getLinks = function (obj, type) {
    if (!obj || !obj.links || !obj.links[type]) return [];
    return obj.links[type];
  };

  RM.hasLink = function (obj, type, targetId) {
    return RM.getLinks(obj, type).some(function (link) { return RM.linkTargetId(link) === targetId; });
  };

  RM.addLink = function (obj, type, targetId) {
    if (!obj.links) obj.links = {};
    if (!obj.links[type]) obj.links[type] = [];
    if (!RM.hasLink(obj, type, targetId)) obj.links[type].push(targetId);
  };

  RM.removeLink = function (obj, type, targetId) {
    if (!obj.links || !obj.links[type]) return false;
    const before = obj.links[type].length;
    obj.links[type] = obj.links[type].filter(function (link) { return RM.linkTargetId(link) !== targetId; });
    if (!obj.links[type].length) delete obj.links[type];
    if (obj.links && !Object.keys(obj.links).length) delete obj.links;
    return obj.links && obj.links[type] ? obj.links[type].length !== before : true;
  };

  RM.hasOutgoing = function (obj) {
    return !!(obj.links && Object.keys(obj.links).some(function (k) { return (obj.links[k] || []).length; }));
  };

  RM.outgoingCount = function (obj) {
    if (!obj.links) return 0;
    return Object.keys(obj.links).reduce(function (n, k) { return n + (obj.links[k] || []).length; }, 0);
  };

  RM.incomingLinks = function (project, targetId) {
    const out = [];
    RM.allObjects(project).forEach(function (entry) {
      if (!entry.obj.links) return;
      Object.keys(entry.obj.links).forEach(function (type) {
        (entry.obj.links[type] || []).forEach(function (link, index) {
          if (RM.linkTargetId(link) === targetId) {
            out.push({ sourceDoc: entry.doc, sourceObj: entry.obj, type: type, link: link, index: index });
          }
        });
      });
    });
    return out;
  };

  /** Converts plain incoming link strings to suspect-link records before the target changes. */
  RM.flagIncomingSuspect = function (project, targetId) {
    const target = RM.findObject(project, targetId);
    if (!target) return;
    const previous = RM.lastChanged(target.obj) || '1970-01-01T00:00:00.000Z';
    RM.incomingLinks(project, targetId).forEach(function (entry) {
      if (typeof entry.link === 'string') {
        entry.sourceObj.links[entry.type][entry.index] = {
          target: targetId,
          suspectClearedOn: previous,
          targetGuid: target.obj.guid
        };
      }
    });
  };

  RM.isSuspect = function (link, targetObj) {
    if (!link || typeof link !== 'object' || !link.suspectClearedOn || !targetObj) return false;
    const changed = RM.lastChanged(targetObj);
    return !!(changed && changed > link.suspectClearedOn);
  };

  RM.clearSuspect = function (link) {
    if (link && typeof link === 'object') link.suspectClearedOn = RM.now();
  };

  RM.linkTypeConfig = function (project, type) {
    const cfg = (project.traceability || {})[type];
    return cfg || { name: type, source: type, target: type + ' by' };
  };

  RM.flattenDocument = function (doc, collapsedSet) {
    const out = [];
    const collapsed = collapsedSet || new Set();
    function walk(list, depth, prefix, parent) {
      (list || []).forEach(function (obj, index) {
        const number = prefix ? prefix + '.' + (index + 1) : String(index + 1);
        out.push({ obj: obj, depth: depth, number: number, parent: parent || null });
        const key = doc.id + ':' + obj.id;
        if (obj.children && obj.children.length && !collapsed.has(key)) {
          walk(obj.children, depth + 1, number, obj);
        }
      });
    }
    walk(doc.data, 0, '');
    return out;
  };

  RM.docAttrDefs = function (doc) {
    const attrs = doc.attributes || {};
    return Object.keys(attrs).map(function (id) {
      return Object.assign({ id: id }, attrs[id]);
    });
  };

  RM.statusAttr = function (doc) {
    const defs = RM.docAttrDefs(doc);
    return defs.find(function (d) { return d.id === 'status'; }) ||
      defs.find(function (d) { return /status/i.test(d.name || ''); }) || null;
  };

  RM.attrLabel = function (def, value) {
    if (value == null || value === '') return '';
    if (def.type === 'bool') return value ? 'Yes' : 'No';
    if (def.type === 'enum') {
      const values = def.values || [];
      if (Array.isArray(value)) {
        return value.map(function (v) {
          const hit = values.find(function (x) { return x.key === v; });
          return hit ? (hit.label || hit.key) : v;
        }).join(', ');
      }
      const hit = values.find(function (x) { return x.key === value; });
      return hit ? (hit.label || hit.key) : String(value);
    }
    if (def.type === 'xhtml') return RM.stripHtml(value);
    return String(value);
  };

  RM.attrDisplay = function (doc, obj, attrId) {
    const def = (doc.attributes || {})[attrId];
    if (!def) return obj[attrId] == null ? '' : String(obj[attrId]);
    return RM.attrLabel(def, obj[attrId]);
  };

  RM.statusTone = function (key) {
    const k = String(key || '').toLowerCase();
    if (/pass|verified|implemented|mitigated|approved|closed|done|complete/.test(k)) return 'green';
    if (/fail|reject|critical|open/.test(k)) return 'red';
    if (/block|review|progress|draft|proposed|medium|should/.test(k)) return 'amber';
    if (/not run|accepted|low|could/.test(k)) return 'gray';
    return 'blue';
  };

  RM.objectTitle = function (obj) {
    if (!obj) return '';
    if (obj.heading) return obj.heading;
    return RM.truncate(RM.stripHtml(obj.text || ''), 90);
  };

  RM.objectMatches = function (doc, obj, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    const hay = [RM.fullId(doc, obj), obj.heading || '', RM.stripHtml(obj.text || '')];
    RM.docAttrDefs(doc).forEach(function (def) {
      hay.push(RM.attrLabel(def, obj[def.id]));
    });
    if (obj.links) hay.push(Object.keys(obj.links).join(' '));
    return hay.join(' ').toLowerCase().indexOf(q) !== -1;
  };

  RM.docStats = function (doc) {
    let total = 0;
    let sections = 0;
    let requirements = 0;
    let linked = 0;
    RM.walkLive(doc, function (obj) {
      total += 1;
      if (obj.heading) sections += 1;
      else {
        requirements += 1;
        if (RM.hasOutgoing(obj)) linked += 1;
      }
    });
    return { total: total, sections: sections, requirements: requirements, linked: linked };
  };

  RM.coverage = function (project, docId) {
    const doc = RM.getDoc(project, docId);
    if (!doc) return { total: 0, satisfied: 0, verified: 0, linked: 0, pctSatisfied: 0, pctVerified: 0, pctLinked: 0 };
    const live = RM.liveIds(project);
    const reqs = [];
    RM.walkLive(doc, function (obj) { if (!obj.heading) reqs.push(obj); });
    let satisfied = 0;
    let verified = 0;
    let linked = 0;
    reqs.forEach(function (obj) {
      const fullId = RM.fullId(doc, obj);
      const incoming = RM.incomingLinks(project, fullId).filter(function (i) {
        return live.has(RM.fullId(i.sourceDoc, i.sourceObj));
      });
      if (RM.hasOutgoing(obj)) linked += 1;
      if ((obj.links && (obj.links.satisfy || []).length) || incoming.some(function (i) { return i.type === 'satisfy'; })) satisfied += 1;
      if (incoming.some(function (i) { return i.type === 'verify'; })) verified += 1;
    });
    const total = reqs.length;
    const pct = function (n) { return total ? Math.round((n / total) * 100) : 0; };
    return {
      total: total, satisfied: satisfied, verified: verified, linked: linked,
      pctSatisfied: pct(satisfied), pctVerified: pct(verified), pctLinked: pct(linked)
    };
  };

  RM.statusDistribution = function (doc) {
    const def = RM.statusAttr(doc);
    if (!def) return [];
    const counts = {};
    (def.values || []).forEach(function (v) { counts[v.key] = 0; });
    RM.walkLive(doc, function (obj) {
      if (obj.heading) return;
      const val = obj[def.id];
      if (val == null || val === '') return;
      if (Array.isArray(val)) val.forEach(function (v) { counts[v] = (counts[v] || 0) + 1; });
      else counts[val] = (counts[val] || 0) + 1;
    });
    return Object.keys(counts).map(function (key) {
      const valueDef = (def.values || []).find(function (v) { return v.key === key; });
      return {
        key: key,
        label: valueDef ? (valueDef.label || valueDef.key) : key,
        count: counts[key],
        tone: RM.statusTone(key)
      };
    });
  };

  RM.projectStats = function (project) {
    let objects = 0;
    let requirements = 0;
    let links = 0;
    let suspect = 0;
    const byDoc = {};
    (project.documents || []).forEach(function (doc) {
      const s = RM.docStats(doc);
      byDoc[doc.id] = s;
      objects += s.total;
      requirements += s.requirements;
      RM.walkLive(doc, function (obj) {
        if (!obj.links) return;
        Object.keys(obj.links).forEach(function (type) {
          (obj.links[type] || []).forEach(function (link) {
            links += 1;
            const target = RM.findObject(project, RM.linkTargetId(link));
            if (target && RM.isSuspect(link, target.obj)) suspect += 1;
          });
        });
      });
    });
    const riskDoc = (project.documents || []).find(function (d) { return d.id === 'RISKS'; });
    let openRisks = 0;
    if (riskDoc) {
      RM.walkDoc(riskDoc, function (obj) {
        if (!obj.heading && String(obj.status || '').toLowerCase() === 'open') openRisks += 1;
      });
    }
    return {
      documents: (project.documents || []).length,
      objects: objects,
      requirements: requirements,
      links: links,
      suspect: suspect,
      openRisks: openRisks,
      attachments: Object.keys(project.attachments || {}).length,
      byDoc: byDoc
    };
  };

  RM.recentActivity = function (project, limit) {
    const events = [];
    RM.allObjects(project).forEach(function (entry) {
      (entry.obj.history || []).forEach(function (h) {
        events.push({
          kind: 'change', date: h.changedOn, user: h.changedBy,
          doc: entry.doc, obj: entry.obj, change: h
        });
      });
      (entry.obj.discussion || []).forEach(function (c) {
        events.push({
          kind: 'comment', date: c.date, user: c.author,
          doc: entry.doc, obj: entry.obj, comment: c
        });
      });
    });
    events.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    return limit ? events.slice(0, limit) : events;
  };

  RM.historySummary = function (change) {
    if (!change) return 'Changed';
    if (change.structureAction) {
      const labels = {
        Create: 'Created object',
        Copy: 'Copied object',
        Cut: 'Cut object',
        Promote: 'Promoted object',
        Demote: 'Demoted object',
        SwapUp: 'Moved object up',
        SwapDown: 'Moved object down'
      };
      return labels[change.structureAction] || change.structureAction;
    }
    if (change.attributesChanged && change.attributesChanged.deleted) {
      return change.attributesChanged.deleted.new ? 'Marked object as deleted' : 'Restored deleted object';
    }
    if (change.addedLink) return 'Added ' + change.addedLink.type + ' link to ' + change.addedLink.target;
    if (change.removedLink) return 'Removed ' + change.removedLink.type + ' link to ' + change.removedLink.target;
    if (change.attributesChanged) {
      const keys = Object.keys(change.attributesChanged);
      if (keys.length) {
        return 'Updated ' + keys.map(function (k) {
          const val = change.attributesChanged[k];
          const next = val && typeof val === 'object' && 'new' in val ? val.new : val;
          return k + (next !== undefined && next !== '' ? ' → ' + RM.truncate(String(next), 40) : '');
        }).join(', ');
      }
    }
    if (change.addedAttachment) return 'Added attachment ' + change.addedAttachment;
    if (change.removedAttachment) return 'Removed attachment';
    if (change.addedComment) return 'Added comment';
    if (change.updatedComment !== undefined) return 'Edited comment';
    if (change.removedComment) return 'Deleted comment';
    if (change.resolvedComment !== undefined) return change.resolvedComment ? 'Resolved comment' : 'Reopened comment';
    if (change.clearedLinkSuspect) return 'Cleared suspect link';
    return 'Changed';
  };

  RM.moveObject = function (doc, objectId, direction) {
    const found = RM.findInDoc(doc, objectId);
    if (!found) return false;
    const list = found.parent ? (found.parent.children || []) : doc.data;
    const idx = list.indexOf(found.obj);
    const next = idx + direction;
    if (next < 0 || next >= list.length) return false;
    list.splice(idx, 1);
    list.splice(next, 0, found.obj);
    return true;
  };

  RM.indentObject = function (doc, objectId) {
    const found = RM.findInDoc(doc, objectId);
    if (!found) return false;
    const list = found.parent ? (found.parent.children || []) : doc.data;
    const idx = list.indexOf(found.obj);
    if (idx <= 0) return false;
    const prev = list[idx - 1];
    list.splice(idx, 1);
    if (!prev.children) prev.children = [];
    prev.children.push(found.obj);
    return true;
  };

  RM.outdentObject = function (doc, objectId) {
    const found = RM.findInDoc(doc, objectId);
    if (!found || !found.parent) return false;
    const parent = found.parent;
    const grand = RM.findInDoc(doc, parent.id);
    if (!grand) return false;
    const parentList = grand.parent ? (grand.parent.children || []) : doc.data;
    const parentIdx = parentList.indexOf(parent);
    const childList = parent.children || [];
    const childIdx = childList.indexOf(found.obj);
    if (childIdx < 0) return false;
    childList.splice(childIdx, 1);
    parentList.splice(parentIdx + 1, 0, found.obj);
    return true;
  };

  function objectDepth(doc, objectId) {
    let target = null;
    (function walk(list, depth) {
      if (target) return;
      (list || []).forEach(function (obj) {
        if (target) return;
        if (String(obj.id) === String(objectId)) { target = depth; return; }
        if (obj.children) walk(obj.children, depth + 1);
      });
    })(doc.data, 0);
    return target;
  }

  function subtreeContains(obj, objectId) {
    if (String(obj.id) === String(objectId)) return true;
    return (obj.children || []).some(function (child) { return subtreeContains(child, objectId); });
  }

  /**
   * Moves an object before/after a sibling or inside a section target.
   * Returns { parentId, action } with a ReqView history structure action, or null when invalid.
   */
  RM.moveObjectTo = function (doc, sourceId, targetId, position) {
    const sourceNode = RM.findInDoc(doc, sourceId);
    const targetNode = RM.findInDoc(doc, targetId);
    if (!sourceNode || !targetNode) return null;
    if (sourceNode.obj === targetNode.obj) return null;
    if (subtreeContains(sourceNode.obj, targetNode.obj.id)) return null;
    const oldParentId = sourceNode.parent ? sourceNode.parent.id : null;
    const oldDepth = objectDepth(doc, sourceNode.obj.id);
    const srcList = sourceNode.parent ? (sourceNode.parent.children || []) : doc.data;
    const oldIndex = srcList.indexOf(sourceNode.obj);
    if (oldIndex < 0) return null;
    srcList.splice(oldIndex, 1);
    const targetAfter = RM.findInDoc(doc, targetId);
    if (!targetAfter) {
      srcList.splice(oldIndex, 0, sourceNode.obj);
      return null;
    }
    let pos = position || 'after';
    if (pos === 'inside' && !targetAfter.obj.heading) pos = 'after';
    let destList;
    if (pos === 'inside') {
      if (!targetAfter.obj.children) targetAfter.obj.children = [];
      destList = targetAfter.obj.children;
      destList.push(sourceNode.obj);
    } else {
      destList = targetAfter.parent ? (targetAfter.parent.children || []) : doc.data;
      const targetIndex = destList.indexOf(targetAfter.obj);
      destList.splice(targetIndex + (pos === 'before' ? 0 : 1), 0, sourceNode.obj);
    }
    const newParentId = pos === 'inside' ? targetAfter.obj.id : (targetAfter.parent ? targetAfter.parent.id : null);
    const newDepth = objectDepth(doc, sourceNode.obj.id);
    let action;
    if (oldParentId === newParentId) {
      const newIndex = destList.indexOf(sourceNode.obj);
      action = newIndex < oldIndex ? 'SwapUp' : 'SwapDown';
    } else if (newDepth > oldDepth) {
      action = 'Demote';
    } else {
      action = 'Promote';
    }
    return { parentId: newParentId, action: action };
  };

  RM.cloneSubtree = function (doc, obj, project) {
    function clone(source) {
      const copy = RM.deepClone(source);
      copy.id = String(++doc.lastId);
      copy.guid = RM.uid();
      delete copy.links;
      delete copy.deleted;
      copy.history = RM.historyEnabled(project) ? [{ changedOn: RM.now(), changedBy: RM.DEFAULT_USER, structureAction: 'Copy' }] : [];
      if (copy.children) {
        copy.children = (source.children || []).filter(function (child) { return child.deleted !== true; }).map(clone);
      }
      return copy;
    }
    return clone(obj);
  };

  RM.insertAfter = function (doc, objectId, obj) {
    const found = RM.findInDoc(doc, objectId);
    if (!found) {
      doc.data.push(obj);
      return;
    }
    const list = found.parent ? (found.parent.children || []) : doc.data;
    list.splice(list.indexOf(found.obj) + 1, 0, obj);
  };
})();
