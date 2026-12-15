/* ============================================================
   auth-config.js — sign-in settings for the Business Bureau site.
   Loaded BEFORE auth.js on every page.

   mode
     'demo'   Browser-only simulation so the screens can be tried and
              tested. NOT SECURE: accounts live in this browser's
              localStorage and anyone can bypass it. Never use in production.
     'server' Real Google sign-in. The bureau's server verifies the Google
              token and keeps the session in a secure cookie.
              See auth-api-contract.md for the endpoints it must provide.

   requireSignInFor   which parts of the site need a signed-in user.
   NOTE: gating in the browser only guides the user. The server must
   ALSO reject unauthenticated calls to submit / track / chat endpoints.
============================================================ */
window.BB_AUTH_CONFIG = {
  mode: 'demo',

  // server mode only
  apiBase: '/api/auth',                 // base URL of the auth endpoints
  applicationsApi: '/api/applications', // GET → the signed-in user's application history
  googleClientId: '',                   // OAuth 2.0 "Web application" client ID

  requireSignInFor: {
    renewal: true,            // renewal.html
    occupational: true,       // occupational-permit.html
    onlineApplication: true,  // "Proceed with Online" + submit in pre-assessment.html
    status: true              // view-application-status.html (the user's application history)
  },

  homePage: 'business-bureau.html',
  loginPage: 'login.html',
  privacyNoticeUrl: 'about.html'        // change to the bureau's Privacy Notice page
};