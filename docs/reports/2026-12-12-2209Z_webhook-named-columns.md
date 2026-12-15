# The payment webhook names its columns

Stack: 1 of 1 on fix/webhook-named-columns, base main.

## What and why
Item `webhook-named-columns` (goal 11). The webhook's two reads of a whole order, the failure notice (`SELECT *`) and the confirmation claim (`RETURNING *`), could load a label's PDF (`commandes.etiquette`). Both now use `ORDER_ROW_COLUMNS`, the list tied to `OrderRow` at compile time that the shop's own read already uses. Nothing else in the webhook changes. This closes the known limit of BO-D30 and BO-D34 in `docs/specs/BO-backoffice.md`, whose notes are updated.

No `SELECT *` or `RETURNING *` on the orders table is left in `lib/server`. Two `SELECT *` remain outside it, in `scripts/db/schema.integration.test.mjs` and `scripts/db/test-connection.mjs`: database checks on a dummy order, not part of the shop or the back-office.

Proposed PR title: `fix(payments): name the columns the payment webhook reads`

Proposed description: The failure notice and the confirmation claim of the payment webhook read whole order rows, so they could load a label's PDF. They now name their columns, as the shop's own read of an order does. An integration test records the columns every query of the webhook gives back. References: BO-D30, BO-D34.

## Decisions to confirm
- Date of your approval: the spec says 2026-12-13, as `goals.md` does, while the VM clock said 2026-12-12 when the change was made. Alternative: correct the date in the spec. (agent-log, assumption)
- No new spec decision: the notes of BO-D30 and BO-D34 are amended, so that parallel branches don't take the same number. Alternative: a BO-D39 entry. (agent-log, decision)
- No Checks section in `AGENTS.md`: the package scripts were used, plus `npx tsc --noEmit`.

## How to check
```
npm ci
npm run db:local:up
export DATABASE_URL=postgres://picaron:picaron@localhost:5433/picaron_commandes
npm run db:setup && npm run lint && npx tsc --noEmit && npm test && npm run test:integration && npm run build:functions && npm run build
docker run --rm --network host --user 1000:1000 -e HOME=/tmp -e E2E_MAILPIT=1 -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.66.0-noble npx playwright test
```
The new test alone: `node --import tsx --test lib/server/payments/webhook-columns.integration.test.ts` (with `DATABASE_URL` set).

## Test results
- lint: 0 errors, 2 warnings in a file this branch does not touch; `tsc` clean; unit 191 of 191; integration 77 of 77; e2e 75 of 75 (Playwright 1.66.0 image, with Mailpit); both functions and the site build. The last commits change only documentation.
- The existing webhook tests (`payment-flow.integration.test.ts`) pass unchanged.
- Red-test gate: both new tests failed before the change, on `etiquette` being returned. The arbiter asked for one fix (a type imported from a module that does not export it, which `tsc` rejects) and accepted the tests otherwise; the fix was made before they were committed.
- Coverage was not measured: the two changed queries each run in one of the new tests, which check the emails they lead to.
- Review: one round, three reviewers (correctness, design, risk), no blocking finding. Fixed: the spec's wording on the closed limit. Left: a shared constant for the joined column list (it is now written three times), which would edit `get-order.ts`, outside the approved change.

## Review time
About 10 minutes. Most attention: the two queries in `lib/server/payments/handle-payment-event.ts` (payment path).
