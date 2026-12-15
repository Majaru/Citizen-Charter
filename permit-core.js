/* ============================================================
   permit-core.js — small helpers shared by every permit form
   (pre-assessment.html, renewal.html, occupational-permit.html).
   Loaded BEFORE permit-flow.js on the pages that use it.

     1. Inline messages & field validation helpers
     2. Review modals (focus handling, Escape, backdrop)
     3. Review rows, control number, QR code
============================================================ */

/* ── 1. Inline messages & field validation helpers ── */
const FLOW_ERR_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function val(id) {
  const el = document.getElementById(id);
  return el ? (el.value || '').trim() : '';
}
function selText(id) {
  const el = document.getElementById(id);
  return (el && el.selectedIndex > 0) ? el.options[el.selectedIndex].text : '';
}
function radioVal(name) {
  const el = document.querySelector('input[name="' + name + '"]:checked');
  return el ? el.value : '';
}

/* Page-level message (replaces alert()). Shown next to `anchor`
   (an element or id); `where` is 'before' (default) or 'after'. */
function showFlowError(anchor, msg, where) {
  const el = typeof anchor === 'string' ? document.getElementById(anchor) : anchor;
  if (!el) return;
  clearFlowError(el.parentElement);
  const box = document.createElement('div');
  box.className = 'pa-flow-error';
  box.setAttribute('role', 'alert');
  box.innerHTML = FLOW_ERR_ICON + '<span>' + escapeHtml(msg) + '</span>';
  el.insertAdjacentElement(where === 'after' ? 'afterend' : 'beforebegin', box);
}
function clearFlowError(root) {
  (root || document).querySelectorAll('.pa-flow-error').forEach(e => e.remove());
}

/* Field-level message. `el` may be an input/select or a radio/checkbox group wrapper. */
let _fieldErrSeq = 0;
function markInvalid(el, msg) {
  if (!el) return;
  clearInvalid(el);
  el.classList.add('pa-invalid');
  el.setAttribute('aria-invalid', 'true');
  const host = el.closest('.pa-field') || el.parentElement;
  const note = document.createElement('div');
  note.className = 'pa-field-error';
  note.id = 'pa-err-' + (++_fieldErrSeq);
  note.textContent = msg;
  (el.closest('.pa-check-group') || el).insertAdjacentElement('afterend', note);
  el.setAttribute('aria-describedby', note.id);
  const clear = () => clearInvalid(el);
  el.__bbClear = clear;                  // one listener per field, so a stale one can't wipe a newer message
  el.addEventListener('input', clear, { once: true });
  el.addEventListener('change', clear, { once: true });
}
function clearInvalid(el) {
  if (!el) return;
  if (el.__bbClear) {
    el.removeEventListener('input', el.__bbClear);
    el.removeEventListener('change', el.__bbClear);
    el.__bbClear = null;
  }
  el.classList.remove('pa-invalid');
  el.removeAttribute('aria-invalid');
  const id = el.getAttribute('aria-describedby');
  if (id && id.indexOf('pa-err-') === 0) {
    const n = document.getElementById(id);
    if (n) n.remove();
    el.removeAttribute('aria-describedby');
  }
}
function clearAllInvalid(root) {
  const r = root || document;
  r.querySelectorAll('.pa-field-error').forEach(n => n.remove());
  r.querySelectorAll('.pa-invalid').forEach(n => {
    n.classList.remove('pa-invalid');
    n.removeAttribute('aria-invalid');
    n.removeAttribute('aria-describedby');
  });
  clearFlowError(r);
}
function isShown(el) {
  if (!el) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  // Document fields sit in a grid with display:contents (no box of their own),
  // so ask their parent instead.
  if (cs.display === 'contents') return isShown(el.parentElement);
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}
function focusFirstInvalid(root) {
  const first = (root || document).querySelector('.pa-invalid');
  if (!first) return;
  const target = first.matches('input, select, textarea, button') ? first : first.querySelector('input, select, textarea, button') || first;
  first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (target.focus) target.focus({ preventScroll: true });
}

/* Validate every visible required control inside `root`. Returns true if all pass.
   Hidden (display:none) controls are skipped, so conditional sections
   only count when the applicant can actually see them. */
function validateRequiredIn(root, opts) {
  opts = opts || {};
  clearAllInvalid(root);
  const seenGroups = new Set();
  let bad = 0;
  root.querySelectorAll('input, select, textarea').forEach(el => {
    if (el.type === 'hidden' || el.type === 'file' || el.disabled || !isShown(el)) return;
    if (!el.required) {                 // optional field: only checked when asked, and only if filled in
      if (opts.checkOptional && el.type !== 'radio' && el.type !== 'checkbox' && el.value.trim() !== '' && !el.checkValidity()) {
        markInvalid(el, el.title || el.validationMessage || 'Please check this value.'); bad++;
      }
      return;
    }
    if (el.type === 'radio') {
      if (seenGroups.has(el.name)) return;
      seenGroups.add(el.name);
      if (!root.querySelector('input[name="' + el.name + '"]:checked')) {
        markInvalid(el.closest('.pa-check-group') || el, 'Please choose one option.');
        bad++;
      }
      return;
    }
    if (el.type === 'checkbox') {
      if (!el.checked) { markInvalid(el, 'Please tick this box to continue.'); bad++; }
      return;
    }
    const empty = el.value.trim() === '';
    if (empty) { markInvalid(el, 'This field is required.'); bad++; return; }
    if (!el.checkValidity()) { markInvalid(el, el.title || el.validationMessage || 'Please check this value.'); bad++; }
  });
  return bad === 0 ? true : bad;
}

