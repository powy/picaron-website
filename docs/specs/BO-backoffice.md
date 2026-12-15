# BO: Order back-office

Scope: backoffice
Status: spec approved

The analysis behind this spec (options, trade-offs, the full list of questions) is
[`docs/backoffice-besoins.md`](../backoffice-besoins.md), in French. Its question references (A1, U5, T1…)
are quoted below.

## Goal

The Picaron partners see the orders of the v3 shop in a browser, find the ones to ship, mark them shipped
with a tracking number or cancel them, and create the Mondial Relay label. Nothing is installed on their
computers and no secret is stored there.

## Non-goals

- Labels for several orders at once (U4).
- Editing an order: address, pickup point, phone, products (U6). A wrong order is cancelled and redone, or
  fixed in the database by the owner.
- Internal notes on orders (U7).
- Refunds: they stay in the Stripe dashboard (U8). The back-office only links to the payment.
- Orders of the v2 shop (U10).
- Colissimo labels. Colissimo orders are listed and marked shipped with a tracking number typed by hand.
- New order statuses (U3): the five existing ones stay.
- Roles: every partner has the same rights (U2).
- Statistics, dashboards, charts.

## Requirements

### Access

- BO-R1: The back-office screens are a static site of their own, built and deployed apart from the public
  site. The public site's build contains no back-office code.
- BO-R2: The admin API is a Scaleway function of its own (`admin`), with its own entry point next to
  `functions/api/handler.ts`. The public `api` function gets no admin route and no Mondial Relay secret.
- BO-R3: Every admin API route refuses a request (401) unless it carries a valid Cloudflare Access token:
  signature checked against the Access team's public keys, audience and issuer checked, not expired. The
  partner's identity is the token's email.
- BO-R4: The screens reach the admin API through a relay on the back-office's own domain (a Cloudflare
  Pages Function under `/api/`), which forwards the request with the Access token. The browser never calls
  the Scaleway address directly.
- BO-R5: For local work and tests, a mock login (a fixed partner email) replaces the Access check. The
  configuration refuses it outside the local environment, the same way mock payment is refused today.

### Order list

- BO-R6: The list shows, for each order: order number, date, customer name, products with quantities,
  total, delivery method, status, tracking number.
- BO-R7: The list opens on "to ship": paid orders not yet shipped, oldest first.
- BO-R8: Filters: status, delivery method, period (from, to). Filters combine.
- BO-R9: Search by customer name, email, order number or tracking number.
- BO-R10: Each status shows its count. The list is paged by the server, 50 orders per page, newest first
  outside "to ship".

### Order detail

- BO-R11: The detail shows everything the order holds: products, amounts, shipping fee, customer email and
  phone, language, billing address, pickup point or delivery address, dates, and whether the confirmation
  email went out.
- BO-R12: The detail links to the payment in the Stripe dashboard (test or live, by environment).
- BO-R13: The detail shows the order's history: each action with its date and the partner who did it.

### Actions

- BO-R14: A partner marks a paid order as shipped by giving its tracking number. The order stores the
  number and the shipping date. Only a paid order can be marked shipped.
- BO-R15: A partner cancels a paid order, after a confirmation. The screen says the refund is done in
  Stripe and links to the payment.
- BO-R16: A partner corrects the tracking number of a shipped order. No email is sent again.
- BO-R17: Every action (shipped, cancelled, tracking corrected, label created, email sent again) adds one
  history row: order, partner email, action, date, details. Rows are never changed or deleted.
- BO-R18: A status change applies only if the order still has the status the partner saw. Otherwise the
  API answers 409 and the screen reloads the order. Two clicks never apply an action twice.

### Shipped email

- BO-R19: Marking an order shipped sends the customer one email in the order's language (French or
  English): the parcel has left, the tracking number, the carrier's tracking link, and for Mondial Relay
  the pickup point. It goes through the existing mailer and its routing rules.
- BO-R20: The email is sent at most once per order by BO-R14; the order stores when. If sending fails, the
  order stays shipped, the detail says the email did not go out, and a button sends it again.

### Export

