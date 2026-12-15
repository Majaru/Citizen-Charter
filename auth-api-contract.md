# Business Bureau sign-in — server contract

The front end (`auth.js`, `auth-config.js`, `login.html`) is finished. To go live,
the bureau's server must provide the endpoints below, then set in `auth-config.js`:

```js
mode: 'server',
apiBase: '/api/auth',          // or the full cloud URL
googleClientId: '<OAuth Web client ID>'
```

Sign-in is **Google only**. No password is created, sent or stored.

## Endpoints (all JSON, all under `apiBase`)

| Method | Path | Body / query | Success | Errors |
|---|---|---|---|---|
| GET  | `/me` | – | `200 { user, profileComplete }` | `401` if not signed in |
| POST | `/google` | `{ credential }` (Google ID token) | `200 { user, profileComplete }` + sets session cookie | `401` token invalid |
| POST | `/profile` | `{ firstName, lastName, privacyConsent: true }` | `200 { user, profileComplete: true }` | `400` invalid, `401` |
| POST | `/logout` | – | `204` and clears the cookie | – |

`user` = `{ email, firstName, lastName }` (empty strings until the profile is saved).
On the first sign-in `/google` may also return `suggestedFirst` and `suggestedLast`
(Google's `given_name` / `family_name`); the profile form uses them to prefill the name fields.
`profileComplete` is `true` only when first name and last name are stored. The front end asks for
the name **once**: when `/google` or `/me` returns `profileComplete: true`, the profile form is skipped
and the user goes straight in on every later sign-in.

## What the server must do

**Google token (`POST /google`)** — verify the ID token with Google's libraries/keys:
signature, `iss` is `accounts.google.com`, `aud` equals your client ID, not expired,
and `email_verified` is true. Create the user record on first sign-in (email as the unique key).

**Session** — issue a random session ID in a cookie that is `HttpOnly`, `Secure`,
`SameSite=Lax` (or `Strict`), with a sensible expiry. Do not put tokens in
`localStorage`. The front end sends `credentials: 'include'` and the header
`X-Requested-With: BBAuth` on every call; reject state-changing requests that
lack the header (basic CSRF protection) and check the `Origin`.

**Validation (repeat the front end's rules — never trust the browser)**
- Names: 1–50 characters, letters, spaces, `. ' ’ -`.
- `privacyConsent` must be `true`; store the time and the Privacy Notice version.

**Enforce sign-in on the real endpoints.** Hiding a page in the browser is not
security. Every endpoint that submits a renewal or application, reads an
application, or posts to chat must require a valid session and check that the
record belongs to that user. Rate-limit `/google` and `/profile`.

**Allow list / CSP** — Google's button loads `https://accounts.google.com/gsi/client`;
if you use a Content-Security-Policy, allow that script and frame. Add your site's
exact origin to the OAuth client's "Authorized JavaScript origins" in Google Cloud.

## Application history (`view-application-status.html`)

The status page no longer searches by control number. It lists the signed-in user's
own applications, newest first. Set the URL in `auth-config.js` → `applicationsApi`.

| Method | Path | Success | Errors |
|---|---|---|---|
| GET | `/api/applications` | `200 [ application, … ]` (or `{ "applications": [ … ] }`) | `401` not signed in |

Return **only the applications that belong to the session's user** (match on the
account, never on a control number or email sent by the browser). Each application:

```json
{
  "controlNo": "BNP0710260001",
  "type": "New Business Permit (Online)",
  "submittedAt": "2026-07-10T09:30:00Z",
  "status": "under_review",
  "business": "JDC Trading Co.",
  "note": "Your application has been received and is in queue for review."
}
```

- `status` is one of `under_review`, `remark`, `payment_needed`, `permit_ready`.
- **Remarks:** when `status` is `remark`, `remark` is a free-text comment written by the
  Business Bureau representative (plain text; the page escapes it). The representative does
  not pick documents. The applicant replies with up to three files using the
  **Submit Document 1 / 2 / 3** buttons (below).
- The list card shows `controlNo`, `type`, `submittedAt` (as a date) and `status`.
  The detail view also uses the optional fields `remark`, `submittedDocs`, `forwarded`,
  `paid`, `payment { amount, reference, instructions[] }`, `address` and
  `lineOfBusiness[]` (see the sample records in `view-application-status.html`).
- **Printable copy (Unified Application Form):** the status page builds one PDF, the official
  Annex 1, from the application on file. For that, applications that were forwarded to the
  Regulatory Offices (`forwarded: true`) must include:
  - `uaf`: the submitted form values as a flat object keyed by the form's field ids and radio
    names (`bizName`, `dtiReg`, `tin`, `bizStructure`, `ownerSurname`, `ownerGiven`, `mobileNo`,
    `sameAsMain`, `bizDesc`, `printedName`, `designation`, … — see the sample records in
    `view-application-status.html` and the list at the top of `annex1-pdf.js`), plus an optional
    `signature` (PNG data URL).
  - `lineOfBusiness`: `[{ category, capital, lobCode, psic, products, units, grossSales }]`.
    `lobCode` and `psic` are filled in by the Business Bureau representative.
  **Two lines of business or fewer:** one page, with the Line of Business section filled in.
  **Three or more:** that section on page 1 says "See page 2", and a second page (the Line of
  Business sheet) lists all of them with the capital of each.
- The server creates the record when it receives a submission; the browser does not.
  Control number format used today: 3-letter type code (`BNP` new, `RNP` renewal) +
  `MMDDYY` + 4 digits.
- Walk-in applications are not tied to a Google account, so they do not appear here
  unless staff link them to an account.

### Replying to a remark: Submit Document 1 / 2 / 3

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| POST | `/api/applications/{controlNo}/documents` | `multipart/form-data`: `slot` (1, 2 or 3), `file` | `200 { "slot": 1, "name": "clearance.pdf" }` | `400` bad file, `401`, `403` not this user's application, `413` too large |

- Only accept the upload if `{controlNo}` belongs to the session's user and the application
  has a remark. A new file in the same `slot` replaces the previous one.
- Accept JPG, JPEG and PNG images only (no PDFs), up to 10 MB each; check the real file type (the file's
  signature), not just the extension.
- Include `submittedDocs: [{ "slot": 1, "name": "clearance.pdf" }]` on the application in
  `GET /api/applications` so the page shows what was already sent.

### Business permit download (status `permit_ready`)

| Method | Path | Success | Errors |
|---|---|---|---|
| GET | `/api/applications/{controlNo}/permit` | `200` with the permit as `application/pdf` (send `Content-Disposition: attachment; filename="…"` to name the file) | `401`, `403` not this user's application, `404`/`409` permit not available yet |

- The page shows a **Download Business Permit** button when an application's `status` is
  `permit_ready`, and fetches this URL when it is clicked. The official permit format has not
  been provided yet, so in demo mode the page produces a clearly marked **SAMPLE** placeholder.
- Only serve the file to the signed-in owner of the application, and only once it is final.
- Cross-origin setups must expose `Content-Disposition` (`Access-Control-Expose-Headers`)
  for the file name to be used.

## Occupational Permit (`occupational-permit.html`)

Control number prefix `OCP` (e.g. `OCP0612260013`), type `Occupational Permit (Online)`.
Sign-in is required (`requireSignInFor.occupational`). Like the other forms, the page builds the
control number itself today; when the server takes over, it should create the application and
return it from `GET /api/applications` (the status page already lists `OCP…` records and has an
"Occupational" type filter). A permit that reaches `permit_ready` downloads through the same
`GET /api/applications/{controlNo}/permit` endpoint.

**Submitted fields:** `lastName`, `firstName`, `middleName`, `suffix`, `gender`, `civilStatus`,
`dateOfBirth` (age is calculated, never trusted from the browser), `placeOfBirth`, `philsysId`
(optional, 12 or 16 digits), `homeAddress`, `email`, `mobile` (`09` + 9 digits), `companyName`,
`jobPosition`, `isEntertainer`, `worksInNightclub`, and the payment fields `orNumber`,
`orExtension`, `orAmount`, `orDate`, plus the uploaded documents (JPG, JPEG or PNG images only, up to **2 MB** each).

**Required documents (2026 Citizen's Charter) — enforce these on the server too**
- Always: Certificate of Employment, and Official Receipt (City Treasurer's Office). The receipt is uploaded on the
  Payment step, together with the OR number, extension, amount and date.
- Affidavit of Consent (notarized): applicants below 18; and ages 18 to 20 who work in a night club
  or similar place of amusement. The page shows this upload only when it applies.
- Entertainers, masseurs and bar attendants: Birth Certificate (Philippine Statistics Authority), Valid ID of
  the parent or qualified guardian (for the parent's consent with appearance) and Health ID.
- The entertainer, masseur and bar attendant documents (Birth Certificate, parent/guardian ID, Health ID) are
  shown only when the applicant ticks "entertainer, masseur or bar attendant"; they are hidden and not
  required otherwise.
- Fee: Php 125.00 (new or updated renewal), Php 156.25 (late renewal), paid at the City Treasurer's
  Office before applying. Applicants below 18, and entertainers/masseurs/bar attendants aged 18 to 20,
  must also appear at the Business Bureau for an interview.
- The email field says "Your verification code will be sent here": the server must send that code and
  the front end needs a verification step (not built yet).

## Data Privacy Act (R.A. 10173)
Name and email are personal data. Publish a Privacy Notice (set its URL in
`privacyNoticeUrl`), keep the consent record, restrict database access, and agree
retention/deletion rules with the bureau's data protection officer.