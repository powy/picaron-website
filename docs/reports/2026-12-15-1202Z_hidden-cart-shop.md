# The cart shop at a hidden address, beside the live shop

## Decisions
- **The live Stripe shop stays on.** The cart shop runs beside it at `/fr/boutique-v3`, so it can be tested in real conditions without disturbing sales. The cart and its count stay out of the top bar until it is proven. (owner, 2026-12-15)
- **A third shop mode, `hidden-cart`, rather than a page that always works.** A build that forgets the setting, or has no order API, shows the live shop alone.
- **The hidden address is not in `robots.txt`.** That file is public, and a page it blocks never has its `noindex` read. The pages carry `noindex, nofollow` instead.

## What the work revealed
- The menu imports `lib/shop-mode.ts`, so an address written there ended up in a script that every page loads. It lives in `lib/cart-shop-path.ts` for that reason.
- The confirmation and cancel pages are shared by both shops. The order in the address (`?order=`) tells which one the customer used. Next.js sends the cart shop's code to both kinds of customers, so the link back to the cart shop is loaded only when shown.
- Next.js writes files listing every route (`_ssgManifest.js` and two others) that no page loads. The static build removes them, in every mode.

## Known limits
- The address is unlinked, not protected. Someone who reads the code of the cancel page and follows the script it names can still find it.
- The "back to shop" link of the cart shop's confirmation and cancel pages appears slightly after the rest, and its cancel page first shows the live shop's version for an instant. Both go away with the mode.
- `npm run test:e2e -- <file>` passes the file to the hidden-shop tests only.
- The product descriptions on the English shop page are still in French.

## To check before turning it on in production
- In the Stripe Dashboard, the return address of the live Payment Links must not contain an `order` parameter.
- The real Stripe card form and the Mondial Relay map are not covered locally, where both are replaced by stand-ins.

## Verification
Lint 0 errors, `tsc` clean, unit 197 of 197, integration 85 of 85, e2e 84 of 84 (cart mode) and 21 of 21 (hidden-cart mode), function, back-office and production builds, `npm audit` and gitleaks. Terraform `validate` passed before the review fixes, which do not touch it. Coverage was not measured: `AGENTS.md` has no Checks section and the project has no coverage command. Review: three reviewers, then one on the fixes; no blocking finding left.