- BO-R21: A button exports the orders matching the current filters and search as a CSV file: order number,
  date, status, customer name, email, products, total, shipping fee, delivery method, tracking number,
  shipping date. The file opens correctly in Excel with French settings (UTF-8 with BOM, `;` separator),
  and a cell starting with `=`, `+`, `-` or `@` is neutralised.

### Mondial Relay label

- BO-R22: On a paid Mondial Relay order, a partner creates the label after typing the parcel's weight. The
  admin function calls Mondial Relay and stores on the order: shipment number, carrier, weight, label, and
  the creation date. The shipment number becomes the order's tracking number.
- BO-R23: An order gets at most one shipment, even with two clicks or two partners at once. The shipment
  number is stored as soon as the shipment exists, before the label's file is fetched. Creating a label for
  an order that has a shipment never makes another: it returns the existing label, fetching its file first
  if the order does not have it yet.
- BO-R24: The stored label can be opened and printed again at any time without calling Mondial Relay. While
  an order holds a shipment without its file, the screens offer to fetch it again.
- BO-R25: Creating a label does not mark the order shipped: the partner does that when the parcel is
  dropped off (BO-R14, with the tracking number already filled in).
- BO-R26: Label creation is behind the setting `ADMIN_LABELS`, off by default. When off, the screens show
  no label button and the API refuses the route.

## Constraints

- Secrets (database, Mondial Relay, SMTP) live only on the Scaleway `admin` function, set through
  Terraform. The screens and the relay hold none.
- Schema changes are idempotent additions to `scripts/db/schema.sql` (`ADD COLUMN IF NOT EXISTS`), safe
  on the existing staging table. Nothing is renamed or dropped.
- No new major dependency. The Access token check uses Node's built-in `crypto`. Anything more is
  proposed, not added.
- The agent writes Terraform and documents the manual steps. It never applies Terraform, never touches
  Cloudflare, Stripe or Scaleway, and uses no staging or production secret.
- Shared code (database access, configuration, order reading, mailer) stays in `lib/server`; the admin
  function is a second entry point.
- The back-office screens are in French only: its users are the partners.
- Personal data: the admin API returns customer data only to an authenticated partner, and never logs it.

## Open questions

None blocks S1 to S4. Q1 blocks the real Mondial Relay adapter only (end of S5).

| ID | Question | Default assumption | If wrong | Answer | Why |
|---|---|---|---|---|---|
| BO-Q1 | T1: Mondial Relay contract: brand code, API credentials, SOAP (`WSI2_CreationEtiquette`) or REST Connect, offers | None: the real adapter waits | The adapter is rewritten | In part (owner, 2026-12-12): try the older SOAP web service first (`WSI2_CreationEtiquette`: code enseigne, code marque, private key and its security hash), pickup-point deliveries only; the contract's own values are not known yet | Least change to try first; the contract is not signed or its values are not known |
| BO-Q2 | T4: label format | A4 PDF | One setting to change | | |
| BO-Q3 | T5: sender address on labels | One Picaron address, a setting of the admin function | A setting per partner to add | | |
| BO-Q4 | T3: parcel weight | Typed by the partner for each label, no computed default | A default per product to add | | |
| BO-Q5 | A8: how long orders are kept, and the mention of partner access in the privacy policy | No deletion for now; the policy text is the owner's to write | A purge job to add | | |
| BO-Q6 | Which partner emails may log in | Set in Cloudflare Access by the owner, not in code | None | | |
| BO-Q7 | The back-office address | `admin.picaron.fr`, and `admin-staging.picaron.fr` for staging | Settings to change | | |
| BO-Q8 | Where the back-office screens live in the repo and how they are built | A second Next.js static export in `admin/`, sharing `package.json` and types | S2 is reorganised | | |

## Decisions

- BO-D1 (by: me, 2026-12-12): hosted back-office behind Cloudflare Access, talking to an admin API (A1,
  A2: option 5.3 of the analysis). Why: nothing to install, no database key on any computer, one version
  for everyone. ADR: none
- BO-D2 (by: me, 2026-12-12): screens in a separate Cloudflare Pages project (A9), API in a separate
  Scaleway function (A10). Why: the public shop holds no admin code and no Mondial Relay secret, and an
  admin change never redeploys the function that takes payments. ADR: none
