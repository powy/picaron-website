# The two layout TODOs of the presentation page

Stack: 1 of 1 on fix/presentation-layout, base main.

## What and why
Goal 10 (roadmap item `presentation-layout-todos`): the two TODO comments of the "Gameplay sophistiqué" block in `app/[locale]/boucaniers/presentation/page.tsx`. No spec.
- The title and its image were held in place by an empty third grid column, off centre by an amount that grew with the width (35px at 1280px, 124px at 1920px). They are now a centred flex row.
- Below 768px, the two images around the paragraph share a row above it.

Proposed PR title: `fix(presentation): centre the gameplay title and stack its icons on phones`. Description: the gameplay block relied on an empty grid column to place its title, and showed one squeezed icon beside the text on a phone. The title and its image are now centred, and both icons sit above the text on a phone. Covered by `e2e/presentation-layout.spec.ts`.

## Decisions to confirm
- **The desktop look of the title row does change, because it is now really centred** (agent-log, decision). The title and image move about 33px right at 1280px and about 125px left at 1920px. The image is about 5px wider at 1280px, so what follows sits about 4px lower. Around 1024px the title now fits on one line instead of two. Alternative: a narrower two-column grid that keeps the old wrapping, but does not centre the pair. The paragraph rows keep their desktop layout.
- **"Both icons" on a phone** includes the right-hand ship, hidden on phones until now; each keeps about the former icon size (agent-log, assumption). The third row (boat beside "Ici, ce sont vos décisions") has no TODO and is unchanged.
- The empty cell at the end of the icon grid stays, now desktop only, with a comment: removing it would move the content below up by 16px.
- No Checks section in AGENTS.md: package scripts and `tsc` were used.
- Seen, not touched (outside the two points): this block's text is written in French in the page, so `/en` shows French too; the three images have the alt text "Mécanisme de fouille".

## How to check
```
npm run db:local:up
DATABASE_URL=postgres://picaron:picaron@localhost:5433/picaron_commandes npm run db:setup
docker run --rm --network host --user 1000:1000 -e HOME=/tmp -e E2E_MAILPIT=1 -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.66.0-noble npx playwright test e2e/presentation-layout.spec.ts
```
By eye: `npm run dev`, open `/fr/boucaniers/presentation`, "Gameplay sophistiqué", at 390px, 1024px, 1280px and 1920px.

## Test results
- `npm run lint`: 0 errors, 2 warnings in a file this branch does not touch. `npx tsc --noEmit`: clean.
- `npm test`: 191 passed. `npm run test:integration`: 75 passed. `npm run build:functions`: both built.
- `npx playwright test` (Playwright 1.66 image, the local browser being absent; includes `npm run build`): 83 passed, run again after the last commit.
- Red-test gate: before the change 6 new tests failed (off centre; one icon instead of two) and 2 desktop guards passed. Arbiter: approved, no change required.
- Screenshots compared before and after at 390, 700, 768, 1024, 1280 and 1920px (not committed).
- Review, one round (correctness, design; no sensitive area): no blocking finding. Fixed: comment on the empty grid cell. Left as minor: the centring test runs at 1280 and 1920px only, not 768 or 1024px.

## Review time
About 5 minutes. Look mostly at the title row on a desktop (its new position, and one line at 1024px) and at the icon row on a phone.
