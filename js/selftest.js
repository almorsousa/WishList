/* WishList — built-in self-tests, exposed as RM.SelfTests (run from Help → About). */
(function () {
  'use strict';
  const RM = window.RM;
  const tests = [];

  function test(name, fn) { tests.push({ name: name, fn: fn }); }

  function assert(condition, message) {
    if (!condition) throw new Error(message || 'assertion failed');
  }

  function assertEqual(actual, expected, message) {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) throw new Error((message ? message + ': ' : '') + 'expected ' + b + ' but got ' + a);
  }

  function assertThrows(fn, pattern) {
    let error = null;
    try { fn(); } catch (err) { error = err; }
    assert(error, 'expected an error matching ' + pattern);
    assert(pattern.test(error.message), 'error "' + error.message + '" does not match ' + pattern);
  }

  async function assertRejects(promise, pattern) {
    let error = null;
    try { await promise; } catch (err) { error = err; }
    assert(error, 'expected an error matching ' + pattern);
    assert(pattern.test(error.message), 'error "' + error.message + '" does not match ' + pattern);
  }

  function sampleRaw() {
    return JSON.parse(JSON.stringify(RM.buildSampleProject()));
  }

  function project(documents, extra) {
    return Object.assign({
      id: 'T',
      description: 'self-test',
      documents: documents,
      traceability: RM.defaultTraceability(),
      metadata: { format: '2.22' }
    }, extra || {});
  }

  function doc(id, data, attributes) {
    return { id: id, name: id + ' document', attributes: attributes || {}, data: data || [] };
  }

  function fakeFile(name, text, relativePath) {
    const file = new File([text], name, { type: 'application/json' });
    Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
    return file;
  }

  /* In-memory stand-in for the File System Access API, enough for saveFolder and loadProjectFromDirectory. */
  function fileHandleFor(record) {
    return {
      kind: 'file',
      name: record.name,
      getFile: async function () { return new File([record.content], record.name); },
      createWritable: async function () {
        return {
          write: async function (data) { record.content = typeof data === 'string' ? data : await data.text(); },
          close: async function () {}
        };
      }
    };
  }

  function memoryDir(name) {
    const entries = new Map();
    return {
      kind: 'directory',
      name: name,
      entries: entries,
      getFileHandle: async function (fileName, opts) {
        let record = entries.get(fileName);
        if (!record) {
          if (!(opts && opts.create)) throw new Error('NotFound: ' + fileName);
          record = { kind: 'file', name: fileName, content: '' };
          entries.set(fileName, record);
        }
        return fileHandleFor(record);
      },
      getDirectoryHandle: async function (dirName, opts) {
        let sub = entries.get(dirName);
        if (!sub) {
          if (!(opts && opts.create)) throw new Error('NotFound: ' + dirName);
          sub = memoryDir(dirName);
          entries.set(dirName, sub);
        }
        return sub;
      },
      removeEntry: async function (fileName) { entries.delete(fileName); },
      values: async function* () {
        for (const record of Array.from(entries.values())) {
          yield record.kind === 'directory' ? record : fileHandleFor(record);
        }
      }
    };
  }

  /* ---------------- utilities and sanitizer ---------------- */

  test('CSV cells neutralize spreadsheet formulas', function () {
    assertEqual(RM.csvCell('=1+1'), "'=1+1");
    assertEqual(RM.csvCell('@SUM(A1)'), "'@SUM(A1)");
    assertEqual(RM.csvCell('-42.5'), '-42.5');
    assertEqual(RM.csvCell('plain text'), 'plain text');
  });

  test('sanitizer removes scripts and event handlers', function () {
    const out = RM.sanitizeHtml('<p onclick="x()">ok</p><script>alert(1)</script><img src="x" onerror="alert(2)">');
    assert(out.indexOf('<p>ok</p>') !== -1, 'paragraph text lost: ' + out);
    assert(!/<script/i.test(out) && !/onclick|onerror/i.test(out), 'unsafe markup kept: ' + out);
  });

  /* ---------------- model ---------------- */

  test('normalizeProject is idempotent', function () {
    const once = RM.normalizeProject(sampleRaw());
    const twice = RM.normalizeProject(once);
    assertEqual(twice, once);
  });

  test('DEMO project imports without repairs', function () {
    const result = RM.importProject(sampleRaw());
    assertEqual(result.report.repairs, [], 'repairs');
    assertEqual(result.project.documents.length, 5, 'documents');
  });

  test('history is recorded only when saveHistory is on', function () {
    const obj = {};
    RM.pushHistory({ metadata: { saveHistory: false } }, obj, null, { attributesChanged: {} });
    assertEqual(obj.history, undefined, 'history written while disabled');
    RM.pushHistory({ metadata: { saveHistory: true } }, obj, null, { attributesChanged: {} });
    assertEqual(obj.history.length, 1, 'history not written while enabled');
  });

  test('createObject honours saveHistory', function () {
    const d = RM.normalizeProject(project([doc('D', [])])).documents[0];
    const off = RM.createObject(d, { text: 'x' }, null, null, { metadata: { saveHistory: false } });
    assertEqual(off.history, [], 'history while disabled');
    const on = RM.createObject(d, { text: 'y' }, null, null, { metadata: { saveHistory: true } });
    assertEqual(on.history[0].structureAction, 'Create', 'create entry');
  });

  test('history labels use ReqView structure actions', function () {
    assertEqual(RM.historySummary({ structureAction: 'SwapUp' }), 'Moved object up');
    assertEqual(RM.historySummary({ structureAction: 'Demote' }), 'Demoted object');
    assertEqual(RM.historySummary({ attributesChanged: { deleted: { old: true, new: false } } }), 'Restored deleted object');
  });

  test('enum defaults from templates apply to new objects', function () {
    const d = RM.newDocument({ id: 'SRS', name: 'SRS', attributes: RM.attributeTemplates.srs() });
    const obj = RM.createObject(d, { text: 'The system shall log in.' }, null, null, null);
    assertEqual(obj.status, 'Draft', 'status');
    assertEqual(obj.type, 'FR', 'type');
    assertEqual(obj.priority, 'Should', 'priority');
    assertEqual(obj.verification, 'Test', 'verification');
  });

  test('removeDocument removes links to every object and refuses the last document', function () {
    const p = RM.normalizeProject(project([
      doc('A', [{ id: '1', heading: 'Section', children: [{ id: '2', text: 'child' }] }]),
      doc('B', [
        { id: '1', text: 'links into A', links: { satisfy: ['A-2'] } },
        { id: '2', text: 'links into A', links: { verify: ['A-1'] } }
      ])
    ]));
    assert(RM.removeDocument(p, 'A'), 'removal refused');
    assertEqual(p.documents.map(function (d) { return d.id; }), ['B'], 'remaining documents');
    assertEqual(RM.allObjects(p).filter(function (e) { return e.obj.links; }).length, 0, 'dangling links left');
    assertEqual(RM.removeDocument(p, 'B'), false, 'last document removed');
  });

  test('deleted objects stay listed but leave the statistics', function () {
    const p = RM.normalizeProject(project([doc('D', [
      { id: '1', text: 'live' },
      { id: '2', text: 'gone', deleted: true },
      { id: '3', heading: 'Section', deleted: true, children: [{ id: '4', text: 'inside a deleted section' }] }
    ])]));
    const stats = RM.docStats(p.documents[0]);
    assertEqual(stats.requirements, 1, 'live requirements');
    assertEqual(stats.total, 1, 'live objects');
    assertEqual(RM.countObjects(p.documents[0]), 4, 'listed objects');
    assert(RM.deletedKeys(p.documents[0]).has('D:4'), 'child of a deleted section is not marked deleted');
  });

  test('suspect list skips deleted sources', function () {
    const p = RM.normalizeProject(project([doc('D', [
      { id: '1', text: 'target', history: [{ changedOn: '2025-06-01T00:00:00.000Z' }] },
      { id: '2', text: 'live source', links: { satisfy: [{ target: 'D-1', suspectClearedOn: '2025-01-01T00:00:00.000Z' }] } },
      { id: '3', text: 'deleted source', deleted: true, links: { satisfy: [{ target: 'D-1', suspectClearedOn: '2025-01-01T00:00:00.000Z' }] } }
    ])]));
    const list = RM.suspectEntries(p);
    assertEqual(list.length, 1, 'entries');
    assertEqual(list[0].sourceRef, 'D-2', 'source');
    assertEqual(list[0].targetRef, 'D-1', 'target');
  });

  /* ---------------- import pipeline ---------------- */

  test('reserved attribute IDs are dropped and reported', function () {
    const raw = project([doc('D', [{ id: '1', text: 'x' }], {
      text: { type: 'string', name: 'Text' },
      status: { type: 'string', name: 'Status' }
    })]);
    const result = RM.importProject(raw);
    assertEqual(Object.keys(result.project.documents[0].attributes), ['status'], 'attributes kept');
    assert(result.report.repairs.some(function (r) { return /"text"/.test(r); }), 'repair not reported');
  });

  test('duplicate document IDs are rejected', function () {
    assertThrows(function () { RM.importProject(project([doc('D', []), doc('D', [])])); }, /share the ID "D"/);
  });

  test('a project without documents is rejected', function () {
    assertThrows(function () { RM.importProject(project([])); }, /does not contain any documents/);
  });

  test('a document whose data is not a list is rejected', function () {
    assertThrows(function () { RM.importProject(project([{ id: 'D', name: 'D', data: 'nope' }])); }, /not a list/);
  });

  test('duplicate object IDs are renumbered and reported', function () {
    const result = RM.importProject(project([doc('D', [{ id: '1', text: 'a' }, { id: '1', text: 'b' }])]));
    const ids = result.project.documents[0].data.map(function (o) { return o.id; });
    assertEqual(ids[0], '1', 'first object keeps its ID');
    assert(ids[1] !== '1', 'second object keeps the duplicate ID');
    assert(result.report.repairs.some(function (r) { return /duplicate ID D-1/.test(r); }), 'repair not reported');
  });

  test('objects without an ID receive one', function () {
    const result = RM.importProject(project([doc('D', [{ text: 'no id' }])]));
    assert(result.project.documents[0].data[0].id, 'no ID assigned');
  });

  test('links to missing objects are removed and reported', function () {
    const result = RM.importProject(project([doc('D', [
      { id: '1', text: 'a', links: { satisfy: ['D-2', 'X-9'] } },
      { id: '2', text: 'b' }
    ])]));
    assertEqual(result.project.documents[0].data[0].links.satisfy, ['D-2'], 'kept links');
    assert(result.report.repairs.some(function (r) { return /Removed 1 link/.test(r); }), 'repair not reported');
  });

  test('attachment references without a file are removed and reported', function () {
    const result = RM.importProject(project([doc('D', [{ id: '1', text: 'a', attachments: ['missing.png'] }])]));
    assertEqual(result.project.documents[0].data[0].attachments, [], 'reference kept');
    assert(result.report.repairs.some(function (r) { return /attachment reference/.test(r); }), 'repair not reported');
  });

  test('enum values that are not defined are reported as warnings', function () {
    const result = RM.importProject(project([doc('D', [{ id: '1', text: 'a', status: 'Maybe' }], {
      status: { type: 'enum', name: 'Status', values: [{ key: 'Draft' }] }
    })]));
    assert(result.report.warnings.some(function (w) { return /Maybe/.test(w); }), 'warning not reported');
  });

  test('invalid JSON and non-ReqView JSON are rejected by loadProjectText', function () {
    assertThrows(function () { RM.IO.loadProjectText('{ nope'); }, /not valid JSON/);
    assertThrows(function () { RM.IO.loadProjectText('{"hello":"world"}'); }, /Not a ReqView/);
  });

  test('loadProjectText rejects duplicate document IDs', function () {
    assertThrows(function () {
      RM.IO.loadProjectText(JSON.stringify(project([doc('D', []), doc('D', [])])));
    }, /share the ID/);
  });

  /* ---------------- folders ---------------- */

  test('folder loader reads config/dashboard.json and keeps other config files', async function () {
    const config = { id: 'FOLDER', description: 'd', documents: ['D.json'], traceability: RM.defaultTraceability(), metadata: { format: '2.22' } };
    const result = await RM.IO.loadFolderFromFileList([
      fakeFile('project.json', JSON.stringify(config), 'FOLDER/project.json'),
      fakeFile('D.json', JSON.stringify(doc('D', [{ id: '1', text: 'x' }])), 'FOLDER/documents/D.json'),
      fakeFile('dashboard.json', JSON.stringify({ widgets: [{ type: 'coverage' }] }), 'FOLDER/config/dashboard.json'),
      fakeFile('vendor.json', JSON.stringify({ kept: true }), 'FOLDER/config/vendor.json')
    ]);
    assertEqual(result.project.dashboard, { widgets: [{ type: 'coverage' }] }, 'dashboard');
    assertEqual(result.project.configFiles, { 'vendor.json': { kept: true } }, 'other config');
    assertEqual(result.folderName, 'FOLDER', 'folder name');
  });

  test('folder loader rejects duplicate document IDs', async function () {
    const config = { id: 'FOLDER', description: 'd', documents: ['A.json', 'B.json'], traceability: RM.defaultTraceability(), metadata: { format: '2.22' } };
    await assertRejects(RM.IO.loadFolderFromFileList([
      fakeFile('project.json', JSON.stringify(config), 'FOLDER/project.json'),
      fakeFile('A.json', JSON.stringify(doc('D', [])), 'FOLDER/documents/A.json'),
      fakeFile('B.json', JSON.stringify(doc('D', [])), 'FOLDER/documents/B.json')
    ]), /share the ID "D"/);
  });

  test('folder save and load round-trip the dashboard and config files', async function () {
    const project = RM.normalizeProject(sampleRaw());
    project.dashboard = { widgets: [{ type: 'coverage' }] };
    project.configFiles = { 'vendor.json': { kept: true } };
    const root = memoryDir('FOLDER');
    await RM.IO.saveFolder(project, root);
    const config = root.entries.get('config');
    assert(config, 'config directory not written');
    assertEqual(JSON.parse(config.entries.get('dashboard.json').content), { widgets: [{ type: 'coverage' }] }, 'dashboard file');
    assertEqual(JSON.parse(config.entries.get('vendor.json').content), { kept: true }, 'other config file');
    const loaded = await RM.IO.loadProjectFromDirectory(root);
    assertEqual(loaded.project.dashboard, project.dashboard, 'dashboard after load');
    assertEqual(loaded.project.configFiles, project.configFiles, 'config files after load');
  });

  test('.reqw output never contains configFiles', function () {
    const project = RM.normalizeProject(sampleRaw());
    project.dashboard = { widgets: [] };
    project.configFiles = { 'vendor.json': { kept: true } };
    const text = RM.IO.serializeProject(project);
    assert(text.indexOf('"configFiles"') === -1, 'configFiles written to .reqw');
    assert(text.indexOf('"dashboard"') !== -1, 'dashboard missing from .reqw');
  });

  /* ---------------- exporters ---------------- */

  test('CSV export has a BOM and only CRLF line endings', function () {
    const csv = RM.IO.exportCsv(RM.normalizeProject(sampleRaw()));
    assert(csv.charCodeAt(0) === 0xFEFF, 'BOM missing');
    assertEqual(csv.split('\n').length - 1, csv.split('\r\n').length - 1, 'bare LF line endings');
  });

  test('HTML export leaves out deleted objects and has no scripts or handlers', function () {
    const html = RM.IO.exportHtml(RM.normalizeProject(project([doc('D', [
      { id: '1', heading: 'Visible section' },
      { id: '2', text: 'SECRET DELETED TEXT', deleted: true },
      { id: '3', text: '<img src="x" onerror="alert(1)">shown requirement' }
    ])])));
    assert(html.indexOf('SECRET DELETED TEXT') === -1, 'deleted text exported');
    assert(html.indexOf('shown requirement') !== -1, 'live text missing');
    assert(!/<script/i.test(html) && !/\son[a-z]+=/i.test(html), 'script or event handler in export');
  });

  test('Markdown export leaves out deleted objects', function () {
    const md = RM.IO.exportMarkdown(RM.normalizeProject(project([doc('D', [
      { id: '1', text: 'kept text' },
      { id: '2', text: 'dropped text', deleted: true }
    ])])));
    assert(md.indexOf('kept text') !== -1 && md.indexOf('dropped text') === -1, 'deleted object exported');
  });

  /* ---------------- feature helpers (0.5.0) ---------------- */

  test('stableStringify sorts object keys recursively and keeps arrays ordered', function () {
    const out = RM.stableStringify({ b: 1, a: { z: true, y: [3, 1, 2] } }, 0);
    assertEqual(out, '{"a":{"y":[3,1,2],"z":true},"b":1}');
  });

  test('saved view helpers read default and matching filters', function () {
    const d = doc('D', []);
    d.views = {
      Default: { default: true, filter: [], wishlist: { search: 'foo', status: 'Draft', missingOnly: true } },
      Other: { filter: [], wishlist: { search: '', status: '', missingOnly: false } }
    };
    const nd = RM.normalizeProject(project([d])).documents[0];
    assertEqual(RM.defaultSavedView(nd).name, 'Default', 'default view');
    assertEqual(RM.matchSavedView(nd, { search: 'foo', status: 'Draft', missingOnly: true }), 'Default', 'matched view');
    assertEqual(RM.savedViewMeta(nd, 'Other').search, '', 'other meta');
    assertEqual(RM.savedViewMeta(nd, 'Missing'), null, 'missing meta');
  });

  test('project search finds live headings, descriptions and string attributes', function () {
    const p = RM.normalizeProject(project([doc('D', [
      { id: '1', heading: 'Alpha section', children: [
        { id: '2', text: '<p>Alpha <strong>requirement</strong> alpha</p>', notes: 'Alpha note' },
        { id: '3', text: 'Alpha deleted', deleted: true }
      ] }
    ], { notes: { type: 'string', name: 'Notes' } })]));
    const matches = RM.searchProject(p, { query: 'alpha', caseSensitive: false });
    assertEqual(matches.length, 3, 'matching fields');
    const total = matches.reduce(function (n, m) { return n + m.count; }, 0);
    assertEqual(total, 4, 'total occurrences');
    assert(matches.every(function (m) { return m.ref !== 'D-3'; }), 'deleted object searched');
  });

  test('project replace preserves HTML markup, skips deleted objects and records history', function () {
    const p = RM.normalizeProject(project([doc('D', [
      { id: '1', heading: 'Alpha section', children: [
        { id: '2', text: '<p>Alpha <strong>requirement</strong> alpha</p>', notes: 'Alpha note', status: 'Draft' },
        { id: '3', text: 'Alpha deleted', deleted: true }
      ] }
    ], { notes: { type: 'string', name: 'Notes' }, status: { type: 'enum', name: 'Status', values: [{ key: 'Draft' }] } })]));
    const res = RM.replaceInProject(p, { query: 'alpha', replacement: 'Beta', caseSensitive: false });
    assertEqual(res.count, 4, 'replacement count');
    assertEqual(res.objects, 2, 'objects changed');
    const section = p.documents[0].data[0];
    const child = section.children[0];
    assertEqual(section.heading, 'Beta section', 'heading');
    assert(child.text.indexOf('<strong>requirement</strong>') !== -1, 'markup lost: ' + child.text);
    assertEqual(child.notes, 'Beta note', 'attribute');
    assertEqual(child.status, 'Draft', 'unrelated attribute changed');
    assertEqual(section.children[1].text, 'Alpha deleted', 'deleted object changed');
    assert(child.history && child.history.length >= 1, 'history not recorded');
  });

  test('diffProjects reports added, removed, changed objects and suspect impact', function () {
    const attrs = { status: { type: 'enum', name: 'Status', values: [{ key: 'Draft' }, { key: 'Approved' }] } };
    const base = RM.normalizeProject(project([doc('D', [
      { id: '1', text: 'target', status: 'Draft', history: [{ changedOn: '2025-01-01T00:00:00.000Z' }] },
      { id: '2', text: 'source', links: { satisfy: ['D-1'] } },
      { id: '4', text: 'to remove' }
    ], attrs)]));
    const cur = RM.normalizeProject(JSON.parse(JSON.stringify(base)));
    cur.documents[0].data[0].text = 'target changed';
    cur.documents[0].data[0].status = 'Approved';
    cur.documents[0].data[0].history = [{ changedOn: '2026-01-02T00:00:00.000Z' }];
    cur.documents[0].data[1].links = { satisfy: [{ target: 'D-1', suspectClearedOn: '2026-01-01T00:00:00.000Z' }] };
    cur.documents[0].data[1].text = 'source changed';
    cur.documents[0].data.splice(2, 1);
    cur.documents[0].data.push({ id: '3', text: 'new object' });
    const diff = RM.diffProjects(base, cur);
    assertEqual(diff.summary.added, 1, 'added');
    assertEqual(diff.summary.removed, 1, 'removed');
    assert(diff.changed.some(function (e) { return e.ref === 'D-1'; }), 'changed target missing');
    assert(diff.changed.some(function (e) { return e.ref === 'D-2'; }), 'changed source missing');
    assertEqual(diff.added[0].ref, 'D-3', 'added ref');
    assertEqual(diff.removed[0].ref, 'D-4', 'removed ref');
    assertEqual(diff.suspectImpact.length, 1, 'suspect link count');
    assert(diff.suspectImpact[0].targetChanged, 'suspect target not flagged as changed');
  });

  test('suspectImpact groups direct and downstream affected objects', function () {
    const p = RM.normalizeProject(project([doc('D', [
      { id: '1', text: 'target', history: [{ changedOn: '2026-01-02T00:00:00.000Z' }] },
      { id: '2', text: 'direct source', links: { satisfy: [{ target: 'D-1', suspectClearedOn: '2026-01-01T00:00:00.000Z' }] } },
      { id: '3', text: 'downstream', links: { satisfy: ['D-2'] } }
    ])]));
    const groups = RM.suspectImpact(p);
    assertEqual(groups.length, 1, 'groups');
    assertEqual(groups[0].targetRef, 'D-1', 'target');
    assertEqual(groups[0].direct.map(function (d) { return d.ref; }), ['D-2'], 'direct');
    assertEqual(groups[0].indirect.map(function (d) { return d.ref; }), ['D-3'], 'indirect');
  });

  test('analysisFindings separates coverage gaps, orphans, unverified and unlinked requirements', function () {
    const p = RM.normalizeProject(project([
      doc('NEEDS', [{ id: '1', text: 'need' }]),
      doc('SRS', [
        { id: '1', text: 'srs one', links: { satisfy: ['NEEDS-1'] } },
        { id: '2', text: 'srs two' },
        { id: '3', text: 'srs three', links: { satisfy: ['NEEDS-1'] } }
      ]),
      doc('TESTS', [{ id: '1', text: 'test one', links: { verify: ['SRS-3'] } }])
    ]));
    const f = RM.analysisFindings(p);
    const has = function (list, ref) { return list.some(function (item) { return item.ref === ref; }); };
    assert(has(f.uncovered, 'SRS-2') && !has(f.uncovered, 'SRS-3'), 'uncovered set');
    assert(has(f.orphans, 'SRS-1') && !has(f.orphans, 'SRS-3') && !has(f.orphans, 'NEEDS-1'), 'orphans set');
    assert(has(f.unverified, 'NEEDS-1') && !has(f.unverified, 'SRS-3'), 'unverified set');
    assert(has(f.unlinked, 'NEEDS-1') && !has(f.unlinked, 'SRS-1'), 'unlinked set');
  });

  test('matrixData filters rows/columns and unlinked sources', function () {
    const p = RM.normalizeProject(project([
      doc('S', [
        { id: '1', text: 'Alpha feature', links: { satisfy: ['T-1'] } },
        { id: '2', text: 'Beta feature' }
      ]),
      doc('T', [{ id: '1', text: 'Alpha target' }, { id: '2', text: 'Beta target' }])
    ]));
    const base = { type: 'satisfy', sourceDoc: 'S', targetDoc: 'T' };
    const all = RM.matrixData(p, base);
    assertEqual(all.sourceObjs.length, 2, 'all sources');
    assertEqual(all.linked, 1, 'linked');
    const alpha = RM.matrixData(p, Object.assign({ query: 'Alpha' }, base));
    assertEqual(alpha.sourceObjs.map(function (o) { return o.id; }), ['1'], 'filtered sources');
    assertEqual(alpha.targetObjs.map(function (o) { return o.id; }), ['1'], 'filtered targets');
    const unlinked = RM.matrixData(p, Object.assign({ unlinkedOnly: true }, base));
    assertEqual(unlinked.sourceObjs.map(function (o) { return o.id; }), ['2'], 'unlinked sources');
  });

  test('exportMatrixCsv writes a BOM, CRLF and linked cells', function () {
    const p = RM.normalizeProject(project([
      doc('S', [{ id: '1', text: 'Alpha feature', links: { satisfy: ['T-1'] } }]),
      doc('T', [{ id: '1', text: 'Alpha target' }, { id: '2', text: 'Beta target' }])
    ]));
    const csv = RM.IO.exportMatrixCsv(p, { type: 'satisfy', sourceDoc: 'S', targetDoc: 'T' });
    assert(csv.charCodeAt(0) === 0xFEFF, 'BOM missing');
    assertEqual(csv.split('\n').length - 1, csv.split('\r\n').length - 1, 'bare LF');
    assert(csv.indexOf('S-1,Alpha feature,X,') !== -1, 'linked cell missing: ' + csv);
  });

  test('moveObjectTo reorders, indents and refuses moves into own subtree', function () {
    const p = RM.normalizeProject(project([doc('D', [
      { id: '1', heading: 'Sec', children: [{ id: '2', heading: 'Sub', children: [{ id: '3', text: 'child' }] }] },
      { id: '4', heading: 'Other' },
      { id: '5', text: 'req' }
    ])]));
    const d = p.documents[0];
    const inside = RM.moveObjectTo(d, '5', '1', 'inside');
    assert(inside && inside.action === 'Demote', 'inside action: ' + JSON.stringify(inside));
    assertEqual(d.data[0].children[1].id, '5', 'not moved inside section');
    assertEqual(RM.moveObjectTo(d, '1', '3', 'before'), null, 'descendant move allowed');
    const swap = RM.moveObjectTo(d, '4', '1', 'before');
    assert(swap && swap.action === 'SwapUp', 'swap action: ' + JSON.stringify(swap));
    assertEqual(d.data.map(function (o) { return o.id; }), ['4', '1'], 'top-level order');
  });

  test('purgeObject removes a deleted subtree, its links and unused attachments', function () {
    const p = RM.normalizeProject(project([doc('D', [
      { id: '1', text: 'live', links: { satisfy: ['D-2'] } },
      { id: '2', heading: 'deleted sec', deleted: true, children: [{ id: '3', text: 'gone', attachments: ['a.png'] }] }
    ])]));
    p.attachments = {
      'a.png': { data: 'data:image/png;base64,AA==' },
      'keep.txt': { data: 'data:text/plain;base64,QQ==' }
    };
    assertEqual(RM.purgeObject(p, 'D', '1'), 0, 'live object purged');
    assertEqual(RM.purgeObject(p, 'D', '2'), 2, 'purged count');
    assertEqual(p.documents[0].data.map(function (o) { return o.id; }), ['1'], 'remaining objects');
    assert(!p.documents[0].data[0].links, 'links to purged objects kept');
    assertEqual(Object.keys(p.attachments), ['keep.txt'], 'unused attachment kept');
  });

  test('HTML export options omit cover, contents and page breaks', function () {
    const p = RM.normalizeProject(project([doc('D', [{ id: '1', text: 'kept' }])]));
    const full = RM.IO.exportHtml(p);
    assert(full.indexOf('class="cover"') !== -1 && full.indexOf('class="toc"') !== -1 && full.indexOf('class="page-breaks"') !== -1, 'default options missing');
    const bare = RM.IO.exportHtml(p, null, { cover: false, toc: false, pageBreaks: false });
    assert(bare.indexOf('class="cover"') === -1 && bare.indexOf('class="toc"') === -1 && bare.indexOf('page-breaks') === -1, 'options not applied');
    assert(bare.indexOf('kept') !== -1, 'content missing');
  });

  test('folder save writes stable key order and idempotent .gitattributes', async function () {
    const p = RM.normalizeProject(project([doc('D', [{ id: '1', text: 'x' }])]));
    const root = memoryDir('FOLDER');
    await RM.IO.saveFolder(p, root);
    const attrs = root.entries.get('.gitattributes');
    assert(attrs && attrs.content.indexOf('*.json text eol=lf') !== -1, '.gitattributes missing');
    await RM.IO.saveFolder(p, root);
    const count = attrs.content.split('*.json text eol=lf').length - 1;
    assertEqual(count, 1, 'duplicate .gitattributes rules');
    const projectText = root.entries.get('project.json').content;
    assert(projectText.charAt(projectText.length - 1) === '\n', 'missing trailing newline');
    const parsed = JSON.parse(projectText);
    const keys = Object.keys(parsed);
    assertEqual(keys, keys.slice().sort(), 'project.json keys not sorted');
    const docText = root.entries.get('documents').entries.get('D.json').content;
    const docParsed = JSON.parse(docText);
    const docKeys = Object.keys(docParsed);
    assertEqual(docKeys, docKeys.slice().sort(), 'document keys not sorted');
  });

  test('dataUrlToText decodes UTF-8 text attachments', function () {
    const b64 = btoa(unescape(encodeURIComponent('Hello — WishList')));
    assertEqual(RM.dataUrlToText('data:text/plain;base64,' + b64), 'Hello — WishList');
  });

  /* ---------------- runner ---------------- */

  async function run() {
    const failures = [];
    let passed = 0;
    for (const t of tests) {
      try {
        await t.fn();
        passed += 1;
      } catch (err) {
        failures.push({ name: t.name, message: (err && err.message) || String(err) });
      }
    }
    return { passed: passed, total: tests.length, failures: failures };
  }

  RM.SelfTests = { run: run, total: tests.length };
})();