- BO-D3 (by: me, 2026-12-12): login by a code sent by email, through Cloudflare Access (A3); the API checks
  the Access token. Why: no password to manage, free for a few users. ADR: none
- BO-D4 (by: me, 2026-12-12): the Access token reaches the API through a relay on the back-office domain
  (A11). Why: the Scaleway address is on another domain, so the browser would not send the token there.
  ADR: none
- BO-D5 (by: me, 2026-12-12): the code stays in this repo; staging and production are two addresses, not
  a switch in the screens (A6, A7). Why: shared types and CI; no risk of acting on real orders while
  testing. ADR: none
- BO-D6 (by: me, 2026-12-12): a history of who did what (A4), same rights for everyone (U2). Why: cheap,
  and useful for the GDPR. ADR: none
- BO-D7 (by: me, 2026-12-12): scope as listed in Requirements and Non-goals: shipped email yes (U5), CSV
  export yes (U9), labels one by one. Why: only what is useful, nothing fancy. ADR: none
- BO-D8 (by: me, 2026-12-12): marking shipped takes a tracking number typed by hand, and the label comes
  last. Why: the back-office is useful before the Mondial Relay contract details (BO-Q1) are known: the
  label is made on Mondial Relay's site and its number pasted. ADR: none
- BO-D9 (by: agent): the tracking number is required to mark an order shipped. Why: the shipped email is
  useless without it. Alternative: optional.
- BO-D10 (by: agent): creating a label does not mark the order shipped (BO-R25). Why: labels are often
  printed before the parcel is dropped off, and the email should say the parcel has left only when it has.
- BO-D11 (by: agent): cancelling is allowed from `paid` only. Why: `pending` and `failed` orders are
  abandoned carts and need no action; a shipped order is not cancelled, it is refunded in Stripe.
- BO-D12 (by: agent, from S1; confirmed by: me, 2026-12-12): "to ship" is a filter of its own (the default: paid, oldest first), apart
  from the status `paid` (newest first). Status counts follow the delivery, period and search filters, not
  the status one. Why: they say what choosing a status would show. Alternative: counts over all orders.
- BO-D13 (by: agent, from S1; confirmed by: me, 2026-12-12): the period filter counts days in French time, both ends included. Why: the
  partners are in France. Alternative: UTC days.
- BO-D14 (by: agent, from S1; confirmed by: me, 2026-12-12): besides the Access token, the admin API refuses (403) a request whose
  `Origin` is not the allowed origin, which is required outside local; it sends no CORS header. A token
  without an email is refused. Why: the browser only reaches the API through the relay (BO-R4), and the
  email is the partner's identity (BO-R3). Alternative: CORS headers as on the public API.
- BO-D15 (by: agent, from S1; confirmed by: me, 2026-12-12): deleting an order does not delete its history (no cascade). Why: BO-R17.
- BO-D16 (by: agent, from S2; confirmed by: me, 2026-12-12): a new search typed while on "to ship" looks in all orders; a status the
  partner chose is kept. Why: otherwise a shipped order is never found by name or tracking number.
  Alternative: search within the current status.
- BO-D17 (by: agent, from S2; confirmed by: me, 2026-12-12): the relay forwards reads (GET) only, with the Access token and `Origin`
  headers and nothing else, to an https address (plain http on the local machine). S3 opens the methods its
  actions need. Why: the least that can leak or be misused. Alternative: forward everything.
- BO-D18 (by: agent, from S2; confirmed by: me, 2026-12-12): the back-office's Cloudflare Pages project has `admin/` as its root
  directory, and the relay lives in `admin/functions/`. Why: the public site's project never sees it
  (BO-R1). Alternative: one `functions/` folder at the root of the repo, which holds Scaleway's code.
- BO-D19 (by: agent, from S2; confirmed by: me, 2026-12-12): the history actions are stored as `shipped`, `cancelled`,
  `tracking_corrected`, `label_created` and `shipping_email_resent`. Why: the screens name them in French,
  and S3 and S5 write them. Alternative: French codes.
- BO-D20 (by: agent, from S3; confirmed by: me, 2026-12-12): shipping and cancelling apply to a `paid` order only; a tracking correction
  names the number it replaces and is refused (409) if the order has another one by then; the email can be
  sent again only while it has not gone out. Why: BO-R18 without a new column. Alternative: a version number
  on the order.
