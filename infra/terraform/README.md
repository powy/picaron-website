# Terraform — infrastructure Scaleway (staging + prod)

Gère, **par environnement** (`staging`, `prod`) :
- l'instance Scaleway Serverless SQL Database (`picaron-commandes-<env>`) ;
- le namespace + la fonction serverless `api` (tâches 5 à 7 : create-order,
  payment intent, webhook Stripe), dont le code est `functions/api/handler.ts`
  → `lib/server/` (le même code que les routes `/api` utilisées en local) ;
- la fonction serverless `admin`, l'API du back-office
  (`functions/admin/handler.ts` → `lib/server/admin/`), voir « Back-office »
  plus bas.

Contexte : `shop update plan/02bis-scaleway-terraform-local-test.md` et
`shop update plan/12-environnements-et-mode-test.md`.

## Volontairement hors de Terraform

L'IAM Application et l'API key utilisées pour se connecter à la base sont
créées **manuellement** dans la console Scaleway, pas par Terraform : ça
évite que la clé soit *générée* dans l'état Terraform. La chaîne de connexion
qui en résulte est ensuite passée à la fonction via `TF_VAR_database_url`
(elle apparaît donc dans l'état, comme les autres secrets : le `.tfstate`
doit rester privé, il est ignoré par git).

## 1. Validation locale (aucun compte Scaleway requis)

```bash
terraform init
terraform fmt -check
terraform validate
```

## 2. Déployer un environnement (compte Scaleway requis)

Pré-requis : identifiants Scaleway dans l'environnement.

```bash
export SCW_ACCESS_KEY=... SCW_SECRET_KEY=... SCW_DEFAULT_PROJECT_ID=... SCW_DEFAULT_REGION=fr-par
```

Une fois par environnement :

```bash
cp staging.tfvars.example staging.tfvars      # puis adapter (git-ignoré)
terraform workspace new staging               # un état séparé par environnement
```

Déploiement (staging ; remplacer par `prod` pour la production), depuis la
racine du dépôt :

```bash
# 1. Construire le bundle de la fonction. Obligatoire à chaque déploiement :
#    sans ce bundle à jour, `plan` ne voit aucun changement de code.
npm run build:functions

# 2. Choisir l'environnement (une fois, puis il reste sélectionné)
npm run tf -- workspace select staging

# 3. Vérifier puis appliquer
npm run tf -- plan -out=staging.tfplan
npm run tf -- apply staging.tfplan
```

`npm run tf` (`scripts/terraform.mjs`) ajoute `-var-file=<workspace>.tfvars`
à `plan` et `apply`, et charge les secrets sans les écrire sur disque :
`STRIPE_SECRET_KEY` de `.env.local` (clé `sk_test_` hors prod) et
`<workspace>.secrets.env` (git-ignoré, une ligne `TF_VAR_...=...` par secret :
`TF_VAR_database_url`, `TF_VAR_stripe_webhook_secret`, SMTP, et pour la prod
`TF_VAR_stripe_secret_key` en `sk_live_`).

Mise à jour d'un provider (fichier `.terraform.lock.hcl` modifié par une PR) :
`npm run tf -- init` installe la version verrouillée. `init -upgrade` ignore
le verrou et prend la dernière version : à réserver à une mise à jour
volontaire, en committant le fichier de verrou.

Garde-fous :
- `terraform apply` refuse de continuer si le workspace ne correspond pas à
  `environment` du fichier tfvars (précondition dans `functions.tf`).
- L'application elle-même refuse de démarrer avec une clé `sk_live_` hors
  production, une clé `sk_test_` en production, ou le paiement simulé en
  production (`lib/server/config.ts`).

### Premier déploiement d'un environnement (ordre des étapes)

1. `terraform apply` → crée la base et la fonction (la fonction répondra 500
   tant que `DATABASE_URL` / les clés Stripe ne sont pas fournies).
