# BO-S6 finished: arbiter, review and fixes for the Mondial Relay SOAP adapter

Stack: 1 of 1 on feat/backoffice-mr-soap-adapter, base main

## What and why

Roadmap item `bo-s6b-soap-adapter-review` (goal 7). The adapter of `bo-s6-mr-soap-adapter` was built and committed
without the arbiter's approval of its tests or the review skill; this branch does both. The whole slice is described
in [the earlier report](2026-12-12-0200Z_bo-s6-mr-soap-adapter.md) (BO-R22, R23, R26, decisions BO-D34 to D38).
The owner's answer on the sandbox (goal 6: it refuses label creation with STAT 95, so the success path tested on a
synthetic answer is enough, and the owner runs `npm run test:sandbox` later with the contract's values) is recorded
in the spec (BO-D38 and the BO-S6 row).

What this item added:
- Tests asked by the arbiter: the label download timing out under the shared deadline, one creation call then a
  plain GET, the destination language rule, labels staying off when the settings are present, and a timeout
  through the router storing nothing.
- The review's blocking finding **F1** (below): a failure after the shipment was made no longer looks like "no
  label, try again". The error carries the shipment number, the function logs it, the answer is a new 502
  `label_not_fetched`, and the screen says not to try again (French text, `lib/admin/view.ts`).
- Minor fixes: the failure kind is logged; a bad relay id is `malformed`, not a fake STAT; the header comment
  points to BO-D36; the timing assertion in a test is wider.
- Spec (BO-D36 extended), runbook (`docs/backoffice-deployment.md`) updated.

Proposed PR title: `feat(backoffice): Mondial Relay SOAP label adapter behind ADMIN_LABELS`. Description: this section
plus the earlier report's.

## Decisions to confirm

- **New API code `label_not_fetched`** (502) for a shipment made without its label fetched, with a screen message
  telling the partner to check Mondial Relay and not to try again. Why: the arbiter judged that only logging the
  number does not hold BO-R23, since the old screen told the partner to retry. Alternatives: store the shipment
  number without the PDF so a retry never creates a second shipment (a data-model change: parked, recommended as a
  later improvement together with retrying the GET once within the deadline). Recorded: BO-D36 in the spec;
  agent-log `decision`.
- Not done, left as minor findings for later (see Test results): streaming size cap on the PDF, a phone required
  for the sender (`Expe_Tel1`: check once the sandbox works), the relative label address base
  (`www.mondialrelay.fr`, possibly `.com`), the Terraform precondition for partial settings, `marque` required
  but unused, the shared `escapeXml`, contract comments, a `STAT 0` answer with an unreadable number.
- The e2e tests were not run: Chromium does not launch in this VM (agent-log `assumption`).
- Earlier decisions of the first report still stand (marque kept required, sender settings, fixed request values,
  no retry after a timeout).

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
npm run build
npm run build:functions
npx playwright test        # needs a working Chromium
npm run test:sandbox       # opt-in, one call to the sandbox; fails with STAT 95 today (BO-D38)
```

## Test results

- Arbiter at the red-test gate: **approved with additions** (A1 to A6: timeout on the download and one shared
  deadline, one creation call, language rule, labels off with settings, router-level timeout, test timeouts). All
  added. Optional minors left: declared content-length over 2 MB, the `.com` host, the optional settings in the
  all-or-none rule.
- `npm test`: 190 pass, 0 fail. Integration (local Postgres): 73 pass, 0 fail. `npx tsc --noEmit` clean.
  `npm run lint`: 0 errors, 2 older warnings. `npm run build` and `npm run build:admin` succeed;
  `npm run build:functions` builds both functions. Playwright: not run (no Chromium here).
- Sandbox test: not passed, STAT 95, accepted by the owner (goal 6); not re-run.
- Review (round 1, three reviewers, arbiter on the blocking finding; one round, the diff being modest):
  - **F1 blocking, accepted by the arbiter, fixed:** after STAT 0 any failure (label address, GET status, not a
    PDF, too big, network, shared timeout) lost the shipment number and the partner was told to retry, which
    makes a second shipment (BO-R23). Raised by both the correctness and risk reviewers. The arbiter judged
    logging alone insufficient; the fix adds `label_not_fetched` (see Decisions). Tests: unit (404, not a PDF,
    reset, address outside Mondial Relay: the number is on the error; none before the shipment), integration
    (own answer, nothing stored, the number logged, no personal data), screen text.
  - Rejected blocking findings: none. Open blocking findings: none. No second round was run: the fix is covered
    by the tests above.
  - Minor, for later: those listed under Decisions, plus the `FLAG-CLEANUP(admin-labels)` marker on
    `createLabelCarrier`, unused `endpoint` option, `call` is a vague name.

## Review time

About 30 minutes. Most attention: the `try/catch` after the shipment in `mondial-relay-carrier.ts`, the new
`label_not_fetched` result through `labels.ts`, `router.ts` and `view.ts`, and whether to take the parked
data-model option (store the number before fetching the PDF).