- BO-D21 (by: agent, from S3; confirmed by: me, 2026-12-12): an action is refused unless it carries the allowed `Origin` (403) and a JSON
  content type (415), and the relay forwards a POST to the four action addresses only. Why: another site
  must not act with a partner's session. Alternative: a CSRF token.
- BO-D22 (by: agent, from S3; confirmed by: me, 2026-12-12): while the email transport is `emailjs`, or no SMTP server is set, no shipped
  email is sent and the order shows it as not sent, to be sent again later. Why: the routing rules send
  customers nothing through EmailJS (BO-R19). Alternative: send the team a copy to forward by hand.
- BO-D23 (by: agent, from S3; confirmed by: me, 2026-12-12): the tracking links are Mondial Relay's tracking page with the number and the
  customer's postal code, and La Poste's with the number. Not tried with a real parcel. Alternative: the
  carriers' home pages, the customer typing the number.
- BO-D24 (by: agent, from S3; confirmed by: me, 2026-12-12): a tracking number is letters, digits, spaces and hyphens, 50 characters at
  most. Why: it goes into an email and an address. Alternative: any text.
- BO-D25 (by: agent, from S3; confirmed by: me, 2026-12-12): the history records a resend only when the email went out. Sending is given
  up after 15 seconds and counts as not sent. Why: the history says what was done, and a hanging mail
  server must not leave the order marked as emailed. Alternative: record every attempt. Known limits: a
  mail server that answers after the 15 seconds still delivers, so a resend can make a second email; a
  function killed in the middle of a send leaves the order marked as emailed.
- BO-D26 (by: agent, from S4; confirmed by: me, 2026-12-12): `GET /admin/orders/export` answers `{ "csv": "<the file>" }` as JSON and the
  screen saves the string as `commandes-<day>.csv`. Why: the relay, both entry points and the router's
  response type carry JSON only, and the relay is the security path: it stays unchanged. Alternative: a
  `text/csv` response, which changes the relay, both handlers and the local servers.
- BO-D27 (by: agent, from S4; confirmed by: me, 2026-12-12): besides `=`, `+`, `-` and `@`, a cell starting with a tab or a line break is
  neutralised too, with a leading apostrophe; a cell holding `;`, `"` or a line break is quoted. Why: those
  characters can precede a formula in some spreadsheets; same protection. Alternative: the four characters
  only.
- BO-D28 (by: agent, from S4; confirmed by: me, 2026-12-12): the file holds every order the filters keep, with no cap and the page
  ignored, in the list's order; the filters are those in the page's address, not text typed in the search box
  and not yet submitted. Why: BO-R21 says the current filters, and the shop sells a few orders a day.
  Alternative: a cap, or a streamed file. Known limit: a function's response has a size limit (to check with
  Scaleway) that tens of thousands of orders would reach.
- BO-D29 (by: agent, from S4; confirmed by: me, 2026-12-12): the file's values are plain text. Excel may drop the leading zeros of a
  tracking number made only of digits. Why: the usual workaround (`="0123"`) is a formula, which BO-R21
  refuses. Alternative: none that keeps BO-R21; the partner sets the column to text.
- BO-D30 (by: agent, from S5; confirmed by: me, 2026-12-12): the label is stored as the PDF itself, in `commandes.etiquette` (BYTEA),
  with `transporteur`, `numero_expedition` (unique), `poids_grammes` and `etiquette_creee_le`. The admin
  queries name their columns (`lib/server/admin/columns.ts`, compared with the table by a test) instead of
  `SELECT *`, so that no list, export or detail reads a PDF. Why: BO-R24 (reprint without the carrier; a
  carrier's link may expire). Alternatives: the carrier's link; a table of its own (a schema addition
  beyond the contract). The shop's reads of an order name their columns too (`ORDER_ROW_COLUMNS`), so none
  loads the file: `findOrderByPublicId` since BO-D34, the payment webhook's two reads (failure notice,
  confirmation claim) since the owner approved that change to the payment path (by: me, 2026-12-13).