2. Console Scaleway : créer l'IAM Application + API key pour la base ;
   construire la chaîne de connexion avec `terraform output database_endpoint`.
3. Appliquer le schéma : depuis la racine du dépôt,
   `DATABASE_URL='postgres://...' npm run db:setup`.
4. Stripe (mode **test** pour staging, **live** pour prod) : Developers →
   Webhooks → Add endpoint → URL = `terraform output stripe_webhook_url`,
   événements `payment_intent.succeeded` et `payment_intent.payment_failed`.
   Récupérer le `whsec_...`.
5. Renseigner `TF_VAR_database_url` et `TF_VAR_stripe_webhook_secret` dans
   `<workspace>.secrets.env`, puis relancer `plan` et `apply`.
6. Cloudflare Pages : un **projet par environnement** (`picaron-staging` sur
   `staging.picaron.fr`, `picaron-prod` sur `picaron.fr` au go-live), chacun
   avec ses propres variables (modèles : `.env.staging.example`,
   `.env.production.example`). Définir `NEXT_PUBLIC_API_BASE_URL` =
   `terraform output api_url`, `NEXT_PUBLIC_APP_ENV` (`staging` /
   `production`), `NEXT_PUBLIC_RELAY_PICKER=mondialrelay`,
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (`pk_test_` / `pk_live_`), puis
   redéployer.
7. Vérifier : `curl $(terraform output -raw api_url)/health` →
   `{"appEnv":"staging","paymentProvider":"stripe"}`.

## Back-office (fonction `admin`)

Mise en ligne complète (Pages, Access, Terraform), pas à pas :
[`docs/backoffice-deployment.md`](../../docs/backoffice-deployment.md).

Chaque requête doit porter un jeton Cloudflare Access valide. Réglages, dans
`<workspace>.tfvars` (aucun n'est secret) :

```hcl
admin_access_team_domain = "<equipe>.cloudflareaccess.com"
admin_access_audience    = "<tag AUD de l'application Access>"
admin_allowed_origin     = "https://admin-staging.picaron.fr" # prod : https://admin.picaron.fr
```

Créer **une application Access par environnement** : l'équipe et ses clés étant
communes, seul le tag AUD empêche un jeton de staging d'ouvrir la production.

Tant qu'ils sont vides, la fonction répond 500 à tout. La seule valeur secrète
est `TF_VAR_database_url`, la même que pour `api`.

Étiquettes Mondial Relay (désactivées par défaut) : voir « Mondial Relay labels » dans
[`docs/backoffice-deployment.md`](../../docs/backoffice-deployment.md). La clé privée
(`TF_VAR_mondial_relay_private_key`) est un secret de la fonction `admin` seule.

Avant le premier appel, appliquer le schéma à la base (`npm run db:setup`) :
le back-office lit de nouvelles colonnes et la table `historique_commandes`.

En local, sans Cloudflare : ajouter `ADMIN_AUTH=mock` à `.env.local` (refusé
hors `APP_ENV=local`), puis `npm run admin:api` →
http://127.0.0.1:3002/admin/orders. Avec les écrans : `npm run dev:admin` →
http://127.0.0.1:3003.

## Fichiers

- `versions.tf` — versions de Terraform et des providers (`scaleway`, `archive`)
- `main.tf` — configuration du provider (identifiants via variables d'env)
- `variables.tf` — environnement, URLs, SMTP, secrets (`TF_VAR_...`)
- `database.tf` — `scaleway_sdb_sql_database` par environnement
- `functions.tf` — namespace + fonction `api` (bundle `functions/dist/api/handler.js`)
- `admin.tf` — fonction `admin` (bundle `functions/dist/admin/handler.js`)
- `outputs.tf` — endpoint de la base, URL de l'API et de l'API admin, URL du
  webhook Stripe
- `staging.tfvars.example`, `prod.tfvars.example` — valeurs non secrètes
