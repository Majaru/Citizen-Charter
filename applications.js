/* ============================================================
   applications.js — the signed-in user's application history.
   Loaded after auth.js on pages that show or create applications.

   BBApps.list()                → Promise<array> of this user's applications
   BBApps.submitDocument(controlNo, slot, file) → send one reply document (slot 1–3)
                                  for an application that has a remark
   BBApps.getPermit(controlNo)  → Promise<{blob, filename}> from the server; null in demo mode
   BBApps.demoDocs(controlNo)   → demo mode: files already submitted for it
   BBApps.recordSubmission(rec) → demo mode only: remembers an application
                                  submitted in this browser. In server mode the
                                  server creates the record when it receives the
                                  submission, so this does nothing.

   Each application:
     { controlNo, type, submittedAt (ISO date), status, business, note, ... }
   status is one of: under_review | remark | payment_needed | permit_ready
   See auth-api-contract.md for the server endpoint.
============================================================ */
(function () {
  'use strict';
  var CFG = window.BB_AUTH_CONFIG || {};
  var KEY = 'bbDemoApplications';           // demo only: { "<email>": [records] }
  var DOCS = 'bbDemoRemarkDocs';            // demo only: { "<email>": { "<controlNo>": [{slot,name,submittedAt}] } }
  var server = CFG.mode === 'server';

  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  function readDocs() { try { return JSON.parse(localStorage.getItem(DOCS)) || {}; } catch (e) { return {}; } }
  function writeDocs(v) { try { localStorage.setItem(DOCS, JSON.stringify(v)); } catch (e) {} }
  function email() {
    var s = window.BBAuth && BBAuth.getSession();
    return s && s.user ? String(s.user.email).toLowerCase() : '';
  }

  window.BBApps = {
    list: function () {
      if (server) {
        return fetch(CFG.applicationsApi || '/api/applications', {
          credentials: 'include',
          headers: { 'Accept': 'application/json', 'X-Requested-With': 'BBAuth' }
        }).then(function (r) {
          if (!r.ok) { var e = new Error('http'); e.status = r.status; throw e; }
          return r.json();
        }).then(function (j) { return Array.isArray(j) ? j : (j && j.applications) || []; });
      }
      var e = email();
      return Promise.resolve(e ? (read()[e] || []) : []);
    },
    getPermit: function (controlNo) {
      if (!server) return Promise.resolve(null);
      var base = (CFG.applicationsApi || '/api/applications').replace(/\/$/, '');
      return fetch(base + '/' + encodeURIComponent(controlNo) + '/permit', {
        credentials: 'include', headers: { 'Accept': 'application/pdf', 'X-Requested-With': 'BBAuth' }
      }).then(function (r) {
        if (!r.ok) { var er = new Error('http'); er.status = r.status; throw er; }
        var cd = r.headers.get('Content-Disposition') || '', m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
        return r.blob().then(function (b) { return { blob: b, filename: m ? decodeURIComponent(m[1]) : '' }; });
      });
    },
    demoDocs: function (controlNo) {
      if (server) return [];
      var e = email(), all = readDocs();
      return (e && all[e] && all[e][controlNo]) || [];
    },
    submitDocument: function (controlNo, slot, file) {
      if (server) {
        var fd = new FormData(); fd.append('slot', String(slot)); fd.append('file', file);
        var base = (CFG.applicationsApi || '/api/applications').replace(/\/$/, '');
        return fetch(base + '/' + encodeURIComponent(controlNo) + '/documents', {
          method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'BBAuth' }, body: fd
        }).then(function (r) {
          if (!r.ok) { var er = new Error('http'); er.status = r.status; throw er; }
          return r.json().catch(function () { return {}; });
        }).then(function (j) { return { name: (j && j.name) || file.name, slot: slot }; });
      }
      // demo: remember the file name only (the file itself is not stored)
      var e = email(); if (!e) return Promise.reject(new Error('not signed in'));
      var all = readDocs(); all[e] = all[e] || {};
      var list = (all[e][controlNo] || []).filter(function (d) { return d.slot !== slot; });
      list.push({ slot: slot, name: file.name, submittedAt: new Date().toISOString() });
      all[e][controlNo] = list; writeDocs(all);
      return new Promise(function (res) { setTimeout(function () { res({ name: file.name, slot: slot }); }, 400); });
    },
    recordSubmission: function (rec) {
      if (server) return Promise.resolve();
      var e = email(); if (!e || !rec || !rec.controlNo) return Promise.resolve();
      var all = read(), mine = all[e] || [];
      if (!mine.some(function (r) { return r.controlNo === rec.controlNo; })) {
        mine.push(Object.assign({ status: 'under_review', submittedAt: new Date().toISOString() }, rec));
        all[e] = mine; write(all);
      }
      return Promise.resolve();
    }
  };
})();