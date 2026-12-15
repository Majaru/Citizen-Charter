/* ============================================================
   permit-flow.js — Line of Business + document-upload logic shared by
   pre-assessment.html and renewal.html.
   Requires permit-core.js and psic-data.js (loaded first).

   Sections
     1. Inline messages & field validation helpers
     2. Review modals (focus handling, Escape, backdrop)
     3. Line of Business: PSIC search + activity blocks
     4. Documents: uploads, activity requirements lookup
     5. Review summaries, control number, QR
============================================================ */

/* (validation helpers and review-modal handling now live in permit-core.js) */

/* ── 3. Line of Business ── */
let lobRowCount = 0;

function expandPsicSearchTerms(q) {
  const terms = new Set([q]);
  Object.keys(PSIC_TERM_SYNONYMS).forEach(key => {
    if (q.includes(key)) {
      PSIC_TERM_SYNONYMS[key].forEach(syn => terms.add(syn));
    }
  });
  return Array.from(terms);
}

/* ── PSIC keyword search ── */

function onPsicSearchInput(input) {
  const wrap = input.closest('.psic-search-wrap');
  const resultsEl = wrap.querySelector('.psic-results');
  const q = input.value.trim().toLowerCase();

  if (q.length < 2) {
    resultsEl.style.display = 'none';
    resultsEl.innerHTML = '';
    return;
  }

  const searchTerms = expandPsicSearchTerms(q);
  const matches = PSIC_DATA.filter(e => {
    const haystack = (e.d + ' ' + e.c + ' ' + e.g).toLowerCase();
    return searchTerms.some(t => haystack.includes(t));
  }).slice(0, 30);

  if (matches.length === 0) {
    resultsEl.innerHTML = `<div class="psic-no-results">No matching classification found. Try a different keyword.</div>`;
    resultsEl.style.display = 'block';
    return;
  }

  resultsEl.innerHTML = matches.map(e => `
    <button type="button" class="psic-result-item" data-code="${e.c}">
      <span class="psic-result-code">${e.c}</span><span class="psic-result-desc">${escapeHtml(e.d)}</span>
      <span class="psic-result-path">${escapeHtml(e.s)} \u203a ${escapeHtml(e.g)}</span>
    </button>
  `).join('');
  resultsEl.style.display = 'block';

  resultsEl.querySelectorAll('.psic-result-item').forEach(btn => {
    btn.addEventListener('click', () => addLobActivity(btn.dataset.code));
  });
}

// Close any open results dropdown when clicking outside it
document.addEventListener('click', e => {
  document.querySelectorAll('.psic-search-wrap').forEach(wrap => {
    if (!wrap.contains(e.target)) {
      const r = wrap.querySelector('.psic-results');
      if (r) { r.style.display = 'none'; }
    }
  });
});

/* Selecting a search result adds a new "Business Activity #N" block
   below (classification + Capital field) and resets the search bar
   so the next activity can be searched for right away. */
