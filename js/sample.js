/* WishList — built-in demonstration project (mirrors the ReqView DEMO idea). */
(function () {
  'use strict';
  const RM = (window.RM = window.RM || {});

  RM.buildSampleProject = function () {
    const user = { name: 'Ada Reviewer', email: 'ada@example.com', company: 'Acme Systems' };
    const p = RM.newProject({
      id: 'DEMO',
      description: 'Demonstration project for the WishList requirements workbench: user needs, software requirements, verification tests, information-security risks and architecture, linked end to end.'
    });

    const needs = RM.newDocument({ id: 'NEEDS', name: 'User Needs', attributes: RM.attributeTemplates.needs() }, user);
    const srs = RM.newDocument({ id: 'SRS', name: 'Software Requirements Specification', attributes: RM.attributeTemplates.srs() }, user);
    const tests = RM.newDocument({ id: 'TESTS', name: 'Verification Tests', attributes: RM.attributeTemplates.tests() }, user);
    const risks = RM.newDocument({ id: 'RISKS', name: 'Risk Register (FMEA)', attributes: RM.attributeTemplates.risks() }, user);
    const arch = RM.newDocument({ id: 'ARCH', name: 'Architecture', attributes: RM.attributeTemplates.arch() }, user);

    p.documents.push(needs, srs, tests, risks, arch);

    function sec(doc, parent, heading, text) {
      return RM.createObject(doc, { heading: heading, text: text || '' }, parent ? parent.id : null, user, p);
    }
    function req(doc, parent, text, attrs, links) {
      const o = RM.createObject(doc, { text: text, attributes: attrs || {}, links: links || {} }, parent ? parent.id : null, user, p);
      return o;
    }
    function targetRef(target) {
      if (target && target.doc && target.obj) return target.doc.id + '-' + target.obj.id;
      if (!target) return '';
      for (let i = 0; i < p.documents.length; i += 1) {
        const hit = RM.findInDoc(p.documents[i], target.id);
        if (hit) return hit.doc.id + '-' + hit.obj.id;
      }
      return '';
    }
    function link(obj, type, target) { RM.addLink(obj, type, targetRef(target)); }
    function linkObj(obj, type, target, clearedOn) {
      if (!obj.links) obj.links = {};
      if (!obj.links[type]) obj.links[type] = [];
      obj.links[type].push({ target: targetRef(target), suspectClearedOn: clearedOn, targetGuid: (target.obj || target).guid });
    }

    /* ---------------- NEEDS ---------------- */
    const nStories = sec(needs, null, 'User Stories',
      'Stakeholder needs written as user stories, following the ISO/IEC/IEEE 29148 stakeholder-requirements view.');
    const nConstraints = sec(needs, null, 'Constraints',
      'Non-negotiable constraints imposed by the product context, safety standards or the delivery environment.');

    const us1 = req(needs, nStories, 'As a requirements engineer, I want to capture requirements in structured documents, so that I can manage complex HW/SW projects.', { type: 'US', status: 'Implemented', priority: 'Must', source: 'Requirements workshop' });
    const us2 = req(needs, nStories, 'As a reviewer, I want to filter and search requirements, so that I can review the relevant subset of a specification.', { type: 'US', status: 'Implemented', priority: 'Must', source: 'Review board' });
    const us3 = req(needs, nStories, 'As a test engineer, I want to link test cases to requirements, so that I can demonstrate verification coverage.', { type: 'US', status: 'Implemented', priority: 'Must', source: 'V&amp;V plan' });
    const us4 = req(needs, nStories, 'As a project manager, I want to baseline a project, so that I can freeze an agreed scope and compare changes later.', { type: 'US', status: 'Approved', priority: 'Should', source: 'Project plan' });
    const us5 = req(needs, nStories, 'As a safety engineer, I want to trace risks to mitigating requirements, so that I can comply with ISO 26262 and IEC 62304.', { type: 'US', status: 'Draft', priority: 'Must', source: 'Safety case' });
    const us6 = req(needs, nStories, 'As a distributed team, we want to version requirements in Git, so that we can review changes like source code.', { type: 'US', status: 'Approved', priority: 'Should', source: 'Tooling strategy' });

    const c1 = req(needs, nConstraints, 'The application shall run fully offline. Project data may leave the machine only when the user explicitly exports or syncs it.', { type: 'CON', status: 'Implemented', priority: 'Must' });
    const c2 = req(needs, nConstraints, 'Projects shall be stored in a human-readable, Git-friendly JSON format with one file per document.', { type: 'CON', status: 'Implemented', priority: 'Must' });
    const c3 = req(needs, nConstraints, 'The tool shall use open standards for interchange (ReqIF, CSV, HTML) and shall not require a database server.', { type: 'CON', status: 'Implemented', priority: 'Should' });

    /* ---------------- SRS ---------------- */
    const sIntro = sec(srs, null, 'Introduction', 'This specification derives software requirements from the user needs and constraints. Each requirement is uniquely identified and traceable to its source.');
    const sDoc = sec(srs, null, 'Document Management', 'How projects and documents are persisted and versioned.');
    const sEdit = sec(srs, null, 'Requirements Editing', 'Capturing and maintaining structured requirements.');
    const sTrace = sec(srs, null, 'Traceability', 'Typed links, coverage analysis and change impact.');
    const sChange = sec(srs, null, 'Change Management', 'History, undo, baselines and interchange.');
    const sReview = sec(srs, null, 'Review &amp; Analysis', 'Finding, exporting and reporting requirements.');

    const s1 = req(srs, sDoc, 'The application shall store a project folder as <code>project.json</code> plus one JSON file per document in <code>documents/</code>, with binary attachments in <code>attachments/</code>.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Test' });
    const s2 = req(srs, sDoc, 'The application shall assign immutable object identifiers of the form <code>&lt;DOC&gt;-&lt;number&gt;</code> automatically and shall never renumber existing objects.', { type: 'FR', status: 'Verified', priority: 'Must', verification: 'Test' });
    const s3 = req(srs, sDoc, 'The application shall record the author, timestamp and changed fields for every modification when <em>Save history</em> is enabled.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Test' });
    const s4 = req(srs, sDoc, 'The application shall autosave the working copy to local storage so that an accidental reload does not lose edits.', { type: 'NFR', status: 'Implemented', priority: 'Should', verification: 'Demo' });

    const s5 = req(srs, sEdit, 'The application shall display document objects in a tabular tree view with numbered sections and requirement rows.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Demo' });
    const s6 = req(srs, sEdit, 'The application shall support rich text in requirement descriptions, including bold, italic, underline, lists and hyperlinks, and shall sanitize imported HTML.', { type: 'FR', status: 'Verified', priority: 'Must', verification: 'Test' });
    const s7 = req(srs, sEdit, 'The application shall support custom attributes of type string, integer, real, boolean, date, enumeration and XHTML.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Test' });
    const s8 = req(srs, sEdit, 'The application shall support single- and multi-valued enumeration attributes with configurable labels and defaults.', { type: 'FR', status: 'Implemented', priority: 'Should', verification: 'Test' });
    const s9 = req(srs, sEdit, 'The application shall allow objects to be moved, indented, outdented and duplicated without changing their identifiers.', { type: 'FR', status: 'Implemented', priority: 'Should', verification: 'Demo' });

    const s10 = req(srs, sTrace, 'The application shall allow users to create typed traceability links between any two document objects in the project.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Test' });
    const s11 = req(srs, sTrace, 'The application shall display outgoing and incoming links in a Links pane and allow navigation by clicking a link.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Demo' });
    const s12 = req(srs, sTrace, 'The application shall render a traceability matrix for a selected link type, source document and target document, and shall allow links to be toggled from the matrix.', { type: 'FR', status: 'Verified', priority: 'Must', verification: 'Test' });
    const s13 = req(srs, sTrace, 'The application shall flag a link as suspect when the linked target object changes after the link was last confirmed.', { type: 'FR', status: 'Approved', priority: 'Should', verification: 'Test' });

    const s14 = req(srs, sChange, 'The application shall show an audit trail with author and timestamp for each object and comment.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Inspection' });
    const s15 = req(srs, sChange, 'The application shall create named baselines as immutable snapshots and shall restore a baseline through an undoable operation.', { type: 'FR', status: 'Implemented', priority: 'Should', verification: 'Test' });
    const s16 = req(srs, sChange, 'The application shall import and export ReqView-compatible <code>.reqw</code> project files and project folders.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Test' });
    const s17 = req(srs, sChange, 'The application shall provide multi-level undo and redo for project edits.', { type: 'NFR', status: 'Implemented', priority: 'Should', verification: 'Demo' });

    const s18 = req(srs, sReview, 'The application shall filter requirements by free text, by attribute value and by missing traceability links.', { type: 'FR', status: 'Verified', priority: 'Must', verification: 'Test' });
    const s19 = req(srs, sReview, 'The application shall export specifications and traceability reports to HTML, CSV and Markdown, and shall support printing to PDF.', { type: 'FR', status: 'Implemented', priority: 'Must', verification: 'Test' });
    const s20 = req(srs, sReview, 'The application shall display a dashboard with object counts, status distribution and requirements coverage.', { type: 'FR', status: 'Implemented', priority: 'Should', verification: 'Test' });
    const s21 = req(srs, sReview, 'The application shall document a Git workflow in which project folders are committed as human-readable JSON and baselines are Git tags.', { type: 'NFR', status: 'Approved', priority: 'Should', verification: 'Inspection' });

    /* ---------------- TESTS ---------------- */
    const tSec = sec(tests, null, 'Verification Tests', 'Test cases derived from the software requirements. Each test verifies one or more requirements.');
    const t1 = req(tests, tSec, 'Save the DEMO project as <code>.reqw</code>, reopen it and compare every document object, attribute and link.', { type: 'Integration', status: 'Passed', owner: 'QA' });
    const t2 = req(tests, tSec, 'Create 50 requirements in two documents and assert that every identifier is unique and immutable after reordering.', { type: 'Unit', status: 'Passed', owner: 'QA' });
    const t3 = req(tests, tSec, 'Paste HTML containing a <code>&lt;script&gt;</code> tag into a description and assert that no script node survives sanitization.', { type: 'Unit', status: 'Passed', owner: 'Security' });
    const t4 = req(tests, tSec, 'Toggle a cell in the traceability matrix twice and assert that exactly one link is created and then removed.', { type: 'System', status: 'Passed', owner: 'QA' });
    const t5 = req(tests, tSec, 'Open the dashboard for the DEMO project and check the coverage percentages against a manual count.', { type: 'Acceptance', status: 'Not Run', owner: 'Product' });
    const t6 = req(tests, tSec, 'Filter the SRS by status <em>Draft</em> and assert that only draft requirements and their ancestor sections are shown.', { type: 'System', status: 'Passed', owner: 'QA' });
    const t7 = req(tests, tSec, 'Export the SRS to HTML and assert that every section heading and requirement identifier appears in the output.', { type: 'Integration', status: 'Blocked', owner: 'QA' });
    const t8 = req(tests, tSec, 'Edit a requirement that is the target of a link and assert that the incoming link is marked suspect; then clear the flag.', { type: 'System', status: 'Not Run', owner: 'QA' });
    const t9 = req(tests, tSec, 'Create a baseline, modify a requirement, restore the baseline and assert that the original text is back and undo restores the modification.', { type: 'Acceptance', status: 'Passed', owner: 'Product' });

    /* ---------------- RISKS ---------------- */
    const rSec = sec(risks, null, 'Information Security Risks', 'Failure Mode and Effects Analysis of the requirements workbench itself.');
    const r1 = req(risks, rSec, 'Project data could be exposed through automatic cloud synchronisation of the working folder.', { severity: 'High', likelihood: 'Medium', status: 'Mitigated', action: 'Keep the application offline by default; document shared-folder permissions.' });
    const r2 = req(risks, rSec, 'Malicious HTML in imported requirements could execute scripts inside the application.', { severity: 'High', likelihood: 'Medium', status: 'Mitigated', action: 'Sanitize all rich text against a strict allow-list before rendering.' });
    const r3 = req(risks, rSec, 'Two editors working on the same shared folder could overwrite each other\'s documents.', { severity: 'Medium', likelihood: 'High', status: 'Open', action: 'Exclusive document locking through the Git workflow; warn on stale files.' });
    const r4 = req(risks, rSec, 'Browser local-storage quota could silently drop autosaved edits for very large projects.', { severity: 'Medium', likelihood: 'Low', status: 'Accepted', action: 'Recommend saving to a project folder for projects above 4 MB.' });
    const r5 = req(risks, rSec, 'A user could delete a requirement that is referenced by test cases.', { severity: 'Medium', likelihood: 'Medium', status: 'Mitigated', action: 'Deleting an object removes dangling incoming links and is undoable.' });

    /* ---------------- ARCH ---------------- */
    const aSec = sec(arch, null, 'Architecture', 'High-level architecture of the WishList workbench.');
    const a1 = req(arch, aSec, 'Browser UI — HTML/CSS/JavaScript single-page application with no build step.', { type: 'Component', status: 'Implemented', technology: 'Vanilla JS' });
    const a2 = req(arch, aSec, 'Project store — in-memory model, snapshot undo/redo and debounced local-storage autosave.', { type: 'Component', status: 'Implemented', technology: 'JavaScript' });
    const a3 = req(arch, aSec, 'Import/export adapter — ReqView project files and folders, HTML, CSV and Markdown.', { type: 'Module', status: 'Implemented', technology: 'JavaScript' });
    const a4 = req(arch, aSec, 'File System Access adapter — reads and writes project folders through the browser directory picker.', { type: 'Interface', status: 'Implemented', technology: 'File System Access API' });
    const a5 = req(arch, aSec, 'Git repository — external version control for project folders and baselines.', { type: 'Data Store', status: 'Approved', technology: 'Git' });

    /* ---------------- LINKS ---------------- */
    // Satisfaction: SRS -> NEEDS
    link(s1, 'satisfy', c2);
    link(s2, 'satisfy', c2);
    link(s3, 'satisfy', us1);
    link(s4, 'satisfy', c1);
    link(s5, 'satisfy', us1);
    link(s6, 'satisfy', us1);
    link(s7, 'satisfy', us1);
    link(s8, 'satisfy', us1);
    link(s9, 'satisfy', us1);
    link(s10, 'satisfy', us3);
    link(s11, 'satisfy', us3);
    link(s12, 'satisfy', us3);
    link(s13, 'satisfy', us5);
    link(s14, 'satisfy', us4);
    link(s15, 'satisfy', us4);
    link(s16, 'satisfy', c3);
    link(s17, 'satisfy', us1);
    link(s18, 'satisfy', us2);
    link(s19, 'satisfy', us2);
    link(s20, 'satisfy', us2);
    link(s21, 'satisfy', us6);

    // Mitigation: SRS -> RISKS
    link(s1, 'mitigate', r1);
    link(s6, 'mitigate', r2);
    link(s15, 'mitigate', r3);
    link(s21, 'mitigate', r3);
    link(s4, 'mitigate', r4);
    link(s10, 'mitigate', r5);

    // Verification: TESTS -> SRS
    link(t1, 'verify', s1);
    link(t1, 'verify', s16);
    link(t2, 'verify', s2);
    link(t3, 'verify', s6);
    link(t5, 'verify', s20);
    link(t6, 'verify', s18);
    link(t7, 'verify', s19);
    link(t8, 'verify', s13);
    link(t9, 'verify', s15);

    // One deliberately suspect link: SRS-12 was changed after TESTS-4 verified it.
    linkObj(t4, 'verify', { doc: srs, obj: s12 }, '2024-06-01T10:00:00.000Z');

    // Implementation: ARCH -> SRS
    link(a1, 'implement', s5);
    link(a1, 'implement', s6);
    link(a2, 'implement', s3);
    link(a2, 'implement', s17);
    link(a3, 'implement', s16);
    link(a3, 'implement', s19);
    link(a4, 'implement', s1);
    link(a4, 'implement', s15);
    link(a5, 'implement', s21);

    /* ---------------- HISTORY DETAIL ---------------- */
    RM.pushHistory(p, s2, user, {
      changedOn: '2025-02-11T09:12:00.000Z',
      attributesChanged: { status: { old: 'Draft', new: 'Approved' } }
    });
    RM.pushHistory(p, s2, user, {
      changedOn: '2025-03-04T14:35:00.000Z',
      attributesChanged: { status: { old: 'Approved', new: 'Verified' } }
    });
    RM.pushHistory(p, s6, user, {
      changedOn: '2025-04-18T11:05:00.000Z',
      attributesChanged: { status: { old: 'In Review', new: 'Verified' } }
    });
    RM.pushHistory(p, s13, user, {
      changedOn: '2025-05-02T16:20:00.000Z',
      attributesChanged: { status: { old: 'Draft', new: 'Approved' } }
    });
    RM.pushHistory(p, r3, user, {
      changedOn: '2025-05-06T08:45:00.000Z',
      attributesChanged: { status: { old: 'Open', new: 'Open' } }
    });

    /* ---------------- DISCUSSION ---------------- */
    s1.discussion = [
      {
        guid: RM.uid(),
        comment: 'Should we document the attachment naming convention in the README as well?',
        resolved: false,
        date: '2025-04-02T13:10:00.000Z',
        author: { name: 'Ada Reviewer', email: 'ada@example.com' }
      }
    ];
    s6.discussion = [
      {
        guid: RM.uid(),
        comment: 'Sanitizer allow-list reviewed against OWASP recommendations. Resolved.',
        resolved: true,
        date: '2025-03-28T09:40:00.000Z',
        author: { name: 'Sam Security', email: 'sam@example.com' }
      }
    ];

    /* ---------------- ATTACHMENT ---------------- */
    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="300" viewBox="0 0 720 300">',
      '<rect width="720" height="300" fill="#f8fafc"/>',
      '<text x="24" y="36" font-family="Segoe UI,Arial" font-size="18" font-weight="700" fill="#1e293b">V-Model traceability</text>',
      '<g font-family="Segoe UI,Arial" font-size="12" fill="#1e293b" text-anchor="middle">',
      '<rect x="40" y="70" width="130" height="44" rx="6" fill="#dbeafe" stroke="#2563eb"/><text x="105" y="97">User Needs</text>',
      '<rect x="40" y="160" width="130" height="44" rx="6" fill="#dbeafe" stroke="#2563eb"/><text x="105" y="187">SW Requirements</text>',
      '<rect x="40" y="250" width="130" height="30" rx="6" fill="#e2e8f0" stroke="#94a3b8"/><text x="105" y="270">Architecture</text>',
      '<rect x="550" y="70" width="130" height="44" rx="6" fill="#dcfce7" stroke="#16a34a"/><text x="615" y="97">Acceptance Tests</text>',
      '<rect x="550" y="160" width="130" height="44" rx="6" fill="#dcfce7" stroke="#16a34a"/><text x="615" y="187">Verification Tests</text>',
      '<rect x="550" y="250" width="130" height="30" rx="6" fill="#e2e8f0" stroke="#94a3b8"/><text x="615" y="270">Risk Register</text>',
      '</g>',
      '<g stroke="#64748b" stroke-width="1.5" fill="none" marker-end="url(#arrow)">',
      '<path d="M170 92 H 550"/><path d="M550 182 H 170"/><path d="M170 175 V 100"/>',
      '<path d="M550 175 V 100"/><path d="M105 114 V 160"/><path d="M615 114 V 160"/>',
      '<path d="M105 204 V 250"/><path d="M615 204 V 250"/>',
      '</g>',
      '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="#64748b"/></marker></defs>',
      '<g font-family="Segoe UI,Arial" font-size="11" fill="#475569" text-anchor="middle">',
      '<text x="360" y="84">satisfy</text><text x="360" y="198">verify</text>',
      '<text x="132" y="142">refine</text><text x="588" y="142">verify</text>',
      '<text x="132" y="232">implement</text><text x="588" y="232">mitigate</text>',
      '</g>',
      '</svg>'
    ].join('');
    const attachmentId = 'ARCH-1_1_v-model.svg';
    p.attachments[attachmentId] = { data: 'data:image/svg+xml;base64,' + btoa(svg) };
    a1.attachments = [attachmentId];

    // Give the demo documents believable timestamps.
    const stamp = '2025-06-12T15:30:00.000Z';
    p.documents.forEach(function (doc) {
      doc.createdOn = '2025-01-15T09:00:00.000Z';
      doc.lastChangedOn = stamp;
      doc.lastChangedBy = { name: 'Ada Reviewer', email: 'ada@example.com', company: 'Acme Systems' };
      RM.walkDoc(doc, function (obj) {
        (obj.history || []).forEach(function (entry) {
          if (entry.structureAction === 'Create') {
            entry.changedOn = doc.createdOn;
            entry.changedBy = doc.lastChangedBy;
          }
        });
      });
    });

    p.hierarchy = [
      { id: 'Requirements', children: ['NEEDS', 'SRS'] },
      { id: 'V&V', children: ['TESTS', 'RISKS'] },
      'ARCH'
    ];

    return p;
  };
})();
