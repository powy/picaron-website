# BO-S6: the real Mondial Relay label adapter (SOAP WSI2_CreationEtiquette)

Stack: 6 of 6 on feat/backoffice-admin-api, base feat/backoffice-labels

## What and why

Roadmap item `bo-s6-mr-soap-adapter`, goal 6 of the director's goals: the real adapter behind the `LabelCarrier`
interface of BO-S5 ([spec](../specs/BO-backoffice.md), BO-R22, R23, R26; decisions BO-D34 to D38).

- `lib/server/admin/mondial-relay-carrier.ts`: one SOAP call (MD5 security hash, private key last), then one GET of
  the PDF, only at an https address of Mondial Relay's hosts, at most 2 MB, checked for `%PDF-`. Both calls share a
  15 s deadline; no redirects. Errors carry a kind and the STAT code only (never the carrier's text or the key).
- Settings (`config.ts`): `MONDIAL_RELAY_ENSEIGNE`, `_MARQUE`, `_PRIVATE_KEY` and the sender address (`_SENDER_NAME`,
  `_ADDRESS`, `_POSTAL_CODE`, `_CITY`, optional `_COUNTRY`, `_PHONE`; BO-Q3). `ADMIN_LABELS=true` outside local needs
  them all; all or none; a `BDTEST…` code is refused in production. Locally without them the fake carrier stays.
- Wiring (`context.ts`: `createLabelCarrier`), the order's postal address added to `LabelRequest` and to the
  label query, Terraform (variables, env, the private key as a sensitive secret), runbook, spec (BO-Q1 row answered
  in part, BO-D34 "by: me", D35 to D38, BO-S6 row).
- **A call that timed out** is never retried and nothing is stored (BO-D36): no idempotency key or lookup exists in
  this service. The order number is sent as the file number so a stray shipment can be found and cancelled at
  Mondial Relay by hand.
- `npm run test:sandbox`: the one opt-in call to the public sandbox (off by default, outside `npm test`).

**Status: blocked on one item of the "Done when".** The sandbox account `BDTEST13` answers STAT 95 to a label
request, so the sandbox test has not passed. See "Test results".

Proposed PR title: `feat(backoffice): Mondial Relay SOAP label adapter behind ADMIN_LABELS`. Description: this section.

## Decisions to confirm

- Sandbox test not passed (STAT 95 for every variant tried, wrong key included: the account check comes first).
  Parked, not worked around. Question in the outcome file.
- Code marque is required as asked, but `WSI2_CreationEtiquette` has no field for it: it is stored and unused.
  Alternative: drop it from the required settings.
- The sender address settings (name, street, postal code, city) are required too, beyond the three values named in
  the goal, because the service needs a sender (BO-Q3 default: one address, a setting). Alternative: a default.
- Fixed request values taken from the service's description and common usage, unverified against a live success:
  collection mode `CCC`, delivery `24R`, one parcel, relay country FR, language FR unless ES/NL/PT/DE, texts in
  capitals without accents, a phone in an unexpected format left out. Alternative: make them settings.
- A relay id that is not 1 to 6 digits is refused before any call (recorded as BO-D35).
- Never retrying after a timeout (BO-D36): the cautious option. Alternative: look up by NDossier (no such call used).
- Recorded in the spec: BO-Q1 row, BO-D34 (by: me), D35 to D38. agent-log entries: see the final summary of the run.

## How to check

From a fresh checkout of the branch, with Docker:

```
npm install
npm run lint
npx tsc --noEmit
npm test
npm run db:local:up
APP_ENV=local DATABASE_URL=postgres://picaron:picaron@localhost:5433/picaron_commandes npm run db:setup
APP_ENV=local DATABASE_URL=postgres://picaron:picaron@localhost:5433/picaron_commandes npm run test:integration
npm run build:functions
npm run test:sandbox     # one call to Mondial Relay's public sandbox; currently fails with STAT 95
```

`terraform validate` was not run (Terraform is not installed in this VM, and nothing is applied).

## Test results

- `npm test`: 186 pass, 0 fail (new: 12 adapter tests: success, request fields and hash against an independent MD5,
  escaping, refused with the sandbox's real STAT 95, malformed answers (no STAT, bad STAT, no number or address,
  address outside Mondial Relay, not a PDF, too big), HTTP/network failure, timeout without retry, no redirects;
  config tests for all-or-none, BDTEST in production, sender; context test for the carrier choice).
- `npm run test:integration` on the local database: 71 pass, 0 fail. `npx tsc --noEmit` clean; `npm run lint`: 0
  errors (2 warnings, older); `npm run build:functions` builds both functions.
- **Sandbox test: not passed.** Command: `npm run test:sandbox`. Output: `Error [MondialRelayError]: Mondial Relay
  refused (STAT 95)`. The raw answer is `<WSI2_CreationEtiquetteResult><STAT>95</STAT></WSI2_CreationEtiquetteResult>`
  (about 8 calls on 2026-12-12: base, collection modes REL and CDR, another relay, no phone or email, wrong key).
  STAT 95 reads as "account not activated" (from memory of Mondial Relay's code list, not verified).
- Because of that, the success answer in the unit tests is written after the service's description, not recorded.
  The WSDL (`https://api.mondialrelay.com/Web_Services.asmx?WSDL`) gave the field order and the result's fields.
- Red-test gate (arbiter): not run: the tests were written with the adapter, as the success path could not be
  recorded. Review skill: not run, since the item is blocked; the next attempt should run both once the sandbox
  works.

## Review time

About 25 minutes. Most attention: `mondial-relay-carrier.ts` (the hash field order, the fixed values, the label
address check), the config rules in `config.ts`, and the Terraform additions (not validated).