function addLobActivity(code) {
  const entry = PSIC_DATA.find(e => e.c === code);
  if (!entry) return;

  const rows = document.getElementById('lobRows');
  lobRowCount = rows.querySelectorAll('.lob-activity-block').length + 1;

  if (lobRowCount > 1) {
    const divider = document.createElement('div');
    divider.className = 'pa-divider';
    rows.appendChild(divider);
  }

  const block = document.createElement('div');
  block.className = 'lob-activity-block';
  block.setAttribute('data-lob-index', lobRowCount);
  block.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:10px;">
      <div class="pa-sub-head" style="margin:0;">Business Activity #${lobRowCount}</div>
      <button type="button" class="pa-btn-back" style="padding:6px 9px;" onclick="removeLobActivity(this)" title="Remove this business activity">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="pa-field" style="margin-bottom:14px;">
      <label class="pa-label">PSIC Classification and Code</label>
      <div class="psic-selected-chip">
        <span class="psic-selected-desc">${escapeHtml(entry.d)}</span>
        <span class="psic-selected-code">PSIC Code: ${entry.c}</span>
        <span class="psic-selected-path">${escapeHtml(entry.s)} \u203a ${escapeHtml(entry.g)}</span>
      </div>
      <input type="hidden" class="psic-code-value" value="${entry.c}">
      <input type="hidden" class="psic-desc-value" value="${escapeHtml(entry.d)}">
    </div>

    <div class="pa-row lob-row">
      <div class="pa-field has-help" style="flex:1 1 48%;">
        <div class="pa-label-row">
          <label class="pa-label">Capital <span class="req">*</span></label>
          <button type="button" class="pa-help-btn" onclick="toggleHelpPopover(this)" aria-expanded="false" aria-label="What should I enter for Capital?">?</button>
        </div>
        <div class="pa-help-popover" style="display:none;">
          <p><strong>Capital</strong> is the total money and assets (such as cash, equipment, and inventory) invested in the business.</p>
          <p>Enter your <strong>gross capital last year</strong> — the total amount before subtracting any expenses or debts.</p>
          <p>Put <strong>0</strong> if there was no capital last year, or if the business is new.</p>
        </div>
        <input type="number" class="pa-input lob-capital" placeholder="e.g. 1000" min="0">
      </div>
      <div class="pa-field has-help" style="flex:1 1 48%;">
        <div class="pa-label-row">
          <label class="pa-label">No. of Units <span class="req">*</span></label>
          <button type="button" class="pa-help-btn" onclick="toggleHelpPopover(this)" aria-expanded="false" aria-label="What should I enter for No. of Units?">?</button>
        </div>
        <div class="pa-help-popover align-right" style="display:none;">
          <p><strong>Count what your business operates:</strong></p>
          <ul>
            <li><strong>Hotel / Resort:</strong> rooms or beds</li>
            <li><strong>Rentals:</strong> apartments, stalls, or rooms you lease out</li>
            <li><strong>Transport / Delivery:</strong> vehicles</li>
            <li><strong>Vending / Gaming:</strong> machines, pisonet units, or billiard tables</li>
            <li><strong>Other businesses:</strong> enter <strong>1</strong> (your main establishment), unless the LGU asks you to count machinery or computers</li>
          </ul>
          <p>Not sure? Ask the Business Bureau.</p>
        </div>
        <input type="number" class="pa-input lob-units" placeholder="e.g. 50" min="0">
      </div>
    </div>

    <div class="pa-field" style="margin-top:14px; padding-left:24px;">
      <div class="pa-sub-head" style="margin:0 0 8px; font-size:0.85rem;">Products/Services</div>
      <div class="lob-products" data-product-count="1">
        <div class="pa-row lob-product-row" data-product-index="1">
          <div class="pa-field" style="flex:1 1 auto;">
            <input type="text" class="pa-input lob-product-name" placeholder="e.g. Rice, Canned Goods">
          </div>
          <div class="pa-field" style="flex:0 0 auto; visibility:hidden;" aria-hidden="true">
            <button type="button" class="pa-btn-back" style="padding:6px 9px; align-self:flex-start; width:auto;" tabindex="-1">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>
      </div>
      <button type="button" class="pa-btn-back" onclick="addProductRow(this)" style="margin-top:8px; padding:6px 14px; font-size:0.78rem; align-self:flex-start; width:auto;">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        Add More Product/Service
      </button>
    </div>
  `;
  rows.appendChild(block);

  // Move the search bar to sit right after whichever activity was
  // just added — every time, not just the first — so it always
  // shows up next to where the user is currently working instead of
  // getting stuck after Activity #1 once more activities exist.
  const searchContainer = document.getElementById('psicSearchBarContainer');
  block.insertAdjacentElement('afterend', searchContainer);
  searchContainer.classList.add('psic-search-relocated');

  // Reset the search bar for the next activity, then hide it —
  // it's revealed again via the "+ Add New Business Activity" button.
  const mainInput = document.getElementById('psicMainSearchInput');
  mainInput.value = '';
  const mainResults = document.getElementById('psicMainSearchWrap').querySelector('.psic-results');
  mainResults.style.display = 'none';
  mainResults.innerHTML = '';
  searchContainer.style.display = 'none';

  updateLobAddMoreHints();

  block.querySelector('.lob-capital').focus();
}

/* ── "?" help popovers (Capital / No. of Units) ──
   Click the "?" to open, click it again, click anywhere else, or
   press Escape to close. Only one is open at a time. */
function closeAllHelpPopovers() {
  document.querySelectorAll('.pa-help-popover').forEach(p => { p.style.display = 'none'; });
  document.querySelectorAll('.pa-help-btn').forEach(b => b.setAttribute('aria-expanded', 'false'));
}

function toggleHelpPopover(btn) {
  const popover = btn.closest('.pa-field').querySelector('.pa-help-popover');
  const willOpen = popover.style.display === 'none';
  closeAllHelpPopovers();
  if (willOpen) {
    popover.style.display = 'block';
    btn.setAttribute('aria-expanded', 'true');
  }
}

document.addEventListener('click', e => {
  if (!e.target.closest('.pa-field.has-help')) closeAllHelpPopovers();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeAllHelpPopovers();
});

// The search bar and the "+ Add New Business Activity" button are
// mutually exclusive — only one is ever visible at a time.
function updateLobAddMoreHints() {
  const hasActivities = document.querySelectorAll('#lobRows .lob-activity-block').length > 0;
  const searchContainer = document.getElementById('psicSearchBarContainer');
  const searchVisible = searchContainer.style.display !== 'none';
  document.getElementById('lobAddMoreHint').style.display = hasActivities ? 'block' : 'none';
  document.getElementById('lobAddMoreBtn').style.display = (hasActivities && !searchVisible) ? 'flex' : 'none';
}

function scrollToPsicSearch() {
  const searchContainer = document.getElementById('psicSearchBarContainer');
  searchContainer.style.display = 'block';
  document.getElementById('lobAddMoreBtn').style.display = 'none';
  requestAnimationFrame(() => {
    const input = document.getElementById('psicMainSearchInput');
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus();
  });
}

let lobProductCounters = {};

function addProductRow(btn) {
  const block = btn.closest('.lob-activity-block');
  const blockIndex = block.getAttribute('data-lob-index');
  lobProductCounters[blockIndex] = (lobProductCounters[blockIndex] || 1) + 1;
  const productIndex = lobProductCounters[blockIndex];

  const productsContainer = block.querySelector('.lob-products');
  const row = document.createElement('div');
  row.className = 'pa-row lob-product-row';
  row.setAttribute('data-product-index', productIndex);
  row.innerHTML = `
    <div class="pa-field" style="flex:1 1 auto;">
      <input type="text" class="pa-input lob-product-name" placeholder="e.g. Rice, Canned Goods">
    </div>
    <div class="pa-field" style="flex:0 0 auto;">
      <button type="button" class="pa-btn-back" style="padding:6px 9px; align-self:flex-start; width:auto;" onclick="removeProductRow(this)" title="Remove this product/service">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  `;
  productsContainer.appendChild(row);
}

function removeProductRow(btn) {
  btn.closest('.lob-product-row').remove();
}

function removeLobActivity(btn) {
  const block = btn.closest('.lob-activity-block');
  const divider = block.previousElementSibling;
  if (divider && divider.classList.contains('pa-divider')) {
    divider.remove();
  } else {
    const nextEl = block.nextElementSibling;
    if (nextEl && nextEl.classList.contains('pa-divider')) nextEl.remove();
  }
  delete lobProductCounters[block.getAttribute('data-lob-index')];
  block.remove();
  renumberLobActivities();
}

function renumberLobActivities() {
  const blocks = document.querySelectorAll('#lobRows .lob-activity-block');
  lobRowCount = blocks.length;
  blocks.forEach((block, idx) => {
    block.setAttribute('data-lob-index', idx + 1);
    block.querySelector('.pa-sub-head').textContent = `Business Activity #${idx + 1}`;
  });
  const searchContainer = document.getElementById('psicSearchBarContainer');
  if (blocks.length === 0) {
    // No activities left — move the search bar back to its original
    // spot and make sure it's visible again, since it's needed to
    // add the first activity.
    const anchor = document.getElementById('psicSearchBarAnchor');
    anchor.insertAdjacentElement('afterend', searchContainer);
    searchContainer.classList.remove('psic-search-relocated');
    searchContainer.style.display = 'block';
  } else {
    // Keep the search bar right after whichever activity is now last.
    const lastBlock = blocks[blocks.length - 1];
    lastBlock.insertAdjacentElement('afterend', searchContainer);
  }
  updateLobAddMoreHints();
}