- BO-D31 (by: agent, from S5; confirmed by: me, 2026-12-12): one shipment per order (BO-R23) by locking the order's row (`FOR UPDATE`)
  while the carrier is called, 20 seconds at most. A second request waits, then returns the existing label
  whatever the weight it asked or the order's status by then. If the carrier fails or times out, nothing is
  stored and the partner tries again (502 `label_failed`). Why: simple and correct for a few orders a day.
  Alternative: a claim column and a pending state. Known limit: if the carrier made the shipment but
  storing it (or the commit) fails, the function is killed, or the carrier answers after the 20 seconds, a
  shipment exists at the carrier with no order; its number is logged in the first and third cases, and a
  retry then makes a second shipment. A request waiting for the lock gives up after 5 seconds (502
  `label_failed`). Shipping an order that has a label refuses a tracking number other than the label's (409).
  Before the real adapter: ask the carrier for an idempotency key or a lookup by order reference (BO-Q1).
  (Partly replaced by BO-D39: the lock and "nothing is stored" now concern the creation call only.)
- BO-D32 (by: agent, from S5; confirmed by: me, 2026-12-12): `ADMIN_LABELS` is `true` or `false` (any other value is refused), and `true`
  is refused outside `APP_ENV=local` until the real adapter exists (BO-Q1): only a fake carrier, which
  prints a test page, can be used. Off, both label routes answer 404 `not_found`, the detail says
  `labelsEnabled: false` with no label, and the screens show nothing; the stored labels stay in the
  database. Terraform does not set the variable yet. Why: BO-R26, and a fake label must never reach a real
  parcel. Alternative: allow the fake on staging.
- BO-D33 (by: agent, from S5; confirmed by: me, 2026-12-12): the weight is a whole number of grams from 1 to 30000, typed for each label
  (BO-Q4); the label is an A4 PDF (BO-Q2); the sender address is not modelled yet (BO-Q3), it is for the
  real adapter. The reprint is `GET /admin/orders/:id/label`, answering the PDF as base64 in JSON (as BO-D26)
  that the screen saves as `etiquette-PIC-<number>.pdf`; the relay is unchanged for it (it forwards every
  GET) and its POST list gains `label`. Why: the relay and entry points carry JSON only. Alternative: an
  `application/pdf` response.
- BO-D34 (by: me, 2026-12-12, from the review of S1 to S5): five follow-ups. An index on
  `historique_commandes (commande_id)` (a schema addition); the product `armand` is shown in the back-office
  and the CSV under its real title, as in the shop and its emails; the admin order detail no longer carries
  `publicId`; the SMTP transport of the shared mailer has connection, greeting, socket and DNS timeouts, so a
  mail server answering late fails the send instead of hanging it (the shop's emails otherwise behave as
  before); the shop's own read of an order (`findOrderByPublicId`) names its columns, so it never loads a
  label's PDF. That last one was the only change to the payment path in these follow-ups, approved.
  Known limits: the timeouts bound each step (the socket after 20 s of silence), not the whole send, so a
  server that answers very slowly can still outlast the function's 30 s, as BO-D25 says; and a server that
  accepts a message but answers late can now lead to a second confirmation email, where the old 10-minute
  default most likely lost it. The payment webhook's two other full reads of an order were left as they were
  then (named since, see BO-D30).

- BO-D34 (by: me, 2026-12-12): BO-Q1 is answered in part: the real adapter is Mondial Relay's SOAP web service
  `WSI2_CreationEtiquette`, for pickup-point deliveries only. Why: the owner's choice, to try the older service
  first. Alternative: REST Connect (not built; the interface does not change).
- BO-D35 (by: agent, from S6): the adapter (`mondial-relay-carrier.ts`) makes one SOAP call (MD5 security hash
  of the fields in order, then the private key), then one GET of the PDF at the address the answer gives,
  accepted only as https on Mondial Relay's hosts, at most 2 MB, starting with `%PDF-`. Both calls share a
  15 second deadline, under the 20 seconds of BO-D31. A refusal (STAT other than 0), an unreadable answer
  and an HTTP or network error are all failures (502 `label_failed`), logged by kind and STAT only. Fixed
  values: collection mode CCC, delivery mode 24R, one parcel, relay in France, language FR unless the order's
  is ES, NL, PT or DE. Texts are sent in capitals without accents. A phone the service would refuse is left out.
  The order number is sent as the file number (NDossier). Why: the service's description; BO-R22.
  (Partly replaced by BO-D39: a failed download is `label_not_fetched`, and an accepted answer without a
  label address is kept.)
