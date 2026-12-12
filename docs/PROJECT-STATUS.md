# Project status and roadmap

| | |
|---|---|
| **Last updated** | 2026-12-02 |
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
| **v3** | New site with its own cart. Stripe is used for payment only. | `powy/picaron-website` (this repo) | Cloudflare Pages, order API on Scaleway |

### Objective

Launch v3 on Cloudflare with minimal risk. v2 stays live and unchanged until v3 has been verified in production.

### Architecture (v3)

- **Website:** Next.js static export, deployed on Cloudflare Pages. It receives public `NEXT_PUBLIC_*` values only.
- **Order API:** Scaleway serverless function (`functions/`).
- **Database:** Scaleway Serverless SQL (PostgreSQL).
- **Infrastructure:** Terraform (`infra/terraform/`), one workspace per environment.
- **Payments:** Stripe, with webhooks to the order API.
- **Shipping:** Mondial Relay pickup points (Colissimo planned).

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

- Secrets (Stripe secret key, webhook secret, `DATABASE_URL`, SMTP credentials) live only on the Scaleway function, set through Terraform.
- Cloudflare Pages receives public `NEXT_PUBLIC_*` values only.
- Secret files (`.env`, `.env.local`, `*.tfvars`, `*.secrets.env`) are git-ignored and never shared in PRs or chats. The tracked `*.example` files list the required variables.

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
| Standing | Full-width images keep their native resolution. File size is reduced with AVIF/WebP and responsive `srcset`, not by capping the width. |

---

## 4. Current state

*As of 2026-12-02.*

- v2 is live on Vercel, served through Cloudflare DNS.
- v3 staging is deployed on Cloudflare Pages at `picaron-website-staging.pages.dev`.
- A Stripe test payment has completed end to end through the staging API.
- `staging` is behind `main` (video cover, back-office analysis, dependency updates) and needs to be updated.
- `staging.picaron.fr` is not configured yet.
- The production environment does not exist yet.

---

## 5. Roadmap to launch

### 5.1 Staging

- [ ] Confirm that the `pages.dev` address is listed in `allowed_origins` for the staging API. Without it, orders fail from the staging site.
- [ ] Add the custom domain `staging.picaron.fr` in Cloudflare Pages, then add it to `allowed_origins`.
- [ ] Update `staging` from `main`.
- [ ] Run a full test order (card `4242 4242 4242 4242`).
- [ ] Optional: disable preview deployments for other branches.

### 5.2 Production setup

- [ ] Stripe live mode: keys and webhook (`payment_intent.succeeded`, `payment_intent.payment_failed`).
- [ ] Scaleway: production database access key.
- [ ] Terraform: production workspace with `prod.tfvars` and `prod.secrets.env`.
- [ ] Cloudflare Pages: production project, fed by a new `production` branch.

### 5.3 Email

- [ ] Choose between receive-only forwarding (Cloudflare Email Routing) and real mailboxes.
- [ ] Create the addresses. Proposed: `contact@picaron.fr` and `commandes@picaron.fr`. Both must receive mail, since order emails invite customers to reply.
- [ ] Set up transactional email (Scaleway Transactional Email), its DNS records and SMTP credentials.
- [ ] Choose the address that receives order notifications.

### 5.4 Legal

- [ ] Verify the host details in `app/[locale]/mentions-legales/page.tsx` (section "2. Hébergeur").
- [ ] Review `politique-confidentialite` and `cookies` for the new hosting and services.

### 5.5 Go-live

- [ ] Make one real payment on production.
- [ ] Switch `picaron.fr` from v2 to v3.
- [ ] Optional: enable DNSSEC (requires a record at the registrar).

### 5.6 Maintenance

- [ ] Update the comments in `.env.staging.example` and `.env.production.example` that still mention Vercel.
- [ ] Plan the deferred major updates: TypeScript 7, and `@types/node` 26 (only when the runtime moves past Node 24).
- [ ] Decide whether to delete `vinz-3-bgg-badge`, which PR #15 superseded.

---

## 6. Work in progress

### 6.1 Order back-office

**Status:** spec approved on 2026-12-12: [`docs/specs/BO-backoffice.md`](specs/BO-backoffice.md) holds the
requirements, the decisions and the slices. The slices (the admin API, its screens, the actions on orders
with the shipped email, the CSV export, and the label against a fake carrier, off by default) are built, not yet deployed; the manual steps are in
[`docs/backoffice-deployment.md`](backoffice-deployment.md).
The decisions below are taken there
(hosted back-office behind Cloudflare Access, separate admin function); only T1 is still open, and it
blocks the Mondial Relay label alone.

An interface for the partners to list, filter and sort orders, update their status and create Mondial Relay shipping labels (Colissimo later). The full analysis, with options, trade-offs and the complete list of questions, is in [`docs/backoffice-besoins.md`](backoffice-besoins.md) (in French).

**Decisions needed first** (they determine the architecture):

| Ref | Question |
|---|---|
| A1 | Local tool or hosted application (protected by Cloudflare Access)? |
| A2 | Direct database access, or a dedicated admin API? |
| A3 | Authentication method for the partners |
| U1 | Who uses it, and on which devices? |
| U2 | Same permissions for every user? |
| T1 | Mondial Relay contract: brand code, API credentials, API type, offers |

**Current recommendation:** interface as a separate Cloudflare project (A9), admin API as a separate Scaleway function (A10).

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

- Add every new string to both `messages/fr.json` and `messages/en.json`, and check the `/en` pages.

### Media

- Do not downscale full-width images below their native width. Use AVIF/WebP and `srcset` variants with `sizes="100vw"`.

### Security

- Never read, print or commit secret files (`.env`, `.env.*`, `*.secrets.env`, `*.tfvars`), including through shell commands. Use the `*.example` files to see which variables exist.
- Repository administration on GitHub (renames, archiving, new remotes) is done by the repository owner. Agents prepare the commands and describe their effect.