function submitLineOfBusiness() {
  const card = document.getElementById('lobRows');
  clearAllInvalid(document.getElementById('paLineOfBusiness'));
  const blocks = card.querySelectorAll('.lob-activity-block');
  if (blocks.length === 0) {
    const search = document.getElementById('psicMainSearchInput');
    markInvalid(search, 'Search and select at least one PSIC classification.');
    focusFirstInvalid(document.getElementById('paLineOfBusiness'));
    showFlowError('lobNavBar', 'Add at least one business activity to continue.');
    return;
  }
  let missing = 0;
  blocks.forEach(block => {
    const capital = block.querySelector('.lob-capital');
    const units = block.querySelector('.lob-units');
    if (capital && !capital.value.trim()) { markInvalid(capital, 'Enter the capital (0 if none).'); missing++; }
    if (units && !units.value.trim()) { markInvalid(units, 'Enter the number of units.'); missing++; }
  });
  if (missing) {
    showFlowError('lobNavBar', 'Please provide the Capital and No. of Units for each business activity before continuing.');
    focusFirstInvalid(document.getElementById('paLineOfBusiness'));
    return;
  }
  showAdditionalDocuments();
}


/* ── 4. Documents ── */
/* Give every file input a real <label for> and aria-required so screen
   readers announce which document each button uploads. */