- BO-D36 (by: agent, from S6): a creation call that **times out is never retried** and nothing is stored
  (BO-D31). The service has no idempotency key and no lookup, so a retry could make a second shipment; the
  shipment of the timed-out call, if any, exists at Mondial Relay under the order number (NDossier) and is
  cancelled there by hand (runbook). Alternative: look up before retrying (the service offers none we use).
  ~~The same holds for any failure after the shipment was made: nothing is stored and the partner is told not
  to try again (`label_not_fetched`).~~ (replaced by BO-D39)
- BO-D37 (by: agent, from S6): `ADMIN_LABELS=true` is accepted outside local only with the seven required
  settings: code enseigne, code marque, private key, and the sender's name, street, postal code and city
  (BO-Q3: one sender address, settings of the admin function); all or none, and a `BDTEST…` code is refused
  in production. The private key is the only secret (Terraform `sensitive`, `secret_environment_variables`).
  The code marque is required as asked but `WSI2_CreationEtiquette` has no field for it. Locally without the
  settings the fake carrier stays. Why: a fake label must never reach a real parcel, and half a setup must
  not silently fall back to the fake.
- BO-D38 (by: agent, from S6): the sandbox account `BDTEST13` answers STAT 95 to a label request (calls of
  2026-12-12: the request as described, three collection modes, another relay, no phone or email; a wrong
  private key gets the same STAT, so the check of the account comes before the check of the hash). The
  success path is therefore tested against an answer written after the service's description, not recorded,
  and the sandbox test is red until Mondial Relay activates the account (see the report).

