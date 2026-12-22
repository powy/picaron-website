# Project status and roadmap

| | |
|---|---|
| **Last updated** | 2026-12-17 |
| **Scope** | Goals, decisions, current state and open work for the Picaron website |
| **Audience** | Anyone working on the project, including AI coding agents |

Update this document when a decision is taken or a milestone is reached.

---

## 1. Overview

### Site versions

| Version | Description | Repository | Hosting |
|---|---|---|---|
| **v1** | Original one-page site | n/a | Retired |
| **v2** | Current live site. Buy links go to a Stripe-hosted mini-shop. | `powy/picaron_web_2` | Vercel |
| **v3** | New site with its own cart, where Stripe is used for payment only. The cart is behind a flag: by default v3 shows the v2 shop (Stripe Payment Links). | `powy/picaron-website` (this repo) | Cloudflare Pages, order API on Scaleway |

### Objective

Launch v3 on Cloudflare with minimal risk. v2 stays live and unchanged until v3 has been verified in production.

### Architecture (v3)

- **Website:** Next.js static export, deployed on Cloudflare Pages. It receives public `NEXT_PUBLIC_*` values only.
- **Shop mode:** `NEXT_PUBLIC_SHOP_MODE`, read at build time (`lib/shop-mode.ts`): `hidden-cart` for the v2 shop on `/boutique` and the v3 shop at the unlinked address `/fr/boutique-v3`, `cart` for the v3 shop on `/boutique`, anything else for the v2 shop alone.
- **Order API:** Scaleway serverless function (`functions/api/`).
- **Order back-office:** static screens in French (`admin/`) on their own Cloudflare Pages project behind Cloudflare Access, a relay (`admin/functions/`) and a separate Scaleway `admin` function (`functions/admin/`). Built, not deployed (section 6.1).
- **Database:** Scaleway Serverless SQL (PostgreSQL).
- **Infrastructure:** Terraform (`infra/terraform/`), one workspace per environment.
- **Payments:** Stripe, with webhooks to the order API.
- **Shipping:** Mondial Relay pickup points and Colissimo home delivery. Back-office labels: Mondial Relay only, off by default.

---

## 2. Environments and workflow

### Branches

| Branch | Role |
|---|---|
| `main` | Integration branch. All feature PRs target it. |
| `staging` | Deployed to the staging site. Updated from `main`. |
| `production` | Deployed to the live site. Not created yet. |

The same code builds for both environments. Only environment values differ.

### Environments

| | Staging | Production |
|---|---|---|
| Website | https://picaron-website-staging.pages.dev (`staging.picaron.fr` planned) | `picaron.fr` (still serving v2) |
| Back-office (planned) | `admin-staging.picaron.fr` | `admin.picaron.fr` |
| Stripe | Test mode | Live mode (not configured yet) |
| Mondial Relay brand code | `BDTEST` | Real brand code (never `BDTEST`) |
| Terraform variables | `staging.tfvars` + `staging.secrets.env` | `prod.tfvars` + `prod.secrets.env` |

### Roles of the workstations

| Workstation | Responsibilities |
|---|---|
| **Deployment workstation** | Runs Terraform, holds the secrets and the Terraform state (`infra/terraform/terraform.tfstate.d/`, local only), deploys staging and production. |
| **Development workstations** | Build features and open pull requests. They use Stripe test values only and do not need live keys or Terraform state. |

Terraform must run from one workstation only, otherwise the states diverge.

### Secrets policy

- Secrets (Stripe secret key, webhook secret, `DATABASE_URL`, SMTP credentials, Mondial Relay private key) live only on the Scaleway functions, set through Terraform. The Mondial Relay key goes to the `admin` function only.
- The public site's Cloudflare Pages project receives public `NEXT_PUBLIC_*` values only. The back-office project holds no secret, only the address of the admin API (`ADMIN_API_URL`).
- Secret files (`.env`, `.env.local`, `*.tfvars`, `*.secrets.env`) are git-ignored and never shared in PRs or chats. The tracked `*.example` files list the required variables (gaps: section 5.6).

---

## 3. Decision log

