# A failed label download no longer leads to a second shipment

Stack: 1 of 1 on feat/backoffice-label-retry, base main

## What and why

Roadmap item `label-shipment-first` (goal 12). Spec [`BO-backoffice.md`](../specs/BO-backoffice.md): BO-R23,
BO-R24, BO-D39 (new), which replaces part of BO-D36.

- The shipment number is committed as soon as Mondial Relay made the shipment, then the label is downloaded,
  with one retry inside the same 15 seconds.
- An order holding a shipment without its file shows « Récupérer l'étiquette », which only downloads.
- Schema: one column, `commandes.etiquette_url`, what the file is downloaded with until it is stored.
- An accepted answer without a label address used to be rejected with nothing stored. It is now kept too.

**"Never" has limits.** A second shipment remains possible when the creation call itself gets no answer
(BO-D36, unchanged: the service has no idempotency key or lookup), when an accepted answer has an unreadable
number, or when the function stops or the database fails between the answer and the commit.

Proposed PR title: `feat(backoffice): keep the shipment when its label download fails, and fetch it again`

Proposed description:

> A shipment whose label could not be downloaded was not recorded, so asking again could create a second one.
> The shipment is now stored before the download, the download is retried once, and the order then offers to
> fetch the file again. Run `db:setup` before deploying the function (one new column). A creation call that
> gets no answer can still lead to a second shipment (BO-D36).
> References: BO-R23, BO-R24, BO-D39, docs/reports/2026-12-12-2226Z_label-shipment-first.md

## Decisions to confirm

- **End-to-end browser tests not run** (assumption, agent-log): Chromium needs `libatk`, which needs root to
  install. This includes the new test of the « Récupérer l'étiquette » screen, so that screen has never been
  run in a browser.
- **New column `etiquette_url`** (BO-D39, agent-log `decision`), inside the schema approval of goal 12. It is
  emptied once the file is stored. The carrier interface is now two calls, `createShipment` and `fetchLabel`.
- **Answer without a label address kept** (BO-D39, agent-log `decision`): the label is then printed from
  Mondial Relay's site. Alternative: keep rejecting it, which allows a second shipment.
- **History and creation date** are written when the shipment is made, even if the file comes later. No
  second history row when it does. Alternative: a row of its own, a new action code (BO-D39).
- **Not tried with Mondial Relay:** how long a label address stays valid. If it expires, the label is printed
  from their site. No real or sandbox call was made.
- **Minor review findings left open:** the retry also runs for an empty or refused address (no network call),
  and an order without a label address shows the button although it cannot work (the message after the click
  says to use Mondial Relay's site).

## How to check

From a fresh checkout of the branch, with Docker:

```
npm install
npm run lint
npx tsc --noEmit
npm test
npm run db:local:up
export DATABASE_URL=postgres://picaron:picaron@localhost:5433/picaron_commandes
npm run db:setup
npm run test:integration
npm run build
npm run build:admin
npm run build:functions
npx playwright test        # needs a working Chromium
```

The two cases of the goal are in `lib/server/admin/labels.integration.test.ts`: "a failed download followed by a
second request ends with one shipment and its label" and "two simultaneous requests make one shipment".

## Test results

- `npm test`: 195 pass, 0 fail. Integration (local Postgres): 83 pass, 0 fail. `npx tsc --noEmit` clean.
  `npm run lint`: 0 errors, 2 older warnings. `build`, `build:admin` and `build:functions` succeed.
- Playwright: 7 pass (those needing no browser), 69 fail at browser launch (`libatk-1.0.so.0` missing).
- Not run: `npm run ci` (Terraform, audit, gitleaks, lockfile steps; no dependency or Terraform file changed)
  and `npm run test:sandbox`.
- Arbiter at the red-test gate: **approved with additions** (A1: a refused label address never loses the
  shipment; A2: one signal for the shipment and its downloads; A3: the e2e test builds its data with the fake
  carrier). All added. Approved tests rewritten for the new carrier interface, `context.unit.test.ts`
  included, were approved too.
- Review, one round (correctness, design, risk):
  - One blocking finding, **rejected by the arbiter**: the schema approval in BO-D39 is dated 2026-12-13 and
    had no source in the repo. Evidence: goal 12 of the director's `goals.md` states that approval with that
    date. BO-D39 now cites it.
  - Minor, fixed: an older function behind newer screens would have offered to fetch every stored label;
    runbook wording, update order and rollback; two decisions not marked as partly replaced; naming and typing.
  - Minor, open: the two listed under Decisions to confirm.

## Review time

About 30 minutes. Most attention: `lib/server/admin/labels.ts` (what is committed before the download, and the
lock), the two-call carrier in `mondial-relay-carrier.ts`, and the limits under "What and why".
