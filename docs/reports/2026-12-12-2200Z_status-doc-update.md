# Project status brought up to date with main

Stack: 1 of 1 on docs/project-status-update, base main

## What and why

Roadmap item `status-doc-update` (goal 9): [`docs/PROJECT-STATUS.md`](../PROJECT-STATUS.md) dated from 2026-12-02.
It now reflects what `main` holds: the order back-office (PRs #46 to #53, built, merged, not deployed), the shop
mode flag, the SEO work, the shipping rates, the dependency updates, and the owner's remaining steps (new section
5.7; missing `.env*.example` settings in 5.6). Documentation only.

Noticed while reading, worth acting on:

- **The sandbox test cannot take the contract's values.** `lib/server/admin/mondial-relay.sandbox.test.ts` has the
  public sandbox values written in it, while PR #53 and BO-D38 expect `npm run test:sandbox` to be run with the
  contract's. The status document says the test must be changed first. A roadmap line for it:
  `- sandbox-test-env-values: the Mondial Relay sandbox test reads its values from the environment`
- **The spec is stale after the merges:** its Slices table still says "in review" (S1 to S5) and "blocked" (S6),
  and two decisions are both numbered BO-D34.
- **Staging in the default shop mode sells for real:** unless the staging Pages project sets
  `NEXT_PUBLIC_SHOP_MODE=cart`, its buttons open live Stripe Payment Links. The repository does not show the value.

Proposed PR title: `docs: bring the project status up to date with main`

Proposed description:

```
docs/PROJECT-STATUS.md dated from 2026-12-02. It now reflects the order back-office (built and merged, not
deployed), the shop mode flag, the SEO work, the shipping rates and the dependency updates, and lists the
owner's remaining steps, including the settings missing from the .env example files.
```

## Decisions to confirm

- Statements about deployed sites (staging, v2, the staging test payment) are kept as last recorded on 2026-12-02,
  and said to date from then: the repository shows no deployment since. Recorded: agent-log `assumption`.
- New section 5.7 for the back-office and Mondial Relay steps, and two new roadmap items in 5.2 (shop mode at
  launch, handling and packaging costs, the latter from `lib/shipping.ts`). Alternative: keep them in 6.1.
  Recorded: agent-log `decision`.
- Changes merged without a PR number in the git log (cart readability, Christmas notice, shop flag…) are listed
  by what they do, with no number.
- The `.env*.example` files could not be read (permission denied). That they lack the newer settings rests on the
  git history: none has changed since before those settings existed. The older item about their Vercel comments is
  left as it was, unverified.

## How to check

From a fresh checkout of the branch, with Docker running:

```bash
git diff main -- docs/PROJECT-STATUS.md
npm ci
npm run db:local:up
npm run ci -- checks "db schema" "integration tests" terraform security
docker run --rm --network host --user 1000:1000 -e HOME=/tmp -e E2E_MAILPIT=1 -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.66.0-noble npx playwright test
```

## Test results

- `npm run ci`, every step but e2e, after `npm ci`: green (lockfile, lint with 0 errors and 2 warnings, typecheck,
  191 unit tests, function and back-office builds, production build, schema, 75 integration tests, Terraform
  fmt/validate, `npm audit`, gitleaks).
- e2e: 75 of 75 in `mcr.microsoft.com/playwright:v1.66.0-noble`.
- The VM's `node_modules` predated PR #54; `npm ci` brought it up to date before these runs. `terraform init`
  rewrites `.terraform.lock.hcl`; that change was not kept.
- Red-test gate: none (documentation only, no test added).
- Review (correctness and design, one round): no blocking finding. Fixed: the schema command for staging, the
  safety wording of the contract test, a missing `.env.example` check, full setting names and smaller wording.
  Left: PR numbers that the git log does not give, and the spec's stale Slices table. The reviewers could not run
  git, so PR numbers and dates were checked only by me against the git log.

## Review time

About 10 minutes. Most attention: section 4 (what is said about staging) and sections 5.1 and 5.7 (the steps you
will follow).