- BO-D39 (by: agent; the schema change approved by: me, 2026-12-13, goal 12 of the director's goals): the shipment is stored and committed
  before its label is fetched. The carrier interface has two calls, `createShipment` and `fetchLabel`; the
  order keeps the label's address in `commandes.etiquette_url` until the file is stored, then drops it. A
  failed download is tried once more within the 15 seconds that cover the request's calls; if it fails
  again the answer is 502 `label_not_fetched`, and asking again only fetches the file, whatever the order's
  status by then. The history row `label_created` and the creation date are those of the shipment. An
  accepted answer (STAT 0) with a number but no usable label address is kept the same way: the label is then
  printed from Mondial Relay's site. Why: BO-R23. Alternative: keeping nothing and asking the partner to
  check Mondial Relay (BO-D36 before this).
  Known limits, where a second shipment remains possible: a creation call that gets no answer (BO-D36), a
  STAT 0 answer whose number cannot be read, and the function stopped or the database failing between the
  answer and the commit. It is not known how long Mondial Relay serves a label's address: not tried.

## Rejected alternatives

- Local tool with direct database access (5.1): rejected because it puts a key to all customer data on
  each computer and depends on home IP addresses that change.
- Local tool through the admin API (5.2): rejected because of installation and manual updates.
- Admin pages inside the public site, admin routes inside the `api` function: rejected because one access
  rule mistake exposes them, and the public function would hold the Mondial Relay secret.
- Waiting for the Mondial Relay contract before building anything: rejected because BO-D8 makes the list
  and the status actions useful without it.

## Slices

Feature flag: none for S1 to S4 (the back-office is a separate deployment: nothing is reachable until the
owner applies Terraform and sets up Cloudflare Access). `ADMIN_LABELS` for S5 — cleanup after validation in
production: pending.

| Slice | Behavior | Requirements | Safe on main | PR | Report | Status |
|---|---|---|---|---|---|---|
| BO-S1 | Admin function: Access check, mock login, schema additions, read-only routes for list (filters, search, counts, paging) and detail; its Terraform | BO-R2, R3, R5, R6 to R13 (API side) | Usable alone: a new function, not deployed until Terraform is applied; schema changes are additions | | [report](../reports/2026-12-11-1632Z_bo-s1-admin-api.md) | in review |
| BO-S2 | Back-office screens: list and detail, read-only; the relay; the deployment runbook | BO-R1, R4, R6 to R13 (screens) | Usable alone: a separate build, absent from the public site | | [report](../reports/2026-12-11-1652Z_bo-s2-screens.md) | in review |
| BO-S3 | Mark shipped, cancel, correct tracking, history, shipped email and its resend | BO-R14 to R20 | Usable alone | | [report](../reports/2026-12-11-1712Z_bo-s3-actions.md) | in review |
| BO-S4 | CSV export | BO-R21 | Usable alone | | [report](../reports/2026-12-11-1721Z_bo-s4-csv-export.md) | in review |
| BO-S5 | Mondial Relay label: the carrier interface, a fake adapter, the screens, storage and reprint; the real adapter once BO-Q1 is answered | BO-R22 to R26 | Behind `ADMIN_LABELS`, off | | [report](../reports/2026-12-11-1737Z_bo-s5-labels.md) | in review (fake adapter only; the real adapter is BO-S6) |
| BO-S6 | The real Mondial Relay adapter, SOAP `WSI2_CreationEtiquette`, next to the fake one; the settings and their Terraform | BO-R22, R23, R26 | Behind `ADMIN_LABELS`, off | | [report](../reports/2026-12-12-0200Z_bo-s6-mr-soap-adapter.md) | blocked: the sandbox account refuses label creation (STAT 95) |

### Slicing rationale

S1 and S2 give a read-only back-office: already better than reading the database, and the part where the
security lies (the Access check) is reviewed alone, before any route can change an order. S3 adds every
change of an order and its trace together, so no action exists without its history row. S4 is small and
independent. S5 comes last because it depends on an answer the owner does not have yet; its interface and
screens are built against a fake so that only the adapter remains when the contract details arrive.

Each slice builds on the previous one's branch until it is merged.

## Contracts

- `scripts/db/schema.sql` (S1), additions only:
  - `commandes`: `numero_suivi VARCHAR(50)`, `date_expedition TIMESTAMPTZ`,
    `email_expedition_envoye_le TIMESTAMPTZ`; indexes on `statut` and `date_creation`.
  - `historique_commandes`: `id`, `commande_id` (references `commandes`), `associe_email`, `action`,
    `details JSONB`, `date_creation`.  S1 follow-up (BO-D34): an index on `commande_id`.
  - S5 adds to `commandes`: `transporteur`, `numero_expedition` (unique), `poids_grammes`, the label, and
    `etiquette_creee_le`. Whether the label is stored as bytes or as Mondial Relay's link is decided in
    S5, with BO-Q1.
  - BO-D39 adds `etiquette_url TEXT`. An order may hold its shipment (`numero_expedition`) without its label
    file (`etiquette` NULL); `etiquette_url` is what the file is then fetched with, cleared once stored.
    Applying `db:setup` again is safe.
- `AdminOrderLabel` (`lib/admin/order.ts`) has `fileStored`; `label_not_fetched` (502) means the shipment is
  stored and its file can be asked for again (BO-D39).
- Admin API routes (S1, S3, S4, S5), all under `/admin/`: the exact paths and JSON shapes are written in
  S1's report and kept in the router's header comment, as in `lib/server/http/router.ts`.
- Settings of the admin function, listed in the `*.example` files: Access team domain and audience,
  allowed origin, `ADMIN_AUTH` (mock, local only), `ADMIN_LABELS`, and the Mondial Relay values in S5.

## Test plan

| Requirement | Level(s) | Tests |
|---|---|---|
| BO-R3, R5 | unit | Token check: valid, wrong signature, wrong audience, expired, missing; mock refused outside local |
| BO-R6 to R13 | integration (local Postgres), e2e | Filters, search, counts, paging against real rows; list and detail screens |
| BO-R14 to R18 | unit, integration | Allowed and refused transitions, 409 on a stale status, one history row per action |
| BO-R19, R20 | unit, integration | Email content in French and English, sent once, failure leaves the order shipped, resend |
| BO-R21 | unit | CSV content, separator, BOM, neutralised cells |
| BO-R22 to R26 | unit, integration | One shipment per order under concurrent calls and after a failed download (fake adapter), reprint without a carrier call, flag off |
| BO-R1 | build check | The public build holds no back-office file |

## Closing