| Date | Decision |
|---|---|
| 2026-10-13 | Git history rewritten to remove obsolete media. The previous repository is archived as `powy/picaron-website-archive`. Old clones must not be pushed. |
| 2026-11-07 | v3 is hosted on Cloudflare Pages, staging included. No new Vercel project. |
| 2026-11-07 | Branch model `main` / `staging` / `production`, as described in section 2. |
| 2026-11-07 | One pull request per topic. |
| 2026-11-07 | New features ship in French and English together. Translation of older pages can follow the launch. |
| 2026-11-07 | Secrets stay on Scaleway; Cloudflare gets public values only. |
| 2026-11-09 | `picaron.fr` DNS moved to Cloudflare. The domain stays registered at Online.net. v2 records (apex A `216.198.79.1`, `www` CNAME `cname.vercel-dns.com`) are kept as **DNS only**. |
| 2026-11-10 | Pickup-point carrier: Mondial Relay. |
| 2026-11-11 | BoardGameGeek badge redesigned to match the artist's version (ten stars, partial star). |
| 2026-12-02 | Presentation video shows its own cover image and loads YouTube only on click (PR #20). To undo, revert that single squash commit; the steps are in the PR comments. |
| 2026-12-02 | Real shipping rates set (PR #34). They are the carriers' prices, without handling or packaging (`lib/shipping.ts`). |
| 2026-12-02 | Delivery estimate of 7 days, and a Christmas order notice shown until 19 December. |
| 2026-12-03 | Shop feature flag: v3 shows the v2 shop unless it is built with `NEXT_PUBLIC_SHOP_MODE=cart`. |
| 2026-12-03 | Search engines are given `https://picaron.fr` addresses. An untranslated `/en` page names the French page as canonical and stays out of the sitemap (PRs #40, #41). |
| 2026-12-12 | Order back-office: hosted behind Cloudflare Access, with its own screens and admin function, separate from the public shop. All its decisions are in [`docs/specs/BO-backoffice.md`](specs/BO-backoffice.md) (PR #46). |
| 2026-12-12 | Mondial Relay labels: try the SOAP web service first, for pickup-point deliveries only (BO-Q1 in the spec). |
| 2026-12-15 | The live Stripe shop stays on while the v3 shop is tested in real conditions beside it (`NEXT_PUBLIC_SHOP_MODE=hidden-cart`). No page, menu, sitemap or `robots.txt` gives the v3 address; its pages ask not to be indexed. The address is unlinked, not protected: anyone who has it can open it. The cart and its count stay out of the top bar until the v3 shop is proven. French first. |
| 2026-12-18 | v3 shop delivers to the European Union. Mondial Relay and Colissimo cover mainland France and Monaco. A third method, Colissimo Europe (`colissimo_europe`), covers the other EU countries and has its own address page, `/commande/adresse-europe`. Places outside the EU customs territory (Canary Islands, Ceuta, Melilla, Åland…) are excluded, and so are Switzerland, the UK and overseas France. Every address of an order must be in its method's zone (`lib/checkout/address.ts`). The old Stripe shop (v2) is unchanged and still says mainland France only. |
| 2026-12-22 | Delivery estimate back to 15 days, in both shops and in the confirmation email. It replaces the 7 days of 2026-12-02. |
| 2026-12-22 | New Colissimo rates in the v3 shop. France: game 11,09 €, novel 5,79 €. Europe: game 23,39 €, novel 15,79 €. Mondial Relay is unchanged (`lib/shipping.ts`). |
| Standing | Full-width images keep their native resolution. File size is reduced with AVIF/WebP and responsive `srcset`, not by capping the width. |

---

## 4. Current state

*As of 2026-12-12. The repository records no deployment since 2026-12-02: the statements about deployed sites date from then.*

- v2 is live on Vercel, served through Cloudflare DNS.
- v3 staging is deployed on Cloudflare Pages at `picaron-website-staging.pages.dev`.
- A Stripe test payment has completed end to end through the staging API.
- `staging` needs to be updated from `main`. It was already behind on 2026-12-02 (video cover, back-office analysis, dependency updates). Merged since:
  - shipping rates, cart readability, delivery estimate and Christmas notice;
  - the shop feature flag (the v2 shop is the default);
  - SEO: page titles and descriptions, sitemap, canonical and language links, share preview (PRs #40, #41);
  - the order back-office (PRs #46 to #53, section 6.1);
  - dependency updates, including new major versions of `@stripe/react-stripe-js` and `framer-motion` (PRs #42, #43, #54).
- `staging.picaron.fr` is not configured yet.
- The production environment does not exist yet.
- The back-office is not deployed.

---

## 5. Roadmap to launch

The steps that need accounts, secrets or a deployment are the owner's.

### 5.1 Staging

- [ ] Confirm that the `pages.dev` address is listed in `allowed_origins` for the staging API. Without it, orders fail from the staging site.
- [ ] Add the custom domain `staging.picaron.fr` in Cloudflare Pages, then add it to `allowed_origins`.
- [ ] Set `NEXT_PUBLIC_SHOP_MODE=hidden-cart` on the staging Pages project, and test the v3 shop at `/fr/boutique-v3`. `/fr/boutique` is the v2 shop, whose buttons open **live** Stripe Payment Links, on staging too.
- [ ] Apply the database schema to the staging database (`DATABASE_URL='postgres://...' npm run db:setup`), then redeploy the order API ([`infra/terraform/README.md`](../infra/terraform/README.md)). The same apply creates the back-office's `admin` function, which stays unconfigured until section 5.7.
- [ ] Update `staging` from `main`.
- [ ] Run a full test order (card `4242 4242 4242 4242`). It also covers the updated Stripe card form, which the tests do not (they use the mock payment).
- [ ] Optional: disable preview deployments for other branches.

### 5.2 Production setup

- [ ] Stripe live mode: keys and webhook (`payment_intent.succeeded`, `payment_intent.payment_failed`).
- [ ] Scaleway: production database access key.
- [ ] Terraform: production workspace with `prod.tfvars` and `prod.secrets.env`.
- [ ] Cloudflare Pages: production project, fed by a new `production` branch.
- [ ] Set `NEXT_PUBLIC_SHOP_MODE=hidden-cart` for the real-conditions test, then `cart` once the v3 shop is proven (it also turns on the cart count in the top bar). The two shops charge different shipping (`lib/shipping.ts`, `lib/shop-mode.ts`).
- [ ] Decide the handling and packaging costs, not included in the cart's shipping rates.

### 5.3 Email

Steps, staging first: [`docs/email-deployment.md`](email-deployment.md). Cloudflare Email Routing was already on for `picaron.fr` on 2026-12-17 (MX and SPF in public DNS); no DMARC record yet. The SMTP path was checked locally through Mailpit: order confirmation in French and English, and team notifications.

- [ ] Choose between receive-only forwarding (Cloudflare Email Routing) and real mailboxes.
- [ ] Create the addresses. Proposed: `contact@picaron.fr` and `commandes@picaron.fr`. Both must receive mail, since order emails invite customers to reply.
- [ ] Set up transactional email (Scaleway Transactional Email), its DNS records and SMTP credentials. The back-office's "parcel shipped" email needs SMTP: with EmailJS, customers do not get it.
- [ ] Choose the address that receives order notifications.

### 5.4 Legal

- [x] Verify the host details in the mentions légales (section "2. Hébergeurs"): Cloudflare and Scaleway, from their own legal pages.
- [x] Rewrite `politique-confidentialite` and `cookies` for the new hosting and services, including the partners' access to orders through the back-office (BO-Q5), in French and English. The text is in `messages/*.json` (`legalNotice`, `privacy`, `cookiePolicy`).
- [ ] When Mondial Relay labels are turned on (`ADMIN_LABELS`), the label request also sends the customer's email (`Dest_Mail`): update the privacy policy's delivery paragraph then. The policy describes the cart shop only: switch `/boutique` to the cart before or with these pages.
- [ ] Make sure `contact@picaron.fr` receives mail before the pages go live (section 5.3).
- [x] Load the YouTube videos only on click, through youtube-nocookie.com: no YouTube cookie on either page.
- [ ] Retention follows the CNIL guidance (orders ten years for accounting, contact messages three years), but nothing deletes data yet (BO-Q5).
- [ ] The newsletter form is hidden (`lib/newsletter.ts`) until it is connected to a real tool; then describe it in the privacy policy.

### 5.5 Go-live

- [ ] Make one real payment on production.
- [ ] Switch `picaron.fr` from v2 to v3.
- [ ] Optional: enable DNSSEC (requires a record at the registrar).

### 5.6 Maintenance

- [ ] Update the comments in `.env.staging.example` and `.env.production.example` that still mention Vercel.
- [ ] Add `NEXT_PUBLIC_SHOP_MODE` to the three `.env*.example` files (none has changed since the flag was added).
- [ ] Add the back-office settings to `.env.example` (unchanged since before the back-office). Lines from the [BO-S1 report](reports/2026-12-11-1632Z_bo-s1-admin-api.md):

  ```
  # Back-office API (npm run admin:api). Local only: logs in a fixed partner, without Cloudflare.
  ADMIN_AUTH=mock
  # ADMIN_API_PORT=3002
  # Set by Terraform when deployed; locally only needed to try the real Access check.
  # ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com
  # ACCESS_AUD=
  # ADMIN_ALLOWED_ORIGIN=
  ```

  Added by later slices, to list there too (`lib/server/admin/config.ts`): `ADMIN_LABELS`, `MONDIAL_RELAY_ENSEIGNE`, `MONDIAL_RELAY_MARQUE`, `MONDIAL_RELAY_PRIVATE_KEY`, `MONDIAL_RELAY_SENDER_NAME`, `MONDIAL_RELAY_SENDER_ADDRESS`, `MONDIAL_RELAY_SENDER_POSTAL_CODE`, `MONDIAL_RELAY_SENDER_CITY`, `MONDIAL_RELAY_SENDER_COUNTRY`, `MONDIAL_RELAY_SENDER_PHONE`. Check too that it says the `EMAIL_*` and `SMTP_*` settings also apply to the admin API ([BO-S3 report](reports/2026-12-11-1712Z_bo-s3-actions.md)).
- [ ] Plan the deferred major updates: TypeScript 7, and `@types/node` 26 (only when the runtime moves past Node 24). Dependabot ignores both (`.github/dependabot.yml`).
- [ ] Decide whether to delete `vinz-3-bgg-badge`, which PR #15 superseded.

### 5.7 Back-office and Mondial Relay

- [ ] Deploy the back-office, staging first: database schema, Pages project, Cloudflare Access with the partners' emails (BO-Q6), Terraform, relay variable, checks. Steps: [`docs/backoffice-deployment.md`](backoffice-deployment.md).
- [ ] Get the Mondial Relay contract values (brand codes, private key) and the sender address.
- [ ] Run the contract test with those values: one label request, `npm run test:sandbox`. The test has the public sandbox values written in it (`lib/server/admin/mondial-relay.sandbox.test.ts`), so it must first be changed to read the contract's from environment variables (never write them in the file). The request may create a real shipment: cancel it in the Mondial Relay account. The test has never passed: the public sandbox account refuses label creation.
- [ ] Only then turn labels on (`ADMIN_LABELS`, see the runbook).

---

## 6. Work in progress

### 6.1 Order back-office

**Status:** built and merged into `main`, not deployed (steps in section 5.7). Requirements, decisions and slices: [`docs/specs/BO-backoffice.md`](specs/BO-backoffice.md). Earlier analysis (in French): [`docs/backoffice-besoins.md`](backoffice-besoins.md).

| Part | PR | Report |
|---|---|---|
| Spec and slicing plan | #46 | |
| S1: admin API, read-only | #47 | [report](reports/2026-12-11-1632Z_bo-s1-admin-api.md) |
| S2: order list and detail screens | #48 | [report](reports/2026-12-11-1652Z_bo-s2-screens.md) |
| S3: mark shipped, cancel, shipped email | #49 | [report](reports/2026-12-11-1712Z_bo-s3-actions.md) |
| S4: CSV export | #50 | [report](reports/2026-12-11-1721Z_bo-s4-csv-export.md) |
| S5: Mondial Relay label against a fake carrier, off by default | #51 | [report](reports/2026-12-11-1737Z_bo-s5-labels.md) |
| Review follow-ups on S1 to S5 | #52 | [report](reports/2026-12-12-0302Z_bo-review-follow-ups.md) |
| S6: Mondial Relay SOAP adapter, off by default; sandbox test not passing (section 5.7) | #53 | [report](reports/2026-12-12-0200Z_bo-s6-mr-soap-adapter.md), [review](reports/2026-12-12-0228Z_bo-s6b-soap-adapter-review.md) |

Not verified against real services: Cloudflare Access, Scaleway, a real mail server, the carriers' tracking links and Mondial Relay. Known limits are in the reports and in the spec's decisions.

### 6.2 Meta Pixel and cookie consent (v2 repository, branch `meta-ads`)

Meta Pixel, a cookie consent banner and tracking events for shop visits and checkout. Work has started in `powy/picaron_web_2`. **Open question:** ship it on v2, which is otherwise frozen, or move it to v3.

---

## 7. Conventions

These apply to everyone, including AI coding agents.

### Git

- Run `git fetch` and branch from `origin/main`, not from a local `main`. Check recent Dependabot merges first.
- One pull request per topic.
- Never push from clones made before 2026-10-13: they would bring the removed media back.

### Content and i18n

- Add every new string to both `messages/fr.json` and `messages/en.json`, and check the `/en` pages. The back-office screens are in French only.
- When a page's text is translated into English, set `en: true` for it in `lib/seo.ts`.

### Media

- Do not downscale full-width images below their native width. Use AVIF/WebP and `srcset` variants with `sizes="100vw"`.

### Security

- Never read, print or commit secret files (`.env`, `.env.*`, `*.secrets.env`, `*.tfvars`), including through shell commands. Use the `*.example` files to see which variables exist.
- Repository administration on GitHub (renames, archiving, new remotes) is done by the repository owner. Agents prepare the commands and describe their effect.
