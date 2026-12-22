# Deploying email (Scaleway Transactional Email and Cloudflare Email Routing)

| | |
|---|---|
| **Scope** | The manual steps that make the shop email customers over SMTP, and receive replies at `contact@` and `commandes@` |
| **Run from** | The deployment workstation (`PROJECT-STATUS.md`, section 2) |
| **Checked against** | Scaleway and Cloudflare documentation as of 2026-12-17 (links in each step) |

These steps have not been run yet. Do **staging first**, and correct this page where a screen differs.

## What changes

```
customer pays ──> Scaleway function `api` ──SMTP 587──> smtp.tem.scaleway.com ──> customer's inbox
                                                                              └──> team inbox (team_notify_email)
customer replies to commandes@picaron.fr ──> Cloudflare Email Routing ──> partners' existing inbox
```

Today `email_transport = "emailjs"`: customers get **no** email, only the team does (FIXME in
`lib/server/email/mailer.ts`). After this runbook: `email_transport = "smtp"`.

What the emails look like (checked locally through Mailpit on 2026-12-17):

| Email | From | To | Reply-To | Language |
|---|---|---|---|---|
| Order confirmation | `email_from` | the customer | none, so a reply goes to `email_from` | the order's (`fr` or `en`) |
| Team notification, paid or failed | `email_from` | `team_notify_email` | the customer | French |

The confirmation says "Répondez simplement à cet email ou écrivez-nous à contact@picaron.fr", so
**both** `commandes@` (the `From`) and `contact@` must receive mail (step 2).

One sending domain, `picaron.fr`, serves staging and production. Staging sends real emails too: use your own
address for test orders.

---

## Step 1. Look at what picaron.fr already has (Cloudflare)

Public DNS on 2026-12-17 already showed Cloudflare Email Routing on `picaron.fr`:

