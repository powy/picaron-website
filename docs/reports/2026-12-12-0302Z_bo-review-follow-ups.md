# Back-office review follow-ups (BO-S1 to BO-S5)

Stack: 7 of 7 on feat/backoffice-admin-api, base feat/backoffice-labels.

## What and why
The owner's review of BO-S1 to BO-S5 (goal 8), recorded as BO-D34 in `docs/specs/BO-backoffice.md`:
- index `historique_commandes_commande_id_idx` on `historique_commandes (commande_id)` (`scripts/db/schema.sql`);
- `armand` shown as "Armand ou Les Rêveurs du Nouveau Monde" (as in the shop and its emails) in the screens and the CSV;
- `publicId` removed from the admin order detail (type and route);
- SMTP transport of the shared mailer: connection 10 s, greeting 10 s, socket 20 s, DNS 5 s (`smtpTransportOptions`); other transports unchanged;
- the shop's `findOrderByPublicId` names its columns (`ORDER_ROW_COLUMNS`, tied to `OrderRow` at compile time) instead of `SELECT *`.
BO-D12 to BO-D33 are marked "confirmed by: me, 2026-12-12" (as goal 8 states).

Proposed PR title: `fix(backoffice): review follow-ups on S1 to S5`. Description: the five points above.

## Decisions to confirm
- Only `findOrderByPublicId` was changed on the payment path, as approved. The webhook's two other full reads (`SELECT *` at `handle-payment-event.ts:128`, `RETURNING *` at :146) still load a label's PDF in rare cases; left alone, written as a known limit in BO-D30 and BO-D34. Replacing them is a further payment-path change: your call.
- Timeout values (10/10/20/5 s) are my choice; they bound each step, not the whole send, and the function's own limit is 30 s. A late-answering server can now cause a duplicate confirmation email where the old default most likely lost it (BO-D34, known limits).
- `armand`'s title is now a third copy (admin view, two email files); not shared because the admin bundle is separate. Left as is.
- Index not built concurrently (small table). No agent-log entry was written for these.
- No Checks section: package scripts used.

## How to check
```
npm run db:local:up
export DATABASE_URL=postgres://picaron:picaron@localhost:5433/picaron_commandes
npm run db:setup && npm run lint && npm test && npm run test:integration && npm run build:functions && npm run build
docker run --rm --network host --user 1000:1000 -e HOME=/tmp -e E2E_MAILPIT=1 -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.65.2-noble npx playwright test
```

## Test results
- lint 0 errors (2 existing warnings); tsc clean; 172 unit, 73 integration, e2e 75 of 75 (Playwright image); both functions and the site build.
- Tests per point: index (`labels.integration.test.ts`, pg_indexes), armand title (`view.unit.test.ts`, `export-csv.unit.test.ts`), publicId absent (`orders.integration.test.ts`), SMTP timeouts (`mailer.unit.test.ts`), shop read names its columns with a stored label (`labels.integration.test.ts`); the shop's existing tests pass unchanged.
- Red-test gate: no new behaviour contract; tests written with the change, the arbiter was not used (changes are small and were reviewed after).
- Review (one round, three reviewers, no blocking finding). Fixed: column list tied to `OrderRow`, test asserts the label was created, spec limits and contract note. Left as minor: the SMTP test checks `smtpTransportOptions`, not `createMailer`'s call; test names lack a requirement prefix; the 22 confirmations rely on goal 8's wording.

## Review time
About 15 minutes. Most attention: the `get-order.ts` change (payment path), the SMTP limits in BO-D34, the spec confirmations.
