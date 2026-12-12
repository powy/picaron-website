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

The back-office reads new columns and a new table. Additions only, safe on the existing orders and safe to
run again. Run it before applying a new version of the `admin` function:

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
2. Put the `pages.dev` addresses behind a login too: both `picaron-admin-staging.pages.dev` and
   `*.picaron-admin-staging.pages.dev` (every deployment gets an address of its own there). Add them to the
   same application; if Cloudflare does not accept them there, use the Pages project's Settings → "Enable
   access policy", which covers the `*` addresses, and add a second policy for the plain one (edit the
   created application, remove the `*` from its subdomain, then enable the setting again).
   What protects the orders is the function's own check of the token: this step only hides the screens.
3. Login method: **One-time PIN**.
4. Policy: Allow → Include → Emails → the partners' addresses, one by one (BO-Q6).
5. Session duration: **8 hours** (the default is 24). It is how long a removed partner can keep reading.
6. Note two values:
   - the **team domain**, `<team>.cloudflareaccess.com` (Zero Trust → Settings);
   - the application's **AUD tag** (the application's overview).

The AUD tag is what keeps a staging login out of production: never reuse an application for both.
If step 2 created other applications, their tokens have another AUD tag and the API refuses them: the
partners use the custom domain.

## 4. Scaleway function (Terraform)

In `infra/terraform/staging.tfvars`:

```hcl
admin_access_team_domain = "<team>.cloudflareaccess.com"
admin_access_audience    = "<AUD tag of the staging application>"
admin_allowed_origin     = "https://admin-staging.picaron.fr"
```

`TF_VAR_database_url` in `staging.secrets.env` is already the one the `api` function uses.

The "your parcel has left" email uses the shop's email settings, with nothing more to fill in: the
function gets `email_transport`, `smtp_host`, `smtp_port`, `smtp_secure`, `email_from`, `TF_VAR_smtp_user`
and `TF_VAR_smtp_pass`. **While `email_transport` is `"emailjs"`, customers get no such email**: orders can
be marked shipped, the screens say the email did not go out, and its button sends it once SMTP is set up
and applied.

Then, from the repository root:

```bash
npm run build:functions
npm run tf -- workspace select staging
npm run tf -- plan -out=staging.tfplan     # read it: it should add the `admin` function and leave `api` alone
npm run tf -- apply staging.tfplan
npm run tf -- output -raw admin_api_url
```

If the plan also changes `api`, the shop's code has changed since its last deployment: check that this is
meant before applying.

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
| Open `https://picaron-admin-staging.pages.dev`, then a deployment's own address, in a private window | The login page both times |
| Log in with a partner's address | The list of orders to ship |
| Open an order, follow "Voir le paiement dans Stripe" | The payment, in Stripe's test mode |
| Ask for a code with an address that is not in the policy | No code arrives |
| Mark a test order (with your own email address) shipped | It shows as shipped with your name in its history; with SMTP, the email arrives |
| Follow the tracking link in that email, with a real parcel's number, for each carrier | The carrier's page shows that parcel. The link formats have not been tried: they are in `lib/server/email/shipping-notification.ts` |

## When something fails

| What the screen or the logs say | Where to look |
|---|---|
| "Accès refusé" after logging in | The function's `admin_access_team_domain`, `admin_access_audience` and `admin_allowed_origin` |
| API answers `500 server_misconfigured` | The relay: `ADMIN_API_URL` is missing or not `https://`. The function: an `admin_*` value or the database address is missing (its logs name it) |
| API answers `502 api_unreachable` | `ADMIN_API_URL` is wrong, or the function is down |
| API answers `500 internal_error` | The function's logs in the Scaleway console; step 1 if a column or table is missing |

The relay's logs are in the Pages project (deployment → Functions → real-time logs).

## Mondial Relay labels

Off by default (`ADMIN_LABELS` unset). The real adapter is Mondial Relay's SOAP web service
(`WSI2_CreationEtiquette`, pickup-point deliveries). To turn labels on for an environment, set in its
`<workspace>.tfvars`: `admin_labels = true`, `mondial_relay_enseigne`, `mondial_relay_marque`,
`mondial_relay_sender_name`, `_address`, `_postal_code`, `_city` (and optionally `_country`, `_phone`), and in
`<workspace>.secrets.env`: `TF_VAR_mondial_relay_private_key`. The function refuses `ADMIN_LABELS=true` outside
local work unless the seven required Mondial Relay values are all there, and refuses a `BDTEST…` code in production.

- **Staging** may use the public sandbox account (`BDTEST13`, brand `11`, key `PrivateK`), but the sandbox
  account answered STAT 95 ("account not activated") to a label request on 2026-12-12: ask Mondial Relay to
  activate label creation on it, or use the contract's own staging values.
- **A shipment creation that timed out** (the log says `the carrier made no label: TimeoutError`) is not retried
  by the function: nothing is stored and the partner is told to try again. Before trying again, look for the order number (PIC-000123, sent as the file number) in the
  Mondial Relay account: a shipment may exist there without an order, and is cancelled there by hand.
- **A label that could not be fetched** (the shipment exists): the order keeps the shipment number, the log
  says `shipment N is stored but its label could not be fetched`, and the order's screen offers **Récupérer
  l'étiquette**, which fetches the file without making a shipment. If it keeps failing, print the label from
  the Mondial Relay account (shipment N, or the order number) and leave the order as it is: its number is
  already its tracking number.
- **A shipment made but not stored** (the log says `was created but not stored` or `was created after the
  wait ended`): the order knows nothing of it. Cancel it at Mondial Relay before asking for the label again.
- Locally, without these values, `ADMIN_LABELS=true` still uses the fake carrier. With them in `.env.local` it
  calls Mondial Relay: use the sandbox values only.
- The sandbox test (one call, off by default, never in CI): `npm run test:sandbox`.

When updating a deployed back-office: the schema first (step 1), then the function, then the screens. If the
function is rolled back to a version before the stored shipment (BO-D39), it cannot fetch a missing file:
print those labels from the Mondial Relay account.

## Removing a partner

Remove their address from the Access policy, then revoke their session (Zero Trust → My team → Users →
Revoke). Nothing to change in the code.

This stops new logins. A token they already copied stays accepted by the function, to read and to act on
orders, until its session ends (8 hours, step 3). To cut it at once, create a new Access application and apply its AUD tag with Terraform
(steps 3 and 4).
