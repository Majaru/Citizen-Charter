/* ============================================================
   auth.js — sign-in for the Business Bureau site (front end).

   What it gives each page
     • Account button in the header (Sign in / first name ▾ / Sign out)
     • BBAuth.requireSignIn(opts)  → Promise, opens the sign-in dialog
     • BBAuth.guardPage(key)       → gate a whole page (see auth-config.js)
     • BBAuth.getSession(), BBAuth.isSignedIn(), BBAuth.onChange(fn)

   Sign-in is Google only — no password is created or stored.
   First-time users confirm their first and last name once; after that,
   signing in with Google goes straight in. The chat will use that name later.

   Providers
     demo    browser-only, for trying the screens (NOT secure)
     server  talks to the bureau's backend, see auth-api-contract.md
============================================================ */
(function () {
  'use strict';

  var CFG = Object.assign({
    mode: 'demo', apiBase: '/api/auth', googleClientId: '',
    requireSignInFor: {}, homePage: 'business-bureau.html',
    loginPage: 'login.html', privacyNoticeUrl: 'about.html'
  }, window.BB_AUTH_CONFIG || {});

  /* ── Validation rules (the server must repeat these) ── */
  var NAME_RE = /^[\p{L}][\p{L}\p{M} .'’-]{0,49}$/u;
  function cleanName(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function nameError(s, label) {
    s = cleanName(s);
    if (!s) return 'Enter your ' + label + '.';
    if (!NAME_RE.test(s)) return 'Use letters, spaces, hyphens or apostrophes only (max 50).';
    return '';
  }
  /* Best-effort first/last split for the DEMO only. In server mode use the
     given_name / family_name that Google supplies (see auth-api-contract.md).
     Keeps surname particles together: "Juan Dela Cruz" → Juan | Dela Cruz. */
  var PARTICLES = ['de', 'del', 'dela', 'delos', 'de la', 'la', 'san', 'santa', 'van', 'von', 'mac'];
  function splitName(full) {
    var w = cleanName(full).split(' ').filter(Boolean);
    if (w.length < 2) return { first: w[0] || '', last: '' };
    var last = w.pop();
    while (w.length > 1 && PARTICLES.indexOf(w[w.length - 1].toLowerCase()) !== -1) last = w.pop() + ' ' + last;
    return { first: w.join(' '), last: last };
  }

  /* ============================================================
     Providers
  ============================================================ */
  /* DEMO — localStorage only. Never use in production. */
  var Demo = (function () {
    var ACC = 'bbDemoAccounts', SES = 'bbDemoSession';
    function read(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
    function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    function toSession(a) {
      if (!a) return null;
      return { user: { email: a.email, firstName: a.firstName || '', lastName: a.lastName || '',
                       googleName: a.googleName || '' },
               profileComplete: !!(a.firstName && a.lastName) };
    }
    return {
      restore: function () { var e = localStorage.getItem(SES); var a = e && read(ACC, {})[e]; return Promise.resolve(toSession(a)); },
      signInGoogle: function (g) {          // g = {email, name}
        var accs = read(ACC, {}), email = String(g.email).toLowerCase();
        if (!accs[email]) {
          var sp = splitName(g.name);
          accs[email] = { email: email, googleName: g.name || '', gFirst: sp.first, gLast: sp.last };
          write(ACC, accs);
        }
        try { localStorage.setItem(SES, email); } catch (e) {}
        var s = toSession(accs[email]);
        s.user.suggestedFirst = accs[email].gFirst; s.user.suggestedLast = accs[email].gLast;
        return Promise.resolve(s);
      },
      saveProfile: function (p) {
        var me = localStorage.getItem(SES), accs = read(ACC, {}); if (!me || !accs[me]) return Promise.reject({ status: 401 });
        accs[me].firstName = p.firstName; accs[me].lastName = p.lastName;
        accs[me].consentAt = new Date().toISOString(); write(ACC, accs);
        return Promise.resolve(toSession(accs[me]));
      },
      signOut: function () { try { localStorage.removeItem(SES); } catch (e) {} return Promise.resolve(); }
    };
  })();

  /* SERVER — the bureau's backend (httpOnly session cookie). */
  var Server = (function () {
    function call(path, opts) {
      opts = opts || {};
      return fetch(CFG.apiBase + path, {
        method: opts.method || 'GET', credentials: 'include',
        headers: Object.assign({ 'Accept': 'application/json', 'X-Requested-With': 'BBAuth' },
                               opts.body ? { 'Content-Type': 'application/json' } : {}),
        body: opts.body ? JSON.stringify(opts.body) : undefined
      }).then(function (r) {
        if (r.status === 204) return null;
        return r.json().catch(function () { return null; }).then(function (j) {
          if (!r.ok) throw { status: r.status, body: j };
          return j;
        });
      });
    }
    return {
      restore: function () { return call('/me').catch(function (e) { if (e && e.status === 401) return null; throw e; }); },
      signInGoogle: function (g) { return call('/google', { method: 'POST', body: { credential: g.credential } }); },
      saveProfile: function (p) { return call('/profile', { method: 'POST', body: p }); },
      signOut: function () { return call('/logout', { method: 'POST' }).catch(function () {}); }
    };
  })();

  var provider = CFG.mode === 'server' ? Server : Demo;

  /* ============================================================
     Session state
  ============================================================ */
  var session = null, restored = null, listeners = [];
  function setSession(s) {
    session = s && s.user ? s : null;
    listeners.forEach(function (fn) { try { fn(session); } catch (e) {} });
    renderHeader();
  }
  function ready() {
    if (!restored) restored = provider.restore().then(setSession).catch(function () { setSession(null); });
    return restored;
  }
  function isComplete() { return !!(session && session.profileComplete); }

  /* ============================================================
     Tiny DOM helper + styles
  ============================================================ */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i]; if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }

  function injectStyles() {
    if (document.getElementById('bbauth-style')) return;
    var css = [
      '.nav-auth{list-style:none;position:relative}',
      '.bbauth-navbtn{font-family:var(--font-heading,"Oswald",sans-serif);font-size:.9rem;font-weight:600;color:var(--navy,#0d1f4e);letter-spacing:.05em;text-transform:uppercase;background:none;border:1.5px solid var(--gold,#b8973a);border-radius:20px;padding:5px 16px;cursor:pointer;transition:background .2s,color .2s}',
      '.bbauth-navbtn.bbauth-user{text-transform:none;letter-spacing:.02em;display:inline-flex;align-items:center;gap:4px}',
      '.bbauth-chip-name{display:inline-block;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.bbauth-navbtn:hover,.bbauth-navbtn[aria-expanded="true"]{background:var(--gold,#b8973a);color:#fff}',
      '.bbauth-navbtn:focus-visible,.bbauth-btn:focus-visible,.bbauth-menu button:focus-visible,.bbauth-close:focus-visible{outline:3px solid var(--gold,#b8973a);outline-offset:2px}',
      '.bbauth-menu{position:absolute;right:0;top:calc(100% + 10px);min-width:230px;background:#fff;border:1px solid #e2e5ef;border-radius:10px;box-shadow:0 12px 32px rgba(13,31,78,.18);padding:14px;z-index:1200;font-family:var(--font-body,"Source Sans 3",sans-serif)}',
      '.bbauth-menu[hidden]{display:none}',
      '.bbauth-menu .who{font-weight:700;color:var(--navy,#0d1f4e)}',
      '.bbauth-menu .meta{font-size:.82rem;color:#6b7280;word-break:break-all;margin:2px 0 12px}',
      '.bbauth-menu button{width:100%;text-align:center;font:600 .88rem var(--font-body,"Source Sans 3",sans-serif);color:var(--navy,#0d1f4e);background:#f5f6fa;border:1.5px solid #d0d4e0;border-radius:8px;padding:9px;cursor:pointer}',
      '.bbauth-menu button:hover{border-color:var(--gold,#b8973a)}',
      '.bbauth-mobile{padding:12px 20px;border-top:1px solid #e2e5ef;font-family:var(--font-body,"Source Sans 3",sans-serif)}',
      '.bbauth-mobile .bbauth-navbtn{width:100%;margin-top:6px}',
      '.bbauth-mobile .who{font-weight:700;color:var(--navy,#0d1f4e)}',
      '.bbauth-overlay{position:fixed;inset:0;z-index:100000;background:rgba(13,31,78,.6);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto}',
      '.bbauth-dialog{position:relative;background:#fff;border-radius:14px;width:100%;max-width:460px;box-shadow:0 24px 60px rgba(0,0,0,.35);outline:none}',
      '.bbauth-close{position:absolute;top:10px;right:12px;background:none;border:0;font-size:1.6rem;line-height:1;color:#6b7280;cursor:pointer;padding:4px 8px;border-radius:6px}',
      '.bbauth-panel{padding:32px 30px 28px;font-family:var(--font-body,"Source Sans 3",sans-serif);color:#2c2c2c}',
      '.bbauth-page .bbauth-panel{background:#fff;border:1px solid #e2e5ef;border-radius:14px;max-width:460px;margin:0 auto;box-shadow:0 8px 28px rgba(13,31,78,.08)}',
      '.bbauth-panel h2{font-family:var(--font-heading,"Oswald",sans-serif);font-size:1.5rem;color:var(--navy,#0d1f4e);letter-spacing:.03em;text-transform:uppercase;margin:0 0 8px}',
      '.bbauth-panel p{margin:0 0 16px;line-height:1.6;color:#4a5568;font-size:.95rem}',
      '.bbauth-panel .fine{font-size:.8rem;color:#6b7280;margin:14px 0 0}',
      '.bbauth-panel label{display:block;font:700 .75rem var(--font-body,"Source Sans 3",sans-serif);text-transform:uppercase;letter-spacing:.05em;color:#4a5068;margin:0 0 5px}',
      '.bbauth-panel .req{color:#c0392b}',
      '.bbauth-panel input[type=text],.bbauth-panel input[type=email]{width:100%;box-sizing:border-box;font:1rem var(--font-body,"Source Sans 3",sans-serif);padding:10px 12px;border:1.5px solid #d0d4e0;border-radius:8px;background:#f8f9fc}',
      '.bbauth-panel input:focus-visible{outline:3px solid var(--gold,#b8973a);outline-offset:1px;background:#fff}',
      '.bbauth-panel input[readonly]{background:#eef0f6;color:#6b7280}',
      '.bbauth-row{display:flex;gap:12px}.bbauth-row>div{flex:1;min-width:0}',
      '.bbauth-field{margin-bottom:16px}',
      '.bbauth-hint{font-size:.8rem;color:#6b7280;margin-top:5px;min-height:1.1em}',
      '.bbauth-hint.ok{color:#1a7f37;font-weight:600}',
      '.bbauth-err{font-size:.82rem;color:#c0392b;font-weight:600;margin-top:5px}',
      '.bbauth-invalid{border-color:#c0392b!important;box-shadow:0 0 0 3px rgba(192,57,43,.12)}',
      '.bbauth-banner{border:1px solid #e3b4ae;background:#fdf1ef;color:#9b2c20;border-radius:8px;padding:10px 12px;font-size:.88rem;margin-bottom:14px}',
      '.bbauth-demo{border:1px dashed #b8973a;background:#fbf6e8;color:#6b5517;border-radius:8px;padding:10px 12px;font-size:.82rem;line-height:1.5;margin-bottom:16px}',
      '.bbauth-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;box-sizing:border-box;font:700 .95rem var(--font-body,"Source Sans 3",sans-serif);border-radius:8px;padding:12px 16px;cursor:pointer;border:1.5px solid #d0d4e0;background:#fff;color:#1f2937}',
      '.bbauth-btn:hover{border-color:var(--gold,#b8973a)}',
      '.bbauth-btn.primary{background:var(--gold,#b8973a);border-color:var(--gold,#b8973a);color:#fff;text-transform:uppercase;letter-spacing:.06em;font-family:var(--font-heading,"Oswald",sans-serif)}',
      '.bbauth-btn[disabled]{opacity:.6;cursor:progress}',
      '.bbauth-panel label.bbauth-check{display:flex;gap:10px;align-items:flex-start;font-size:.86rem;line-height:1.55;color:#4a5068;margin:4px 0 18px;text-transform:none;letter-spacing:0;font-weight:400}',
      '.bbauth-check input{margin-top:4px;flex-shrink:0}',
      '@media(min-width:601px){.nav-auth{margin-right:44px}}',
      '.bbauth-check a{color:var(--navy,#0d1f4e);font-weight:700}',
      '@media(max-width:480px){.bbauth-panel{padding:28px 20px 24px}.bbauth-row{flex-direction:column;gap:0}}'
    ].join('\n');
    document.head.appendChild(h('style', { id: 'bbauth-style' }, css));
  }

  /* ============================================================
     Sign-in / profile panel (used in the dialog and on login.html)
  ============================================================ */
  var G_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';

  function mount(container, opts) {
    opts = opts || {};
    container.textContent = '';
    var panel = h('div', { class: 'bbauth-panel' });
    container.appendChild(panel);
    var done = function (s) { if (opts.onDone) opts.onDone(s); };

    function showSignIn() {
      panel.textContent = '';
      var banner = h('div', { class: 'bbauth-banner', role: 'alert', hidden: true });
      var gslot = h('div', { id: 'bbauth-gslot', style: 'display:flex;justify-content:center;min-height:44px' });
      panel.appendChild(h('h2', { id: 'bbauth-title', text: 'Sign in' }));
      panel.appendChild(h('p', { text: opts.reason || 'Sign in with your Google account to continue. You do not need to create a password.' }));
      panel.appendChild(banner);

      function fail(msg) { banner.textContent = msg; banner.hidden = false; }
      function handle(p) {
        banner.hidden = true;
        return p.then(function (s) { setSession(s); s.profileComplete ? done(s) : showProfile(); })
                .catch(function (e) {
                  fail(e && e.status === 401 || e && e.status === 403
                    ? 'Google sign-in was not accepted. Please try again.'
                    : 'We could not reach the sign-in service. Please check your connection and try again.');
                });
      }

      if (CFG.mode === 'server') {
        panel.appendChild(gslot);
        loadGis().then(function () {
          google.accounts.id.initialize({ client_id: CFG.googleClientId, ux_mode: 'popup', auto_select: false,
            callback: function (r) { handle(provider.signInGoogle({ credential: r.credential })); } });
          google.accounts.id.renderButton(gslot, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width: 300 });
        }).catch(function () {
          fail('Google sign-in could not load. Check your internet connection, then reload this page.');
        });
      } else {
        // DEMO: stands in for Google's account chooser (signs in as one sample account)
        panel.appendChild(h('div', { class: 'bbauth-demo' },
          h('strong', { text: 'Demo mode. ' }),
          'This is a simulation, not real Google sign-in, and is not secure. The button below signs you in as a sample account.'));
        var gb = h('button', { type: 'button', class: 'bbauth-btn', onclick: function () {
          handle(provider.signInGoogle({ email: 'demo.user@example.com', name: 'Juan Dela Cruz' }));
        } });
        gb.innerHTML = G_LOGO + '<span>Continue with Google (demo)</span>';
        panel.appendChild(gb);
      }
      panel.appendChild(h('p', { class: 'fine', text: 'We only receive your name and email from Google. We never see your Google password.' }));
    }

    function showProfile() {
      var u = session.user;
      panel.textContent = '';
      panel.appendChild(h('h2', { id: 'bbauth-title', text: 'Complete your profile' }));
      panel.appendChild(h('p', { text: 'Welcome! Since this is your first time, please confirm your name. You only need to do this once. Next time you sign in with Google, you will go straight in.' }));

      var errBox = h('div', { class: 'bbauth-banner', role: 'alert', hidden: true });
      panel.appendChild(errBox);

      var first = h('input', { type: 'text', id: 'bbauth-first', autocomplete: 'given-name', maxlength: '50', value: u.firstName || u.suggestedFirst || '', 'aria-required': 'true' });
      var last  = h('input', { type: 'text', id: 'bbauth-last', autocomplete: 'family-name', maxlength: '50', value: u.lastName || u.suggestedLast || '', 'aria-required': 'true' });
      var consent = h('input', { type: 'checkbox', id: 'bbauth-consent' });
      var save = h('button', { type: 'submit', class: 'bbauth-btn primary', text: 'Save and continue' });

      function fieldErr(input, msg) {
        var old = input.parentNode.querySelector('.bbauth-err'); if (old) old.remove();
        input.classList.toggle('bbauth-invalid', !!msg);
        if (msg) { input.setAttribute('aria-invalid', 'true'); input.parentNode.appendChild(h('div', { class: 'bbauth-err', text: msg })); }
        else input.removeAttribute('aria-invalid');
      }

      [first, last].forEach(function (i) { i.addEventListener('input', function () { fieldErr(i, ''); }); });

      var privacyLink = h('a', { href: CFG.privacyNoticeUrl, target: '_blank', rel: 'noopener', text: 'Privacy Notice' });
      var form = h('form', { novalidate: true, onsubmit: function (e) {
        e.preventDefault(); errBox.hidden = true;
        var problems = [];
        var fe = nameError(first.value, 'first name'); fieldErr(first, fe); if (fe) problems.push(first);
        var le = nameError(last.value, 'last name');   fieldErr(last, le);  if (le) problems.push(last);
        if (!consent.checked) { errBox.textContent = 'Please tick the box to agree to the Privacy Notice.'; errBox.hidden = false; if (!problems.length) problems.push(consent); }
        if (problems.length) { problems[0].focus(); return; }
        save.disabled = true; save.textContent = 'Saving…';
        provider.saveProfile({ firstName: cleanName(first.value), lastName: cleanName(last.value), privacyConsent: true })
          .then(function (s) { setSession(s); done(s); })
          .catch(function (err) {
            save.disabled = false; save.textContent = 'Save and continue';
            if (err && err.status === 401) { errBox.textContent = 'Your session expired. Please sign in again.'; errBox.hidden = false; setSession(null); showSignIn(); }
            else { errBox.textContent = 'We could not save your profile. Please try again.'; errBox.hidden = false; }
          });
      } },
        h('div', { class: 'bbauth-row' },
          h('div', { class: 'bbauth-field' }, h('label', { for: 'bbauth-first' }, 'First name ', h('span', { class: 'req', text: '*' })), first),
          h('div', { class: 'bbauth-field' }, h('label', { for: 'bbauth-last' }, 'Last name ', h('span', { class: 'req', text: '*' })), last)),
        h('label', { class: 'bbauth-check', for: 'bbauth-consent' }, consent,
          h('span', {}, 'I agree that the Business Bureau may store my name and email to manage my account and chat, as described in the ', privacyLink, ' (Data Privacy Act of 2012).')),
        save);
      panel.appendChild(form);
      panel.appendChild(h('button', { type: 'button', class: 'bbauth-btn', style: 'margin-top:10px', text: 'Use a different Google account',
        onclick: function () { provider.signOut().then(function () { setSession(null); showSignIn(); }); } }));
      first.focus();
    }

    ready().then(function () {
      if (isComplete()) done(session);
      else if (session) showProfile();
      else showSignIn();
    });
  }

  var gisPromise = null;
  function loadGis() {
    if (gisPromise) return gisPromise;
    gisPromise = new Promise(function (res, rej) {
      if (window.google && google.accounts && google.accounts.id) return res();
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = res; s.onerror = function () { gisPromise = null; rej(new Error('gis')); };
      document.head.appendChild(s);
    });
    return gisPromise;
  }

  /* ============================================================
     Dialog + requireSignIn
  ============================================================ */
  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (e) { return !e.disabled && e.offsetParent !== null; });
  }

  function openDialog(opts) {
    return new Promise(function (resolve, reject) {
      var opener = document.activeElement;
      var dlg = h('div', { class: 'bbauth-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'bbauth-title', tabindex: '-1' });
      var overlay = h('div', { class: 'bbauth-overlay' }, dlg);
      var inner = h('div');
      var closed = false;

      function close(result, err) {
        if (closed) return; closed = true;
        document.removeEventListener('keydown', onKey, true);
        overlay.remove(); document.body.style.overflow = '';
        if (opener && opener.focus) try { opener.focus(); } catch (e) {}
        if (err) {
          if (opts.cancelTo) { window.location.href = opts.cancelTo; }
          reject(err);
        } else resolve(result);
      }
      function cancel() { close(null, new Error('cancelled')); }
      function onKey(e) {
        if (e.key === 'Escape') { e.stopPropagation(); cancel(); return; }
        if (e.key === 'Tab') {
          var f = focusables(dlg); if (!f.length) return;
          var first = f[0], last = f[f.length - 1];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === dlg)) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
      overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) cancel(); });
      dlg.appendChild(h('button', { type: 'button', class: 'bbauth-close', 'aria-label': 'Close sign-in', text: '×', onclick: cancel }));
      dlg.appendChild(inner);
      document.body.appendChild(overlay); document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', onKey, true);
      mount(inner, { reason: opts.reason, onDone: function (s) { close(s); } });
      setTimeout(function () { var f = focusables(inner)[0]; (f || dlg).focus(); }, 30);
      // move focus into the profile form when the panel changes
      new MutationObserver(function () {
        if (!dlg.contains(document.activeElement)) { var f = focusables(inner)[0]; if (f) f.focus(); }
      }).observe(inner, { childList: true, subtree: true });
    });
  }

  /* Resolves with the session once the user is signed in with a complete
     profile. Rejects if they close the dialog (or redirects to opts.cancelTo). */
  function requireSignIn(opts) {
    opts = opts || {};
    injectStyles();
    return ready().then(function () {
      return isComplete() ? session : openDialog(opts);
    });
  }

  function guardPage(key, opts) {
    if (!CFG.requireSignInFor || !CFG.requireSignInFor[key]) return Promise.resolve(null);
    document.documentElement.setAttribute('data-bb-page', key);   // so Sign out on this page returns home
    return requireSignIn(Object.assign({ cancelTo: CFG.homePage }, opts || {})).catch(function () { return null; });
  }
  function isGated(key) { return !!(CFG.requireSignInFor && CFG.requireSignInFor[key]); }

  /* ============================================================
     Header account button (desktop dropdown + mobile menu)
  ============================================================ */
  function displayName(u) { return u.firstName ? u.firstName + ' ' + u.lastName : u.email; }

  function signOut() {
    return provider.signOut().then(function () {
      setSession(null);
      var gated = Object.keys(CFG.requireSignInFor || {}).some(function (k) {
        return CFG.requireSignInFor[k] && (document.documentElement.getAttribute('data-bb-page') === k);
      });
      if (gated) window.location.href = CFG.homePage;
    });
  }

  function renderHeader() {
    var ul = document.querySelector('.nav-links');
    var mm = document.getElementById('mobileMenu');
    if (!ul && !mm) return;
    injectStyles();
    var u = session && session.user && session.profileComplete ? session.user : null;
    var demoTag = CFG.mode === 'server' ? '' : ' (demo)';

    if (ul) {
      var li = ul.querySelector('.nav-auth');
      if (!li) { li = h('li', { class: 'nav-auth' }); ul.appendChild(li); }
      li.textContent = '';
      if (!u) {
        li.appendChild(h('button', { type: 'button', class: 'bbauth-navbtn', text: 'Sign in',
          onclick: function () { requireSignIn({ reason: 'Sign in with your Google account to continue.' }).catch(function () {}); } }));
      } else {
        var menu = h('div', { class: 'bbauth-menu', id: 'bbauth-menu', hidden: true },
          h('div', { class: 'who', text: displayName(u) }),
          h('div', { class: 'meta', text: u.email + demoTag }),
          h('button', { type: 'button', text: 'Sign out', onclick: signOut }));
        var btn = h('button', { type: 'button', class: 'bbauth-navbtn bbauth-user', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'bbauth-menu', 'aria-label': 'Account menu for ' + displayName(u),
          onclick: function (e) { e.stopPropagation(); var open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); } });
        btn.appendChild(h('span', { class: 'bbauth-chip-name', text: u.firstName }));
        btn.appendChild(document.createTextNode(' ▾'));
        li.appendChild(btn); li.appendChild(menu);
        if (!document.documentElement.hasAttribute('data-bb-menu')) {
          document.documentElement.setAttribute('data-bb-menu', '1');
          document.addEventListener('click', function (e) {
            var m = document.getElementById('bbauth-menu'), b = m && m.parentNode.querySelector('.bbauth-navbtn');
            if (m && !m.hidden && !m.contains(e.target) && e.target !== b) { m.hidden = true; if (b) b.setAttribute('aria-expanded', 'false'); }
          });
          document.addEventListener('keydown', function (e) {
            var m = document.getElementById('bbauth-menu');
            if (e.key === 'Escape' && m && !m.hidden) { m.hidden = true; var b = m.parentNode.querySelector('.bbauth-navbtn'); if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); } }
          });
        }
      }
    }

    if (mm) {
      var box = mm.querySelector('.bbauth-mobile');
      if (!box) {
        box = h('div', { class: 'bbauth-mobile' });
        var settings = mm.querySelector('.mobile-settings');
        settings ? mm.insertBefore(box, settings) : mm.appendChild(box);
      }
      box.textContent = '';
      if (!u) {
        box.appendChild(h('button', { type: 'button', class: 'bbauth-navbtn', text: 'Sign in',
          onclick: function () { requireSignIn({ reason: 'Sign in with your Google account to continue.' }).catch(function () {}); } }));
      } else {
        box.appendChild(h('div', { class: 'who', text: displayName(u) }));
        box.appendChild(h('div', { style: 'font-size:.82rem;color:#6b7280;word-break:break-all', text: u.email + demoTag }));
        box.appendChild(h('button', { type: 'button', class: 'bbauth-navbtn', text: 'Sign out', onclick: signOut }));
      }
    }
  }

  /* ============================================================
     Public API
  ============================================================ */
  window.BBAuth = {
    config: CFG,
    ready: ready,
    getSession: function () { return session; },
    isSignedIn: isComplete,
    isGated: isGated,
    requireSignIn: requireSignIn,
    guardPage: guardPage,
    mount: function (el, o) { injectStyles(); mount(el, o); },
    signOut: signOut,
    onChange: function (fn) { listeners.push(fn); if (session) fn(session); },
    validate: { name: nameError },
    /* only allow redirects to a page in this same folder, e.g. "renewal.html" */
    safeNext: function (v) { return /^[A-Za-z0-9_-]+\.html$/.test(v || '') ? v : CFG.homePage; }
  };

  if (CFG.mode !== 'server' && window.console) console.warn('[BBAuth] DEMO mode: sign-in is simulated and NOT secure. Set mode: "server" in auth-config.js for production.');
  document.addEventListener('DOMContentLoaded', function () { ready().then(renderHeader); renderHeader(); });
})();