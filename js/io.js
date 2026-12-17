/* WishList — import/export: ReqView-compatible files and folders, HTML, CSV, Markdown. */
(function () {
  'use strict';
  const RM = (window.RM = window.RM || {});

  function pretty(value) { return RM.stableStringify(value, 2) + '\n'; }

  function docFilename(doc) { return RM.safeFilename(doc.id, 'document') + '.json'; }

  function folderConfig(project) {
    return {
      id: project.id,
      description: project.description || '',
      documents: project.documents.map(docFilename),
      hierarchy: project.hierarchy || [],
      traceability: project.traceability || {},
      linkedProjects: project.linkedProjects || [],
      exports: project.exports || [],
      metadata: Object.assign({ format: RM.FORMAT_VERSION }, project.metadata || {})
    };
  }

  function serializeProject(project) {
    const p = RM.normalizeProject(project);
    delete p.configFiles;
    return RM.stableStringify(p, 2) + '\n';
  }

  function downloadProject(project) {
    const filename = RM.safeFilename(project.id, 'project') + '.reqw';
    RM.download(filename, serializeProject(project), 'application/json');
    return filename;
  }

  function loadProjectText(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (err) {
      throw new Error('The file is not valid JSON.');
    }

    if (data && Array.isArray(data.documents)) {
      if (data.documents.length && typeof data.documents[0] === 'string') {
        throw new Error('This is a project-folder configuration file. Use File → Open Project Folder instead.');
      }
      return RM.importProject(data);
    }

    // A single ReqView document file: wrap it into a project.
    if (data && data.id && Array.isArray(data.data)) {
      return RM.importProject({
        id: RM.safeFilename(String(data.id).replace(/\.json$/i, ''), 'IMPORTED'),
        description: 'Project imported from a single ReqView document file.',
        documents: [data],
        traceability: RM.defaultTraceability()
      });
    }

    throw new Error('Not a ReqView project or document file.');
  }

  async function fileHandleToDataUrl(handle) {
    const file = await handle.getFile();
    return RM.readFileAsDataUrl(file);
  }

  async function readDirectoryFiles(dirHandle, basePath) {
    const result = [];
    for await (const entry of dirHandle.values()) {
      const path = basePath ? basePath + '/' + entry.name : entry.name;
      if (entry.kind === 'directory') {
        const nested = await readDirectoryFiles(entry, path);
        result.push.apply(result, nested);
      } else {
        result.push({ name: entry.name, path: path, handle: entry });
      }
    }
    return result;
  }

  async function openFolder() {
    if (typeof window.showDirectoryPicker !== 'function') {
      throw new Error('This browser does not support opening folders directly. Use the folder upload fallback.');
    }
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    const result = await loadProjectFromDirectory(handle);
    return { project: result.project, report: result.report, handle: handle, folderName: handle.name };
  }

  /* config/*.json: dashboard.json maps to project.dashboard; other files are kept verbatim. */
  async function readConfigDirectory(handle) {
    const out = {};
    let dir = null;
    try { dir = await handle.getDirectoryHandle('config'); } catch (err) { return out; }
    for await (const entry of dir.values()) {
      if (entry.kind !== 'file' || !/\.json$/i.test(entry.name)) continue;
      const file = await entry.getFile();
      try {
        out[entry.name] = JSON.parse(await file.text());
      } catch (err) {
        throw new Error('Cannot parse config/' + entry.name + ': ' + err.message);
      }
    }
    return out;
  }

  function assembleProject(config, documents, attachments, configFiles) {
    const project = Object.assign({}, config, { documents: documents, attachments: attachments });
    const extra = {};
    Object.keys(configFiles).forEach(function (name) {
      if (name === 'dashboard.json') project.dashboard = configFiles[name];
      else extra[name] = configFiles[name];
    });
    if (Object.keys(extra).length) project.configFiles = extra;
    return project;
  }

  async function loadProjectFromDirectory(handle) {
    let configHandle;
    try {
      configHandle = await handle.getFileHandle('project.json');
    } catch (err) {
      throw new Error('The selected folder does not contain project.json.');
    }
    const configFile = await configHandle.getFile();
    const config = JSON.parse(await configFile.text());

    if (Array.isArray(config.documents) && config.documents.length && typeof config.documents[0] === 'object') {
      return RM.importProject(config);
    }

    let docsDir = null;
    try { docsDir = await handle.getDirectoryHandle('documents'); } catch (err) { docsDir = null; }

    const docs = [];
    const names = Array.isArray(config.documents) ? config.documents : [];
    for (const name of names) {
      let fileHandle = null;
      if (docsDir) {
        try { fileHandle = await docsDir.getFileHandle(name); } catch (err) { fileHandle = null; }
      }
      if (!fileHandle) throw new Error('project.json lists "' + name + '", but documents/' + name + ' was not found.');
      const file = await fileHandle.getFile();
      try {
        docs.push(JSON.parse(await file.text()));
      } catch (err) {
        throw new Error('Cannot parse document file ' + name + ': ' + err.message);
      }
    }
    if (!docs.length) throw new Error('No document files were found in documents/.');

    const attachments = {};
    let attDir = null;
    try { attDir = await handle.getDirectoryHandle('attachments'); } catch (err) { attDir = null; }
    if (attDir) {
      for await (const entry of attDir.values()) {
        if (entry.kind !== 'file') continue;
        try {
          attachments[entry.name] = { data: await fileHandleToDataUrl(entry) };
        } catch (err) { /* ignore unreadable attachment */ }
      }
    }

    const configFiles = await readConfigDirectory(handle);
    return RM.importProject(assembleProject(config, docs, attachments, configFiles));
  }

  async function loadFolderFromFileList(fileList) {
    const files = Array.from(fileList || []);
    const projectFile = files.find(function (f) {
      return /(^|\/)project\.json$/i.test(f.webkitRelativePath || f.name);
    });
    if (!projectFile) throw new Error('The selected folder does not contain project.json.');

    const relative = projectFile.webkitRelativePath || projectFile.name;
    const base = relative.replace(/project\.json$/i, '');
    const folderName = base.replace(/\/$/, '') || 'Project';
    const config = JSON.parse(await RM.readFileAsText(projectFile));

    if (Array.isArray(config.documents) && config.documents.length && typeof config.documents[0] === 'object') {
      return Object.assign({ folderName: folderName }, RM.importProject(config));
    }

    const byPath = {};
    files.forEach(function (f) { byPath[(f.webkitRelativePath || f.name)] = f; });

    const docs = [];
    for (const name of config.documents || []) {
      const f = byPath[base + 'documents/' + name] || byPath['documents/' + name] || byPath[name];
      if (!f) throw new Error('project.json lists "' + name + '", but documents/' + name + ' was not found in the folder.');
      docs.push(JSON.parse(await RM.readFileAsText(f)));
    }
    if (!docs.length) throw new Error('No document files were found in documents/.');

    const attachments = {};
    const configFiles = {};
    for (const f of files) {
      const rel = f.webkitRelativePath || f.name;
      if (rel.startsWith(base + 'attachments/')) {
        try { attachments[f.name] = { data: await RM.readFileAsDataUrl(f) }; } catch (err) { /* ignore */ }
      } else if (rel.startsWith(base + 'config/') && /\.json$/i.test(f.name)) {
        try {
          configFiles[f.name] = JSON.parse(await RM.readFileAsText(f));
        } catch (err) {
          throw new Error('Cannot parse config/' + f.name + ': ' + err.message);
        }
      }
    }

    return Object.assign({ folderName: folderName }, RM.importProject(assembleProject(config, docs, attachments, configFiles)));
  }

  async function writeTextFile(dirHandle, name, text) {
    const handle = await dirHandle.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
  }

  async function writeBlobFile(dirHandle, name, blob) {
    const handle = await dirHandle.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
  }

  async function ensureGitAttributes(dirHandle) {
    let existing = '';
    try {
      const handle = await dirHandle.getFileHandle('.gitattributes');
      const file = await handle.getFile();
      existing = await file.text();
    } catch (err) {
      existing = '';
    }
    const lines = existing.split(/\r?\n/).map(function (line) { return line.trim(); });
    const wanted = ['*.json text eol=lf', '*.reqw text eol=lf'];
    const missing = wanted.filter(function (line) { return lines.indexOf(line) === -1; });
    if (!missing.length) return;
    let out = existing ? existing.replace(/\s*$/, '\n') : '# WishList: stable LF line endings for clean Git diffs\n';
    out += missing.join('\n') + '\n';
    await writeTextFile(dirHandle, '.gitattributes', out);
  }

  /* Signature of folder contents used to detect external working-copy changes. */
  async function computeFolderSignature(dirHandle) {
    if (!dirHandle) return '';
    const parts = [];
    async function walk(dir, prefix) {
      for await (const entry of dir.values()) {
        if (!entry || !entry.name) continue;
        if (entry.name === '.git' || entry.name === 'node_modules') continue;
        const path = prefix ? prefix + '/' + entry.name : entry.name;
        if (entry.kind === 'directory') {
          await walk(entry, path);
          continue;
        }
        let size = 0;
        let mtime = 0;
        try {
          const file = await entry.getFile();
          size = file.size || 0;
          mtime = file.lastModified || 0;
        } catch (err) { /* ignore unreadable file */ }
        parts.push(path + ':' + size + ':' + mtime);
      }
    }
    await walk(dirHandle, '');
    return parts.sort().join('|');
  }

  /* ---------------- remembered folder handles (IndexedDB) ---------------- */

  const HANDLE_DB = 'reqforge.handles';
  const HANDLE_STORE = 'handles';
  const HANDLE_KEY = 'folder';

  function openHandleDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB is not available in this browser.')); return; }
      const req = window.indexedDB.open(HANDLE_DB, 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(HANDLE_STORE)) {
          req.result.createObjectStore(HANDLE_STORE);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Folder handle storage cannot be opened.')); };
    });
  }

  function handleTx(mode, work) {
    return openHandleDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(HANDLE_STORE, mode);
        const request = work(tx.objectStore(HANDLE_STORE));
        tx.oncomplete = function () { db.close(); resolve(request ? request.result : undefined); };
        tx.onerror = function () { db.close(); reject(tx.error || new Error('Folder handle storage failed.')); };
        tx.onabort = function () { db.close(); reject(tx.error || new Error('Folder handle storage was aborted.')); };
      });
    });
  }

  function rememberFolderHandle(dirHandle) {
    if (!dirHandle) return Promise.resolve();
    return handleTx('readwrite', function (store) {
      return store.put({ handle: dirHandle, name: dirHandle.name || '', rememberedOn: RM.now() }, HANDLE_KEY);
    }).catch(function () { return null; });
  }

  function recallFolderHandle() {
    return handleTx('readonly', function (store) { return store.get(HANDLE_KEY); })
      .catch(function () { return null; });
  }

  function forgetFolderHandle() {
    return handleTx('readwrite', function (store) { return store.delete(HANDLE_KEY); })
      .catch(function () { return null; });
  }

  async function saveFolder(project, dirHandle) {
    if (!dirHandle) throw new Error('No folder is open.');
    if (dirHandle.queryPermission) {
      const permission = await dirHandle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted' && dirHandle.requestPermission) {
        const requested = await dirHandle.requestPermission({ mode: 'readwrite' });
        if (requested !== 'granted') throw new Error('Write permission for the project folder was denied.');
      }
    }

    const config = folderConfig(project);
    await writeTextFile(dirHandle, 'project.json', pretty(config));
    await ensureGitAttributes(dirHandle);

    const docsDir = await dirHandle.getDirectoryHandle('documents', { create: true });
    const expected = new Set();
    for (const doc of project.documents) {
      const name = docFilename(doc);
      expected.add(name);
      await writeTextFile(docsDir, name, pretty(doc));
    }
    // Remove stale document JSON files so the folder mirrors the project exactly.
    for await (const entry of docsDir.values()) {
      if (entry.kind === 'file' && /\.json$/i.test(entry.name) && !expected.has(entry.name)) {
        try { await docsDir.removeEntry(entry.name); } catch (err) { /* ignore */ }
      }
    }

    const attachments = project.attachments || {};
    const ids = Object.keys(attachments);
    if (ids.length) {
      const attDir = await dirHandle.getDirectoryHandle('attachments', { create: true });
      for (const id of ids) {
        const dataUrl = attachments[id] && attachments[id].data;
        if (!dataUrl) continue;
        try { await writeBlobFile(attDir, RM.safeFilename(id, 'attachment'), RM.dataUrlToBlob(dataUrl)); } catch (err) { /* ignore */ }
      }
    }

    const configFiles = Object.assign({}, project.configFiles || {});
    if (project.dashboard) configFiles['dashboard.json'] = project.dashboard;
    const configNames = Object.keys(configFiles);
    if (configNames.length) {
      const configDir = await dirHandle.getDirectoryHandle('config', { create: true });
      for (const name of configNames) {
        await writeTextFile(configDir, name, pretty(configFiles[name]));
      }
    }

    return config;
  }

  async function saveFolderAs(project) {
    if (typeof window.showDirectoryPicker !== 'function') {
      throw new Error('This browser does not support writing folders directly. Use Save As File instead.');
    }
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await saveFolder(project, handle);
    return { handle: handle, folderName: handle.name };
  }

  /* ---------------- exports ---------------- */

  function docById(project, id) {
    return (project.documents || []).find(function (d) { return d.id === id; }) || null;
  }

  const linkTargetInfo = RM.linkTargetInfo;

  function collectIncoming(project, doc, obj) {
    const fullId = doc.id + '-' + obj.id;
    return RM.incomingLinks(project, fullId).map(function (entry) {
      const cfg = RM.linkTypeConfig(project, entry.type);
      return {
        direction: 'in',
        type: entry.type,
        label: cfg.target || cfg.name,
        sourceId: doc.id + '-' + entry.sourceObj.id,
        sourceTitle: RM.objectTitle(entry.sourceObj),
        suspect: RM.isSuspect(entry.link, obj)
      };
    });
  }

  function attributesTable(project, doc, obj) {
    const defs = RM.docAttrDefs(doc);
    const rows = [];
    defs.forEach(function (def) {
      const value = RM.attrLabel(def, obj[def.id]);
      if (value) rows.push('<tr><th>' + RM.escapeHtml(def.name || def.id) + '</th><td>' + RM.escapeHtml(value) + '</td></tr>');
    });
    if (!rows.length) return '';
    return '<table class="attrs"><tbody>' + rows.join('') + '</tbody></table>';
  }

  function requirementLinksHtml(project, doc, obj) {
    const parts = [];
    Object.keys(obj.links || {}).forEach(function (type) {
      const cfg = RM.linkTypeConfig(project, type);
      (obj.links[type] || []).forEach(function (link) {
        const info = linkTargetInfo(project, link);
        parts.push('<li><span class="lk">' + RM.escapeHtml(cfg.source || cfg.name) + '</span> ' +
          '<span class="ref">' + RM.escapeHtml(info.id) + '</span> ' + RM.escapeHtml(info.title) +
          (info.suspect ? ' <span class="suspect">suspect</span>' : '') + '</li>');
      });
    });
    collectIncoming(project, doc, obj).forEach(function (inc) {
      parts.push('<li><span class="lk">' + RM.escapeHtml(inc.label) + '</span> ' +
        '<span class="ref">' + RM.escapeHtml(inc.sourceId) + '</span> ' + RM.escapeHtml(inc.sourceTitle) +
        (inc.suspect ? ' <span class="suspect">suspect</span>' : '') + '</li>');
    });
    if (!parts.length) return '';
    return '<div class="links"><h5>Traceability</h5><ul>' + parts.join('') + '</ul></div>';
  }

  function renderDocTree(project, doc) {
    const html = [];
    function walk(list, depth) {
      (list || []).forEach(function (obj) {
        if (obj.deleted === true) return;
        if (obj.heading) {
          const level = Math.min(2 + depth, 5);
          html.push('<h' + level + ' id="' + RM.escapeHtml(doc.id + '-' + obj.id) + '">' +
            RM.escapeHtml(obj.heading) + '</h' + level + '>');
          if (obj.text) html.push('<div class="section-text">' + RM.sanitizeHtml(obj.text) + '</div>');
        } else {
          const id = doc.id + '-' + obj.id;
          html.push('<article class="req" id="' + RM.escapeHtml(id) + '">');
          html.push('<div class="req-head"><span class="req-id">' + RM.escapeHtml(id) + '</span>');
          const def = RM.statusAttr(doc);
          if (def && obj[def.id]) {
            html.push('<span class="badge tone-' + RM.statusTone(obj[def.id]) + '">' +
              RM.escapeHtml(RM.attrLabel(def, obj[def.id])) + '</span>');
          }
          html.push('</div>');
          html.push('<div class="req-body">' + RM.sanitizeHtml(obj.text || '') + '</div>');
          html.push(attributesTable(project, doc, obj));
          html.push(requirementLinksHtml(project, doc, obj));
          const attachments = (obj.attachments || []).filter(function (id) { return project.attachments[id]; });
          if (attachments.length) {
            html.push('<div class="attachments">');
            attachments.forEach(function (id) {
              const data = project.attachments[id].data;
              if (RM.isImageDataUrl(data)) {
                html.push('<figure><img src="' + RM.escapeHtml(data) + '" alt="' + RM.escapeHtml(id) + '"><figcaption>' + RM.escapeHtml(id) + '</figcaption></figure>');
              } else {
                html.push('<p class="file">📎 ' + RM.escapeHtml(id) + '</p>');
              }
            });
            html.push('</div>');
          }
          html.push('</article>');
        }
        if (obj.children && obj.children.length) walk(obj.children, depth + 1);
      });
    }
    walk(doc.data, 0);
    return html.join('\n');
  }

  function exportHtml(project, docIds, opts) {
    const o = Object.assign({ cover: true, toc: true, pageBreaks: true, footer: true }, opts || {});
    const ids = docIds && docIds.length ? docIds : project.documents.map(function (d) { return d.id; });
    const docs = ids.map(function (id) { return docById(project, id); }).filter(Boolean);
    const generated = RM.formatDateTime(RM.now());
    const toc = docs.map(function (doc) {
      return '<li><a href="#doc-' + RM.escapeHtml(doc.id) + '">' + RM.escapeHtml(doc.name) +
        ' <span class="muted">(' + RM.escapeHtml(doc.id) + ')</span></a></li>';
    }).join('');
    const body = docs.map(function (doc) {
      return '<section class="doc" id="doc-' + RM.escapeHtml(doc.id) + '">' +
        '<header class="doc-head"><div class="doc-kicker">Document ' + RM.escapeHtml(doc.id) + '</div>' +
        '<h1>' + RM.escapeHtml(doc.name) + '</h1></header>' +
        renderDocTree(project, doc) + '</section>';
    }).join('\n');
    const cover = o.cover
      ? '<header class="cover"><div class="cover-mark">WishList</div>' +
        '<h1>' + RM.escapeHtml(project.id) + '</h1>' +
        '<p class="lede">' + RM.escapeHtml(project.description || '') + '</p>' +
        '<dl class="meta"><div><dt>Project</dt><dd>' + RM.escapeHtml(project.id) + '</dd></div>' +
        '<div><dt>Documents</dt><dd>' + docs.length + '</dd></div>' +
        '<div><dt>Generated</dt><dd>' + RM.escapeHtml(generated) + '</dd></div></dl></header>'
      : '';
    const contents = o.toc ? '<nav class="toc"><h2>Contents</h2><ol>' + toc + '</ol></nav>' : '';
    const footer = o.footer
      ? '<footer class="report-foot">Generated by WishList — Git-native requirements management. ' +
        'Data format compatible with ReqView 2.22.</footer>'
      : '';
    const bodyClass = o.pageBreaks ? ' class="page-breaks"' : '';
    return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + RM.escapeHtml(project.id) + ' — Requirements Specification</title>' +
      '<style>' + reportCss(o) + '</style></head><body' + bodyClass + '>' +
      cover + contents + '<main>' + body + '</main>' + footer +
      '</body></html>';
  }

  function reportCss(options) {
    const o = options || {};
    const pageBreaks = o.pageBreaks !== false;
    const printRules = [
      'body{background:#fff}',
      'main,.toc{border:0;max-width:none;padding:0;margin:0}',
      '.cover{print-color-adjust:exact;-webkit-print-color-adjust:exact}',
      '.req,.attrs,.links,.section-text,.attachments figure,tr,img{break-inside:avoid}',
      'h2,h3,h4,h5,.doc-head{break-after:avoid}',
      '.req-body{orphans:3;widows:3}',
      pageBreaks ? '.page-breaks .cover{break-after:page}.page-breaks .toc{break-after:page}.page-breaks main .doc + .doc{break-before:page}' : '',
      '@page{margin:16mm}'
    ].join('');
    return [
      ':root{--ink:#1e293b;--muted:#64748b;--line:#e2e8f0;--accent:#2563eb;--bg:#fff}',
      '*{box-sizing:border-box}',
      'body{margin:0;background:#f1f5f9;color:var(--ink);font:15px/1.6 "Segoe UI",system-ui,-apple-system,sans-serif}',
      '.cover{background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#fff;padding:72px 9vw 56px}',
      '.cover-mark{font-size:13px;letter-spacing:.22em;text-transform:uppercase;color:#93c5fd;font-weight:700}',
      '.cover h1{font-size:44px;margin:12px 0 8px;letter-spacing:-.02em}',
      '.lede{max-width:720px;color:#cbd5e1;font-size:17px}',
      '.meta{display:flex;gap:40px;margin:32px 0 0;flex-wrap:wrap}',
      '.meta div{margin:0}.meta dt{font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:#93c5fd}',
      '.meta dd{margin:4px 0 0;font-weight:600}',
      '.toc{background:#fff;margin:32px auto;padding:24px 9vw;max-width:1180px;border:1px solid var(--line);border-radius:10px}',
      '.toc h2{margin:0 0 8px;font-size:15px;text-transform:uppercase;letter-spacing:.12em;color:var(--muted)}',
      '.toc ol{margin:0;padding-left:20px}.toc a{color:var(--accent);text-decoration:none}',
      'main{max-width:1180px;margin:0 auto 48px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:40px 9vw 72px}',
      '.doc{margin-bottom:64px}.doc-head{border-bottom:2px solid var(--ink);padding-bottom:12px;margin-bottom:24px}',
      '.doc-kicker{font-size:11px;text-transform:uppercase;letter-spacing:.16em;color:var(--muted);font-weight:700}',
      '.doc-head h1{font-size:30px;margin:6px 0 0}',
      'h2,h3,h4,h5{line-height:1.3;margin:30px 0 10px}',
      'h2{font-size:22px}h3{font-size:18px}h4{font-size:16px}h5{font-size:14px}',
      '.section-text{color:var(--muted);margin:-4px 0 16px}',
      '.req{border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:8px;padding:14px 18px;margin:14px 0;background:#fbfdff}',
      '.req-head{display:flex;align-items:center;gap:10px;margin-bottom:6px}',
      '.req-id{font:600 13px ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--accent)}',
      '.badge{font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:#e2e8f0;color:#475569}',
      '.tone-green{background:#dcfce7;color:#15803d}.tone-red{background:#fee2e2;color:#b91c1c}',
      '.tone-amber{background:#fef3c7;color:#b45309}.tone-blue{background:#dbeafe;color:#1d4ed8}.tone-gray{background:#e2e8f0;color:#475569}',
      '.req-body{white-space:normal}.req-body p{margin:8px 0}',
      '.req-body code{background:#eef2ff;padding:1px 5px;border-radius:4px;font-size:13px}',
      '.attrs{border-collapse:collapse;margin:12px 0 0;font-size:13px}',
      '.attrs th{text-align:left;font-weight:600;color:var(--muted);padding:3px 16px 3px 0;vertical-align:top;white-space:nowrap}',
      '.attrs td{padding:3px 0;color:var(--ink)}',
      '.links{margin-top:12px;border-top:1px dashed var(--line);padding-top:8px}',
      '.links h5{margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted)}',
      '.links ul{margin:0;padding:0;list-style:none;font-size:13px}',
      '.links li{padding:2px 0;color:#334155}.links .lk{color:var(--muted)}.links .ref{font-family:ui-monospace,Consolas,monospace;color:var(--accent)}',
      '.suspect{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#b45309;background:#fef3c7;padding:1px 6px;border-radius:999px}',
      '.attachments{margin-top:14px}.attachments figure{margin:10px 0;max-width:640px}',
      '.attachments img{max-width:100%;border:1px solid var(--line);border-radius:6px}',
      'figcaption{font-size:11px;color:var(--muted);margin-top:4px}',
      '.report-foot{max-width:1180px;margin:0 auto 48px;padding:0 9vw;color:var(--muted);font-size:12px}',
      '.muted{color:var(--muted)}',
      '@media print{' + printRules + '}'
    ].join('\n');
  }

  function collectDocRows(project, doc) {
    const rows = [];
    const defs = RM.docAttrDefs(doc);
    function walk(list, depth, path) {
      (list || []).forEach(function (obj) {
        if (obj.deleted === true) return;
        const nextPath = obj.heading ? path.concat([obj.heading]) : path;
        rows.push({ obj: obj, depth: depth, path: nextPath });
        if (obj.children) walk(obj.children, depth + 1, nextPath);
      });
    }
    walk(doc.data, 0, []);
    const attrNames = defs.map(function (d) { return d.name || d.id; });
    return { rows: rows, defs: defs, attrNames: attrNames };
  }

  function exportCsv(project, docIds) {
    const ids = docIds && docIds.length ? docIds : project.documents.map(function (d) { return d.id; });
    const docs = ids.map(function (id) { return docById(project, id); }).filter(Boolean);
    const header = ['Document', 'Document Name', 'ID', 'Level', 'Section Path', 'Heading', 'Text'];
    const attrNames = [];
    docs.forEach(function (doc) {
      RM.docAttrDefs(doc).forEach(function (def) {
        const name = def.name || def.id;
        if (!attrNames.includes(name)) attrNames.push(name);
      });
    });
    header.push.apply(header, attrNames);
    header.push('Outgoing Links', 'Incoming Links', 'Suspect Links');

    const lines = [header.map(RM.csvCell).join(',')];
    docs.forEach(function (doc) {
      const info = collectDocRows(project, doc);
      info.rows.forEach(function (row) {
        const obj = row.obj;
        const values = [
          doc.id,
          doc.name,
          obj.heading ? '' : doc.id + '-' + obj.id,
          row.depth + 1,
          row.path.join(' / '),
          obj.heading || '',
          RM.stripHtml(obj.text || '')
        ];
        attrNames.forEach(function (name) {
          const def = info.defs.find(function (d) { return (d.name || d.id) === name; });
          values.push(def ? RM.attrLabel(def, obj[def.id]) : '');
        });
        const outgoing = [];
        const suspect = [];
        Object.keys(obj.links || {}).forEach(function (type) {
          const cfg = RM.linkTypeConfig(project, type);
          (obj.links[type] || []).forEach(function (link) {
            const id = RM.linkTargetId(link);
            outgoing.push(cfg.name + ': ' + id);
            const found = RM.findObject(project, id);
            if (found && RM.isSuspect(link, found.obj)) suspect.push(id);
          });
        });
        const incoming = collectIncoming(project, doc, obj).map(function (inc) { return inc.type + ': ' + inc.sourceId; });
        values.push(outgoing.join('; '), incoming.join('; '), suspect.join('; '));
        lines.push(values.map(RM.csvCell).join(','));
      });
    });
    return '\ufeff' + lines.join('\r\n');
  }

  function exportMarkdown(project, docIds, options) {
    const o = Object.assign({ toc: true }, options || {});
    const ids = docIds && docIds.length ? docIds : project.documents.map(function (d) { return d.id; });
    const docs = ids.map(function (id) { return docById(project, id); }).filter(Boolean);
    const out = ['# ' + project.id, '', project.description || '', '',
      '_Generated by WishList on ' + RM.formatDateTime(RM.now()) + '_', ''];
    if (o.toc && docs.length > 1) {
      out.push('## Contents', '');
      docs.forEach(function (doc) { out.push('- ' + doc.name + ' (' + doc.id + ')'); });
      out.push('');
    }

    docs.forEach(function (doc) {
      out.push('---', '', '# ' + doc.name + ' (' + doc.id + ')', '');
      function walk(list, depth) {
        (list || []).forEach(function (obj) {
          if (obj.deleted === true) return;
          if (obj.heading) {
            out.push('', '#'.repeat(Math.min(depth + 2, 6)) + ' ' + obj.heading, '');
            if (obj.text) out.push(RM.stripHtml(obj.text), '');
          } else {
            out.push('**[`' + doc.id + '-' + obj.id + '`]** ' + RM.stripHtml(obj.text || ''), '');
            const defs = RM.docAttrDefs(doc);
            const attrs = defs.map(function (def) {
              const value = RM.attrLabel(def, obj[def.id]);
              return value ? '- **' + (def.name || def.id) + ':** ' + value : null;
            }).filter(Boolean);
            if (attrs.length) out.push(attrs.join('\n'), '');
            const links = [];
            Object.keys(obj.links || {}).forEach(function (type) {
              const cfg = RM.linkTypeConfig(project, type);
              (obj.links[type] || []).forEach(function (link) {
                const info = linkTargetInfo(project, link);
                links.push('- ' + cfg.source + ': `' + info.id + '` ' + info.title);
              });
            });
            collectIncoming(project, doc, obj).forEach(function (inc) {
              links.push('- ' + inc.label + ': `' + inc.sourceId + '` ' + inc.sourceTitle);
            });
            if (links.length) out.push('**Traceability**', '', links.join('\n'), '');
          }
          if (obj.children) walk(obj.children, depth + 1);
        });
      }
      walk(doc.data, 0);
    });
    return out.join('\n');
  }

  function exportMatrixCsv(project, matrix) {
    const data = RM.matrixData(project, matrix || {});
    if (!data.sourceDoc || !data.targetDoc) return '\ufeff';
    const header = ['Source ID', 'Source Title'].concat(data.targetObjs.map(function (obj) {
      return data.targetDoc.id + '-' + obj.id + ' ' + RM.truncate(RM.objectTitle(obj), 60);
    }));
    const lines = [header.map(RM.csvCell).join(',')];
    data.sourceObjs.forEach(function (obj) {
      const ref = data.sourceDoc.id + '-' + obj.id;
      const row = [ref, RM.objectTitle(obj)];
      data.targetObjs.forEach(function (target) {
        const targetRef = data.targetDoc.id + '-' + target.id;
        row.push(RM.hasLink(obj, data.type, targetRef) ? 'X' : '');
      });
      lines.push(row.map(RM.csvCell).join(','));
    });
    return '\ufeff' + lines.join('\r\n');
  }

  function dashboardHtml(project) {
    const stats = RM.projectStats(project);
    const cards = [
      ['Documents', stats.documents],
      ['Objects', stats.objects],
      ['Requirements', stats.requirements],
      ['Traceability links', stats.links],
      ['Suspect links', stats.suspect]
    ].map(function (pair) {
      return '<div class="card"><div class="num">' + pair[1] + '</div><div class="lbl">' + pair[0] + '</div></div>';
    }).join('');
    return '<!doctype html><html><head><meta charset="utf-8"><title>' + RM.escapeHtml(project.id) + ' — Dashboard</title>' +
      '<style>' + reportCss() + '.cards{display:flex;gap:16px;flex-wrap:wrap;margin:24px 0}.card{border:1px solid var(--line);border-radius:10px;padding:16px 20px;min-width:150px;background:#fff}.card .num{font-size:28px;font-weight:700}.card .lbl{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.08em}</style></head><body>' +
      '<main><h1>' + RM.escapeHtml(project.id) + ' — Dashboard</h1><p>' + RM.escapeHtml(project.description || '') + '</p><div class="cards">' + cards + '</div>' +
      '<p class="muted">Generated ' + RM.escapeHtml(RM.formatDateTime(RM.now())) + '</p></main></body></html>';
  }

  RM.IO = {
    serializeProject: serializeProject,
    folderConfig: folderConfig,
    downloadProject: downloadProject,
    loadProjectText: loadProjectText,
    openFolder: openFolder,
    loadProjectFromDirectory: loadProjectFromDirectory,
    loadFolderFromFileList: loadFolderFromFileList,
    saveFolder: saveFolder,
    saveFolderAs: saveFolderAs,
    exportHtml: exportHtml,
    exportCsv: exportCsv,
    exportMarkdown: exportMarkdown,
    exportMatrixCsv: exportMatrixCsv,
    dashboardHtml: dashboardHtml,
    reportCss: reportCss,
    computeFolderSignature: computeFolderSignature,
    rememberFolderHandle: rememberFolderHandle,
    recallFolderHandle: recallFolderHandle,
    forgetFolderHandle: forgetFolderHandle,
    linkTargetInfo: linkTargetInfo,
    collectIncoming: collectIncoming
  };
})();