| Type | Name | Content |
|---|---|---|
| MX | `@` | `route1.mx.cloudflare.net`, `route2.mx.cloudflare.net`, `route3.mx.cloudflare.net` |
| TXT | `@` | `v=spf1 include:_spf.mx.cloudflare.net ~all` |
| TXT | `cf2024-1._domainkey` | `v=DKIM1; ...` (Cloudflare's key) |
| TXT | `_dmarc` | **none** |

1. Cloudflare dashboard → **Compute** → **Email Service** → **Email Routing** → `picaron.fr`.
2. Check the routing is enabled, and note what the **Routing Rules** tab shows.

If Email Routing is off, enable it first ([Route emails](https://developers.cloudflare.com/email-service/get-started/route-emails/)):
add and verify the destination address, then **Onboard Domain**. It fails with error `2008` if another
provider's MX record exists ([Domains](https://developers.cloudflare.com/email-service/configuration/domains/)).

## Step 2. Receive at contact@ and commandes@ (Cloudflare)

Docs: [Email addresses](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/),
[Route emails](https://developers.cloudflare.com/email-service/get-started/route-emails/).

1. **Email Routing** → **Destination Addresses**: add the existing inbox the partners read. Cloudflare sends it
   a message: open it and select **Verify email address**. Mail to an unverified destination is refused.
2. `picaron.fr` → **Routing Rules** → **Create routing rule**:
   - **Email pattern** `contact`, **Action** "Send to an email", **Destination** the verified inbox, **Save**.
3. The same for `commandes`.
4. Optional: the **Catch-all rule**, so a mistyped address still arrives. Without a rule, the sender gets
   "Address does not exist".
5. Check: from a personal mailbox, write to `contact@picaron.fr` and to `commandes@picaron.fr`. Both arrive.

Email Routing only receives. A partner replying from the inbox answers from the inbox's own address
([Postmaster, known limitations](https://developers.cloudflare.com/email-service/reference/postmaster/)).
Limits: 200 rules per domain, 25 MiB per message ([Limits](https://developers.cloudflare.com/email-service/platform/limits/)).

## Step 3. Add picaron.fr to Transactional Email (Scaleway)

Docs: [Configure your sending domain](https://www.scaleway.com/en/docs/transactional-email/how-to/configure-domain-with-transactional-email/),
[Quickstart](https://www.scaleway.com/en/docs/transactional-email/quickstart/).

1. Scaleway console, in the Project that will hold the domain → **Domains & Web Hosting** → **Transactional Email**.
2. **Select a plan** → **Essential** (pay as you go). **Scale** is for high volumes, with a 30-day commitment.
3. **Choose a plan and add a domain** → **Add a domain external to Scaleway** → `picaron.fr` → **Validate domain name**.
4. Leave the domain's **DNS records** tab open: step 4 copies values from it.

Note the **Project ID** shown on the domain overview: it is the SMTP user name (step 6). Transactional Email
exists in `fr-par` only. Default quota: 10,000 emails a month
([Capabilities and limits](https://www.scaleway.com/en/docs/transactional-email/reference-content/tem-capabilities-and-limits/)).

## Step 4. DNS records for sending (Cloudflare)

Docs: [Authenticate your sending domain](https://www.scaleway.com/en/docs/transactional-email/how-to/authenticate-domain/),
Cloudflare [Create DNS records](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/).
Each record: Cloudflare → `picaron.fr` → **DNS** → **Records** → **Add record**. TXT and MX records have no
proxy setting ([Proxy status](https://developers.cloudflare.com/dns/proxy-status/)).

### SPF: edit the existing record, do not add a second one

A domain must have **one** SPF record. Email Routing created it and **locked** it.

1. **Email Routing** → **Settings** → **DNS records** → the SPF record → **Unlock**
   ([Locked DNS records](https://developers.cloudflare.com/email-service/configuration/domains/)).
2. **DNS** → **Records** → edit the TXT record on `@` that starts with `v=spf1` so that it reads:

   ```
   v=spf1 include:_spf.mx.cloudflare.net include:_spf.tem.scaleway.com ~all
   ```

Scaleway's console offers `include:_spf.tem.scaleway.com` for a domain that already has SPF. Its Cloudflare
tutorial writes `_spf.scw-tem.cloud`: on 2026-12-17 that name pointed to the same record. Use what the console
shows. Keep `~all` as Cloudflare set it.

> Disabling Email Routing later **deletes this SPF record**, Scaleway include and all. If you ever do,
> recreate it.

### DKIM: add the record Scaleway shows

- **Type** TXT. **Name** and **Content**: copy both from the Scaleway **DNS records** tab (the name ends in
  `._domainkey`). Cloudflare adds `.picaron.fr` itself if you leave it out.
- It does not replace `cf2024-1._domainkey`: keep that one, it is Email Routing's.

### DMARC: add one (there is none)

- **Type** TXT, **Name** `_dmarc`, **Content**:

  ```
  v=DMARC1; p=none; rua=mailto:dmarc@picaron.fr
  ```

- `p=none` first: both Scaleway and Cloudflare advise it while senders are being set up
  ([Scaleway DMARC](https://www.scaleway.com/en/docs/transactional-email/reference-content/dmarc-configuration/),
  [Cloudflare email authentication](https://developers.cloudflare.com/email-service/concepts/email-authentication/)).
  Move to `p=quarantine` once a few weeks of reports show only Scaleway and Cloudflare sending.
- `rua` receives daily XML reports: add a routing rule `dmarc` → the inbox (step 2), or remove `rua=...`.

### MX: nothing to add

Scaleway asks for an MX record but recommends your own mail server over its "blackhole" MX, which loses
every message sent to it. Cloudflare's MX records are that server. Do **not** add
`blackhole.tem.scaleway.com`: Cloudflare refuses Email Routing beside another provider's MX.

## Step 5. Verify the domain (Scaleway)

1. **Transactional Email** → `picaron.fr` → **DNS records** tab: tick "I have added these DNS records to my DNS
   zone" → **Verify domain**.
2. It can take up to 48 hours. Scaleway emails the result. Then SPF, DKIM, DMARC and MX all show as valid.

Problems ("Multiple SPF records found", "SPF lookup limit exceeded"):
[Fix common issues](https://www.scaleway.com/en/docs/transactional-email/troubleshooting/fix-common-issues/).

**Do not go to step 7 before the domain is verified**: a payment whose email fails makes the webhook answer
500, and Stripe retries it.

## Step 6. SMTP credentials (Scaleway IAM)

Docs: [Generate API keys for API and SMTP sending](https://www.scaleway.com/en/docs/transactional-email/how-to/generate-api-keys-for-tem-with-iam/),
[Create an application](https://www.scaleway.com/en/docs/iam/principals/create-application/),
[Create a policy](https://www.scaleway.com/en/docs/iam/policies-permissions/create-policy/),
[Create API keys](https://www.scaleway.com/en/docs/iam/credentials/create-api-keys/),
[Permission sets](https://www.scaleway.com/en/docs/iam/policies-permissions/permission-sets/).

1. **IAM & API keys** → **Applications** → **Create application**: name `picaron-smtp`, no policy yet.
2. **Policies** → **Create policy**: name `picaron-smtp`, principal the `picaron-smtp` application, rule
   **Allow**, permission set **TransactionalEmailEmailSmtpCreate** only, scope **Specific projects** → the
   Project of step 3.
3. **API keys** → **Generate API key**: bearer the `picaron-smtp` application, description `smtp staging`,
   expiration one year, the longest the console offers (put the renewal in your calendar: once it
   expires, customers get no email), Object Storage **No, skip for now**.
4. Copy the **secret key** now: it is shown once. The access key is not needed.
5. Later, for production: a second key, `smtp prod`. One key per environment lets you revoke one alone.

| SMTP setting | Value |
|---|---|
| Host | `smtp.tem.scaleway.com` |
| Port | `587` (STARTTLS), or `465` / `2465` (TLS) |
| User name | the Project ID of step 3 |
| Password | the secret key |

Sources: [Setting up SMTP](https://www.scaleway.com/en/docs/transactional-email/reference-content/smtp-configuration/),
[SMTP connection](https://www.scaleway.com/en/docs/transactional-email/troubleshooting/smtp-connection/).

## Step 7. Terraform values (staging)

In `infra/terraform/staging.tfvars` (git-ignored; template `staging.tfvars.example`):

```hcl
email_transport   = "smtp"
smtp_host         = "smtp.tem.scaleway.com"
smtp_port         = 587
smtp_secure       = false # STARTTLS on 587. For 465: smtp_port = 465, smtp_secure = true
email_from        = "Picaron <commandes@picaron.fr>"
team_notify_email = "<the inbox that gets every paid or failed order>"
```

- `team_notify_email` is **required** with `smtp`: without it the function refuses to start and every call
  answers 500 (`lib/server/config.ts`). It can be the partners' inbox directly, or `commandes@picaron.fr`
  (forwarded by step 2).
- `email_from` must be an address of the verified domain. The default is already this value.
- The `emailjs_*` lines are no longer used: comment them out.

In `infra/terraform/staging.secrets.env` (git-ignored, one `NAME=value` per line):

```
TF_VAR_smtp_user=<Project ID>
TF_VAR_smtp_pass=<secret key>
```

`TF_VAR_emailjs_private_key` is no longer needed: delete its line.

The same SMTP settings also reach the back-office's `admin` function (`infra/terraform/admin.tf`).

## Step 8. Plan and apply (staging)

From the repository root ([`infra/terraform/README.md`](../infra/terraform/README.md)):

```bash
npm run build:functions
npm run tf -- workspace select staging
npm run tf -- plan -out=staging.tfplan
```

Check the plan before applying. It should change only the environment variables of the `api` and `admin`
functions: `EMAIL_TRANSPORT` becomes `smtp`, `TEAM_NOTIFY_EMAIL` appears on `api`, the `EMAILJS_*` values go,
and the secrets `SMTP_USER` and `SMTP_PASS` appear (their values are hidden). Nothing should be destroyed. Then:

```bash
npm run tf -- apply staging.tfplan
npm run tf -- output api_url
curl <api_url>/health
```

`/health` must answer `{"appEnv":"staging","paymentProvider":"stripe"}`. A 500 means a setting is missing
(often `team_notify_email`).

## Step 9. Test (staging)

1. Paid order, sent to your own address:

   ```bash
   SMOKE_EMAIL=<your address> STRIPE_SECRET_KEY=sk_test_... node scripts/smoke-test.mjs <api_url> paid
   ```

2. In your inbox, the confirmation "Picaron - Confirmation de votre commande PIC-…":
   - not in spam; `From` Picaron <commandes@picaron.fr>;
   - amounts: Boucaniers 69,00 €, Livraison 11,09 € (Colissimo), Total 80,09 €;
   - the withdrawal right (14 days, through `contact@`) is there, and the email has no link;
   - Gmail → **Show original**: `SPF: PASS`, `DKIM: PASS` with domain `picaron.fr`, `DMARC: PASS`.
3. Reply to it: the reply reaches the inbox behind `commandes@` (step 2).
4. In `team_notify_email`: "[staging] Commande PIC-… PAYÉE — 80,09 € (Colissimo)". Reply-To is your
   address.
5. A failed payment: run the same command with `declined`. Only the team gets "[staging] Paiement ÉCHOUÉ …".
6. Scaleway → **Transactional Email** → `picaron.fr` → email activity: the emails show as sent
   ([Manage email activity](https://www.scaleway.com/en/docs/transactional-email/how-to/manage-email-activity/)).
7. Delete the "TEST-SMOKE" orders from the staging database.

The smoke test orders in French. The English confirmation was checked locally (see "What changes"). To
see it on staging, place an order from an `/en` page.

## Step 10. Production

When staging passes:

1. Step 6.5: a second API key, `smtp prod`.
2. Step 7 with `infra/terraform/prod.tfvars` and `prod.secrets.env`. DNS, routing and the Scaleway domain are
   shared: nothing to redo.
3. Step 8 with `prod` in place of `staging`.
4. Test with the first real payment (`PROJECT-STATUS.md`, section 5.5). The team notification has no
   `[staging]` tag in production.

## Adding an address later

Neither service charges per address. Cloudflare allows 200 routing rules per domain and 200 destination
inboxes per account ([Limits](https://developers.cloudflare.com/email-service/platform/limits/)). Scaleway
counts emails sent, not addresses: once `picaron.fr` is verified, any address of the domain can send.

To add, for example, `presse@picaron.fr`:

1. **Receive** (Cloudflare): **Email Routing** → **Destination Addresses**: add the inbox if it is new, and
   verify it from the email Cloudflare sends. Then `picaron.fr` → **Routing Rules** → **Create routing rule**:
   pattern `presse`, **Action** "Send to an email", the inbox, **Save**. No DNS change: the MX, SPF and DKIM
   records cover the whole domain.
2. **Send** from it (only if the shop should use it): set `email_from` in `<workspace>.tfvars`, then step 8.
   Nothing to do at Scaleway.
3. **Test**: write to it from a personal mailbox.

Notes:

- A **catch-all rule** (**Routing Rules** → **Catch-all rule**) forwards every address without a rule of its
  own. Mistyped addresses still arrive, and so does more spam.
- Plus addresses work: `commandes+anything@picaron.fr` follows the `commandes` rule.
- Email Routing only forwards: there is no mailbox to read at Cloudflare. A reply from the destination inbox
  shows that inbox's address, not the `picaron.fr` one. Sending as `commandes@picaron.fr` from Gmail ("Send
  mail as" through `smtp.tem.scaleway.com`) is covered by neither service's documentation and has not been
  tried.

## If something goes wrong

| Symptom | Likely cause |
|---|---|
| `/health` or every call answers 500 after apply | `team_notify_email` empty, or another missing setting: Scaleway function logs |
| Payment succeeds, no email, Stripe shows webhook 500 | SMTP refused: wrong Project ID or secret key, or domain not verified yet |
| Email arrives in spam | DKIM or SPF not valid yet: step 5 |
| Reply to the confirmation bounces | No routing rule for `commandes` (step 2) |
| Emails stop after disabling Email Routing | Its SPF record was deleted with it: recreate it (step 4) |

To go back to the previous behaviour: `email_transport = "emailjs"` and the `emailjs_*` values, then plan
and apply.