let _docFileSeq = 0;
function linkDocLabels() {
  document.querySelectorAll('.pa-field').forEach(field => {
    const label = field.querySelector('label.pa-doc-label');
    const input = field.querySelector('input[type="file"]');
    if (!label || !input) return;
    if (!input.id) input.id = 'doc-file-' + (++_docFileSeq);
    label.setAttribute('for', input.id);
    if (label.querySelector('.req')) input.setAttribute('aria-required', 'true');
  });
}
document.addEventListener('DOMContentLoaded', linkDocLabels);

    /* ── "Other Documents": business-activity-specific uploads — one set of
       4 generic upload slots per business activity declared in Section B ── */
    function updateOtherDocuments() {
      const wrap = document.getElementById('otherDocumentsWrap');
      const list = document.getElementById('otherDocumentsList');
      if (!wrap || !list) return;

      const activityBlocks = Array.from(document.querySelectorAll('#paLineOfBusiness .lob-activity-block'));

      if (activityBlocks.length === 0) {
        wrap.style.display = 'none';
        list.innerHTML = '';
        return;
      }

      wrap.style.display = 'block';

      const uploadFieldsHTML = activityBlocks.map((block, idx) => {
        const rows = [];
        for (let i = 1; i <= 4; i += 2) {
          const fields = [i, i + 1].map(n => `
            <div class="pa-field w-half">
              <label class="pa-doc-label">Other Document ${n}</label>
              <input type="file" class="pa-input pa-file-input" accept=".jpg,.jpeg,.png" onchange="validateDocFile(this)">
            </div>
          `).join('');
          rows.push(`<div class="pa-doc-row">${fields}</div>`);
        }

        const dividerHTML = idx > 0 ? '<div class="pa-divider" style="margin:16px 0;"></div>' : '';
        return `${dividerHTML}${rows.join('')}`;
      }).join('');

      // Business Activity Requirements — same searchable reference table used
      // in the Business Bureau service cards (Issuance/Renewal of Business
      // Permit), so the applicant can check requirements for any business
      // activity, not just the one(s) they've already declared.
      const referenceHTML = `
        <div class="pa-divider" style="margin:20px 0;"></div>
        <p class="pa-note" style="margin:0 0 10px;">In case any apply to what you declared above.</p>
        <div class="directory-search" style="margin-bottom:14px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input type="text" id="paActivitySearch" placeholder="Search by business activity — e.g. &quot;internet cafe&quot;, &quot;pharmacy&quot;, &quot;security agency&quot;…" autocomplete="off">
        </div>
        <div id="paActivityTableWrap" class="pa-activity-scroll"></div>
      `;

      list.innerHTML = uploadFieldsHTML + referenceHTML;

      initActivityRequirementsSearch();
      equalizeDocRows();
      linkDocLabels();
    }

    /* ── Business Activity Requirements: searchable table + live filter ── */
    function buildActivityRequirementsTable(items) {
      if (!items.length) {
        return `<p style="color:var(--muted); font-size:0.9rem; padding:10px 4px;">No matching business activity found.</p>`;
      }
      const rows = items.map((it, i) => `
        <tr>
          <td>${i + 1}. ${it.text}</td>
          <td class="req-where">${it.where}</td>
        </tr>`).join('');
      return `
        <table class="svc-req-table">
          <thead><tr><th>Business Activity</th><th>Required Document(s) / Agency</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
    }

    function initActivityRequirementsSearch() {
      const wrap = document.getElementById('paActivityTableWrap');
      if (!wrap) return;
      wrap.innerHTML = buildActivityRequirementsTable(AGENCY_SPECIFIC_REQUIREMENTS);

      const input = document.getElementById('paActivitySearch');
      if (!input) return;
      input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        const filtered = q === '' ? AGENCY_SPECIFIC_REQUIREMENTS : AGENCY_SPECIFIC_REQUIREMENTS.filter(it =>
          it.text.toLowerCase().includes(q) || it.where.toLowerCase().includes(q));
        wrap.innerHTML = buildActivityRequirementsTable(filtered);
      });
    }

    /* When only one field in a pa-doc-row is visible, let it span the full row
       instead of leaving a blank gap where the hidden field would have been. */
    function equalizeDocRows() {
      document.querySelectorAll('.pa-doc-row').forEach(row => {
        const fields = Array.from(row.querySelectorAll(':scope > .pa-field'));
        const visible = fields.filter(f => f.style.display !== 'none');

        fields.forEach(f => {
          const label = f.querySelector('.pa-doc-label');
          const input = f.querySelector('.pa-file-input');
          const span = (visible.length === 1) ? '1 / -1' : '';
          if (label) label.style.gridColumn = span;
          if (input) input.style.gridColumn = span;
        });
      });
    }


/* ── Document uploads: JPG, JPEG or PNG only, max 10 MB ── */
const DOC_ALLOWED_EXT  = ['jpg', 'jpeg', 'png'];
const DOC_ALLOWED_MIME = ['image/jpeg', 'image/png'];
const DOC_MAX_SIZE     = 10 * 1024 * 1024; // 10MB

function validateDocFile(input) {
  clearInvalid(input);
  const file = input.files[0];
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  const validType = DOC_ALLOWED_EXT.includes(ext) &&
                    (file.type === '' || DOC_ALLOWED_MIME.includes(file.type));
  if (!validType) {
    input.value = '';
    markInvalid(input, 'Only JPG, JPEG, or PNG files are accepted. Please choose a different file.');
    return;
  }
  if (file.size > DOC_MAX_SIZE) {
    input.value = '';
    markInvalid(input, 'This file is larger than 10MB. Please choose a smaller file.');
    return;
  }
  isImageFile(file).then(function (ok) {
    if (!ok && input.files[0] === file) {
      input.value = '';
      markInvalid(input, 'This file is not a valid JPG, JPEG or PNG image. Please choose a different file.');
    }
  });
}

/* Every visible required upload (marked *) must have a file. Returns true if OK. */
function validateRequiredDocs() {
  const root = document.getElementById('paAdditionalDocuments');
  clearAllInvalid(root);
  let missing = 0;
  root.querySelectorAll('.pa-field').forEach(field => {
    if (!isShown(field) || !field.querySelector('.pa-doc-label .req')) return;
    const input = field.querySelector('input[type="file"]');
    if (input && input.files.length === 0) {
      markInvalid(input, 'Please upload this document.');
      missing++;
    }
  });
  if (missing) {
    showFlowError('docNavBar', missing === 1
      ? 'One required document is missing. Please upload it before submitting.'
      : missing + ' required documents are missing. Please upload them before submitting.');
    focusFirstInvalid(root);
    return false;
  }
  return true;
}

/* ── 5. Review summaries, control number, QR ── */
/* Business Activity blocks → review HTML */
function buildLobReviewHtml() {
  const blocks = [];
  document.querySelectorAll('#paLineOfBusiness .lob-activity-block').forEach((block, idx) => {
    const codeInput = block.querySelector('.psic-code-value');
    const descInput = block.querySelector('.psic-desc-value');
    const psic = codeInput && codeInput.value ? `${escapeHtml(descInput.value)} (PSIC ${codeInput.value})` : '— No PSIC classification selected —';
    const capitalInput = block.querySelector('.lob-capital');
    const capital = capitalInput && capitalInput.value ? '₱' + Number(capitalInput.value).toLocaleString() : '— No capital entered —';
    const unitsInput = block.querySelector('.lob-units');
    const units = unitsInput && unitsInput.value ? unitsInput.value : '— None entered —';
    const products = [];
    block.querySelectorAll('.lob-product-name').forEach(input => {
      const name = input.value.trim();
      if (name) products.push(escapeHtml(name));
    });
    blocks.push(`<div style="padding:12px 0; border-bottom:1px solid #e2e5ef;">
      <div style="font-weight:700; color:#0d1f4e; margin-bottom:6px;">Business Activity #${idx + 1}</div>
      ${reviewRow('PSIC Classification and Code', psic)}
      ${reviewRow('Capital', capital)}
      ${reviewRow('No. of Units', units)}
      ${reviewRow('Products/Services', products.length ? products.join(', ') : '— None entered —')}
    </div>`);
  });
  return `<div class="pa-sub-head" style="margin:20px 0 8px;">Line of Business</div>` +
    (blocks.length ? blocks.join('') : '<p class="pa-note" style="margin:0 0 8px;">No business activities entered yet.</p>');
}

/* Uploaded documents → review HTML */
function buildDocsReviewHtml() {
  const rows = [];
  document.querySelectorAll('#paAdditionalDocuments .pa-field').forEach(field => {
    if (field.style.display === 'none') return;
    const label = field.querySelector('.pa-doc-label');
    const input = field.querySelector('input[type="file"]');
    if (!label || !input) return;
    const name = label.textContent.replace(/\*$/, '').trim();
    const file = input.files[0] ? input.files[0].name : '— No file uploaded —';
    rows.push(`<div style="display:flex; justify-content:space-between; gap:16px; padding:10px 0; border-bottom:1px solid #e2e5ef;">
      <span style="color:#4a5568;">${name}</span>
      <span style="color:#0d1f4e; font-weight:600; text-align:right;">${escapeHtml(file)}</span>
    </div>`);
  });
  return `<div class="pa-sub-head" style="margin:20px 0 8px;">Documents</div>` + rows.join('');
}

function closeDocReview() { closeReviewModal('docReviewModal'); }