/* ── 2. Review modals ── */
let _modalOpener = null;
function openReviewModal(id) {
  const overlay = document.getElementById(id);
  if (!overlay) return;
  _modalOpener = document.activeElement;
  overlay.style.display = 'flex';
  overlay.removeAttribute('aria-hidden');
  document.body.style.overflow = 'hidden';
  const dlg = overlay.querySelector('.review-modal');
  if (dlg) { dlg.setAttribute('tabindex', '-1'); dlg.focus(); }
}
function closeReviewModal(id) {
  const overlay = document.getElementById(id);
  if (!overlay) return;
  overlay.style.display = 'none';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (_modalOpener && _modalOpener.focus) _modalOpener.focus();
  _modalOpener = null;
}
document.addEventListener('keydown', e => {
  const open = Array.from(document.querySelectorAll('.review-overlay')).find(o => o.style.display === 'flex');
  if (!open) return;
  if (e.key === 'Escape') {
    const closeBtn = open.querySelector('.review-close-btn');
    if (closeBtn) closeBtn.click();
    return;
  }
  if (e.key === 'Tab') {            // keep focus inside the dialog
    const f = Array.from(open.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
                   .filter(isShown);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === open.querySelector('.review-modal'))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});
document.addEventListener('click', e => {   // click on the dim backdrop closes
  if (e.target.classList && e.target.classList.contains('review-overlay')) {
    const closeBtn = e.target.querySelector('.review-close-btn');
    if (closeBtn) closeBtn.click();
  }
});

/* ── 3. Review rows, control number, QR ── */
function reviewRow(k, v) {
  return `<div style="display:flex; justify-content:space-between; gap:16px; font-size:0.88rem; color:#4a5568; margin-bottom:4px;">
    <span>${k}</span><span style="color:#0d1f4e; font-weight:600; text-align:right;">${v || '—'}</span>
  </div>`;
}


/* Control number format: [3-letter application type code][MMDDYY date][4 digits]
   BNP = new Business Permit (pre-assessment.html)
   RNP = Renewal of Business Permit (renewal.html)
   e.g. BNP0722261234 → a new-permit application filed on 7/22/2026. */
function generateControlNumber(typeCode) {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const seq = String(Math.floor(1000 + Math.random() * 9000));
  return typeCode + mm + dd + yy + seq;
}

function copyControlNumber() {
  const controlNo = document.getElementById('docControlNo').textContent;
  const btn = document.getElementById('copyControlNoBtn');
  const showCopied = () => {
    const original = btn.innerHTML;
    btn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1a7f37" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    btn.setAttribute('aria-label', 'Control number copied');
    setTimeout(() => { btn.innerHTML = original; btn.setAttribute('aria-label', 'Copy control number'); }, 1500);
  };
  const fail = () => {
    let note = document.getElementById('docControlNoNote');
    if (!note) {
      note = document.createElement('div');
      note.id = 'docControlNoNote';
      note.className = 'pa-ctrl-note';
      note.setAttribute('role', 'status');
      document.getElementById('docControlNo').parentElement.insertAdjacentElement('afterend', note);
    }
    note.textContent = 'Could not copy automatically — please write down your control number: ' + controlNo;
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(controlNo).then(showCopied).catch(fail);
  } else {
    const temp = document.createElement('textarea');
    temp.value = controlNo;
    document.body.appendChild(temp);
    temp.select();
    try { document.execCommand('copy'); showCopied(); } catch (e) { fail(); }
    document.body.removeChild(temp);
  }
}

/* Simple placeholder QR-looking pattern (not a real scannable QR code) */
function renderPlaceholderQR(containerId, seedStr) {
  const container = document.getElementById(containerId);
  if (!container) return;
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  const rand = () => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) / 16777216; };

  const size = 21;
  let cells = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inFinder = (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
      let on;
      if (inFinder) {
        const lx = x < 7 ? x : x - (size - 7);
        const ly = y < 7 ? y : y - (size - 7);
        on = (lx === 0 || lx === 6 || ly === 0 || ly === 6 || (lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4));
      } else {
        on = rand() > 0.55;
      }
      if (on) cells += `<rect x="${x}" y="${y}" width="1" height="1" fill="#0d1f4e"/>`;
    }
  }
  container.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="160" height="160" style="background:#fff;">${cells}</svg>`;
}

/* Upload check: is this really a JPEG or PNG image? (a PDF renamed to .jpg is rejected)
   Reads only the first 8 bytes. If the browser can't read the file, it is let through and the
   server's own check applies. */
function isImageFile(file) {
  return file.slice(0, 8).arrayBuffer().then(function (buf) {
    const b = new Uint8Array(buf);
    const jpeg = b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF;
    const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 && b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A;
    return jpeg || png;
  }).catch(function () { return true; });
}