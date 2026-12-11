# Deploying the order back-office

| | |
|---|---|
| **Scope** | The manual steps that put the back-office online, for one environment |
| **Spec** | [`specs/BO-backoffice.md`](specs/BO-backoffice.md) |
| **Run from** | The deployment workstation (`PROJECT-STATUS.md`, section 2) |

These steps have not been run yet: do **staging first**, and correct this page where the Cloudflare or
Scaleway screens differ.

## What gets deployed

```
partner's browser
  └─ https://admin-staging.picaron.fr      Cloudflare Access: login by emailed code
       ├─ screens (static, admin/out)      Cloudflare Pages
       └─ /api/*  relay (admin/functions)  Cloudflare Pages Function
            └─ Scaleway function `admin`   checks the Access token again
                 └─ database
```

| | Staging | Production |
|---|---|---|
| Back-office address | `https://admin-staging.picaron.fr` | `https://admin.picaron.fr` |
| Pages project | `picaron-admin-staging` | `picaron-admin-prod` |
| Git branch it builds | `staging` | `production` |
| Access application | its own | its own |
| Terraform workspace | `staging` | `prod` |

The rest of this page uses the staging values.

## 1. Database schema

The back-office reads new columns and a new table. Additions only, safe on the existing orders:

```bash
DATABASE_URL='postgres://...' npm run db:setup
```

## 2. Cloudflare Pages project

Workers & Pages → Create → Pages → connect the repository. A **new** project, never the public site's.

| Setting | Value |
|---|---|
| Project name | `picaron-admin-staging` |
| Production branch | `staging` |
| Root directory | `admin` (this is what makes Cloudflare find the relay in `admin/functions`) |
| Build command | `cd .. && npm ci && npm run build:admin` |
| Build output directory | `out` |
| Environment variable `NODE_VERSION` | the content of `.nvmrc` |

In Settings → Builds, turn **preview deployments off**: each one would be one more address to protect.

After the first build, add the custom domain `admin-staging.picaron.fr` (Custom domains tab).

The screens need no other setting and hold no secret. Until the next steps are done they load but show
"Accès refusé" or an error, and no order.

## 3. Cloudflare Access

Zero Trust → Access → Applications → Add → **Self-hosted**. One application per environment.

1. Application domain: `admin-staging.picaron.fr`, the whole domain (no path).
2. Add the project's `pages.dev` address to the same application (`picaron-admin-staging.pages.dev`), or it
   stays a second, unprotected door to the screens. If Cloudflare does not accept it there, use the Pages
   project's Settings → "Enable access policy", then remove the `*` from that policy's subdomain so that it
   covers the main `pages.dev` address too.
3. Login method: **One-time PIN**.
4. Policy: Allow → Include → Emails → the partners' addresses, one by one (BO-Q6).
5. Note two values:
   - the **team domain**, `<team>.cloudflareaccess.com` (Zero Trust → Settings);
   - the application's **AUD tag** (the application's overview).

The AUD tag is what keeps a staging login out of production: never reuse an application for both.
If step 2 created a second application, its tokens have another AUD tag and the API refuses them: the
partners use the custom domain.

## 4. Scaleway function (Terraform)

In `infra/terraform/staging.tfvars`:

```hcl
admin_access_team_domain = "<team>.cloudflareaccess.com"
admin_access_audience    = "<AUD tag of the staging application>"
admin_allowed_origin     = "https://admin-staging.picaron.fr"
```

`TF_VAR_database_url` in `staging.secrets.env` is already the one the `api` function uses. Then, from the
repository root:

```bash
npm run build:functions
npm run tf -- workspace select staging
npm run tf -- plan -out=staging.tfplan     # read it: it should add the `admin` function and leave `api` alone
npm run tf -- apply staging.tfplan
npm run tf -- output -raw admin_api_url
```

A new build of the bundle can also show `api` as changed; its code is the same in this change.

## 5. Connect the relay to the function

Pages project → Settings → Variables and Secrets → Production:

| Variable | Value |
|---|---|
| `ADMIN_API_URL` | the `admin_api_url` printed above |

Then **redeploy** the project (Deployments → Retry deployment): variables apply to new deployments only.

## 6. Check

| Do | Expect |
|---|---|
| `curl -i "<admin_api_url>/admin/orders"` | `401`: the function refuses anyone without a token |
| Open `https://admin-staging.picaron.fr` in a private window | The Cloudflare login page, not the screens |
| `curl -i https://admin-staging.picaron.fr/api/orders` | A redirect to the login, no order |
| Open `https://picaron-admin-staging.pages.dev` in a private window | The login page too |
| Log in with a partner's address | The list of orders to ship |
| Open an order, follow "Voir le paiement dans Stripe" | The payment, in Stripe's test mode |
| Ask for a code with an address that is not in the policy | No code arrives |

## When something fails

| What the screen or the logs say | Where to look |
|---|---|
| "Accès refusé" after logging in | The function's `admin_access_team_domain`, `admin_access_audience` and `admin_allowed_origin` |
| API answers `500 server_misconfigured` | The relay: `ADMIN_API_URL` is missing. The function: an `admin_*` value or the database address is missing (its logs name it) |
| API answers `502 api_unreachable` | `ADMIN_API_URL` is wrong, or the function is down |
| API answers `500 internal_error` | The function's logs in the Scaleway console; step 1 if a column or table is missing |

The relay's logs are in the Pages project (deployment → Functions → real-time logs).

## Removing a partner

Remove their address from the Access policy, then revoke their session (Zero Trust → My team → Users →
Revoke). Nothing to change in the code.
