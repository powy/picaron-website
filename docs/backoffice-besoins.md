# Back-office commandes — analyse du besoin

Statut : **analyse**, rien n'est décidé ni développé. Rédigé le 2026-11-10.

Ce document décrit le besoin, ce qui existe déjà, les contraintes techniques
repérées, puis la liste des décisions à prendre avant de coder.

---

## 1. Le besoin en une phrase

Les associés de Picaron doivent pouvoir voir toutes les commandes de la boutique
v3, les filtrer, les trier, en suivre l'état, et éditer l'étiquette d'expédition
Mondial Relay (plus tard Colissimo), depuis leur propre PC.

## 2. Ce qui existe déjà

- **Base de données** : une base Scaleway Serverless SQL (Postgres) par
  environnement, `picaron-commandes-staging` et `picaron-commandes-prod`.
  Connexion par identifiants IAM (ID d'application + clé API), pas par un
  couple utilisateur / mot de passe classique.
- **Table `commandes`** (`scripts/db/schema.sql`) :
  - statut : `pending`, `paid`, `failed`, `shipped`, `cancelled` ;
  - produits (JSON), montant total, frais de port ;
  - client : email, téléphone, langue ;
  - adresse de facturation ;
  - mode de livraison : `mondial_relay` (point relais : id, nom, adresse) ou
    `colissimo` (adresse de livraison complète) ;
  - identifiant Stripe, date d'envoi de l'email de confirmation, dates de
    création et de mise à jour.
- **Table `evenements_paiement`** : journal des événements Stripe déjà traités.
- **API** (fonction Scaleway, `lib/server/http/router.ts`) : création de
  commande, lecture d'une commande par son `public_id`, paiement, webhook
  Stripe. Il n'existe **aucune route d'administration** et aucune
  authentification d'utilisateur.
- **Emails** : confirmation au client et notification à l'équipe au paiement.
  Pas d'email « votre colis est parti ».
- **Mondial Relay** : seul le widget de choix du point relais est branché,
  avec le code enseigne de test `BDTEST`. Le vrai code du contrat Picaron
  manque encore. Aucune création d'étiquette n'existe.
- **Stripe** : le tableau de bord Stripe liste déjà les paiements et permet
  les remboursements. Il ne montre ni la livraison ni les étiquettes.

Le schéma mentionne déjà une « tâche 10 (back-office) » de l'ancien plan
boutique : ses colonnes ont été prévues pour ça, mais rien n'a été fait.

## 3. Besoins fonctionnels

### 3.1 Liste des commandes

- Afficher toutes les commandes : numéro, date, client, produits, montant,
  mode de livraison, statut, état de l'étiquette.
- **Filtrer** par :
  - statut ; par défaut, ne montrer que `paid` (les `pending` sont surtout des
    paniers abandonnés au moment du paiement) ;
  - mode de livraison ;
  - période ;
  - produit (jeu, nouvelle) ;
  - commandes « à expédier » (payées, sans étiquette ou pas encore expédiées).
- **Trier** par date, montant, statut, nom du client.
- **Rechercher** par nom, email, numéro de commande, numéro de suivi.
- Pagination ou défilement, et un compteur par statut.

### 3.2 Détail d'une commande

- Tout le contenu de la commande, avec un lien vers le paiement dans Stripe.
- Historique : création, paiement, étiquette, expédition, annulation.
- Notes internes, si on le décide (voir U7).

### 3.3 Actions sur une commande

- Changer le statut : `paid` → `shipped`, ou → `cancelled`.
- Corriger une erreur de saisie (téléphone, adresse) avant d'éditer
  l'étiquette, si on le décide (voir U6).
- **Éditer l'étiquette Mondial Relay** :
  1. saisir ou confirmer le poids (et le nombre de colis si plusieurs jeux) ;
  2. appeler l'API Mondial Relay, qui renvoie un numéro d'expédition et
     l'étiquette déjà mise en forme (PDF) ;
  3. enregistrer le numéro et le lien de l'étiquette sur la commande ;
  4. ouvrir ou télécharger le PDF pour l'imprimer ;
  5. pouvoir réimprimer plus tard sans recréer d'expédition.
- Éditer les étiquettes de plusieurs commandes à la fois, si on le décide
  (voir U4).
- Plus tard : la même chose pour Colissimo (web service Colissimo, avec
  un contrat Colissimo).

### 3.4 Exports (à décider)

- Export CSV des commandes filtrées, pour la comptabilité ou un tableur.

## 4. Besoins non fonctionnels

- **Utilisateurs** : quelques associés seulement, sur des PC Windows, peut-être
  aussi Mac (à confirmer).
- **Données personnelles** : nom, adresse, email, téléphone des clients.
  L'accès doit être limité aux associés et relève du RGPD (qui accède, d'où,
  traçabilité, perte d'un PC).
- **Simplicité d'installation** : les associés ne sont pas développeurs.
  Pas de Node, Git ou Terraform à installer si possible.
- **Mises à jour** : quand l'outil change, chaque associé doit recevoir la
  nouvelle version sans manipulation compliquée.
- **Deux environnements** : on doit pouvoir pointer sur staging pour tester
  sans toucher aux vraies commandes.
- **Coût** : rester dans les offres gratuites ou quasi gratuites, comme le
  reste de v3.

## 5. Analyse technique

### 5.1 Connexion directe à la base depuis les PC (l'idée de départ)

Le back-office tourne sur le PC et parle directement à la base Serverless SQL.

Ce qui fonctionne :
- la base est joignable depuis Internet, sans réseau privé ;
- n'importe quel client Postgres peut s'y connecter avec un ID d'application
  IAM et sa clé API.

Les problèmes :
- **Il faut un secret sur chaque PC.** Chaque associé aurait une clé IAM qui
  donne accès à toute la base, donc à toutes les données clients. Si un PC est
  perdu ou compromis, il faut révoquer la clé à la main.
- **Restriction par IP** : Scaleway annonce qu'on peut limiter Serverless SQL à
  des plages d'IP via des conditions de politique IAM (`request.ip`,
  `inIpRange(...)`). Mais :
  - les box des particuliers ont souvent une **IP qui change** (selon le
    fournisseur), ce qui bloquerait les associés sans prévenir ;
  - un associé en déplacement ou en 4G aura une autre IP ;
  - d'après la doc Scaleway sur les conteneurs, les clés d'un compte
    **Owner** ignorent les restrictions IP. Il faudrait donc des applications
    IAM dédiées, jamais la clé du propriétaire.
  - **Non vérifié** : que ces conditions IP s'appliquent bien aux connexions
    Postgres de Serverless SQL, et avec quelle syntaxe exacte. La page de doc
    Scaleway n'était pas lisible au moment de l'analyse. À tester sur staging.
- **Droits trop larges** : la base ne connaît pas « l'associé A » ou « le
  B ». Les droits sont posés par IAM sur toute la base (lecture seule ou
  lecture-écriture, noms exacts des droits à confirmer). Pas de droits par
  action ni de journal de qui a fait quoi, sauf à le coder dans l'outil.
- **Le secret Mondial Relay** devrait aussi être sur chaque PC pour créer les
  étiquettes.
- **Évolutions du schéma** : si un associé garde une vieille version de l'outil
  après un changement de la table, l'outil casse ou écrit mal.
- **Réveil de la base** : Serverless SQL s'endort quand elle ne sert pas, d'où
  quelques secondes d'attente à la première requête. C'est acceptable.

### 5.2 Variante : API d'administration sur la fonction existante

Le back-office (local ou hébergé) ne parle qu'à l'API Scaleway, avec de
nouvelles routes `/admin/...` protégées. Seule la fonction détient les secrets
de la base et de Mondial Relay.

- Aucun secret de base sur les PC, juste un identifiant par associé.
- Pas de problème d'IP : l'API est déjà publique.
- Droits et journal par associé faisables dans le code.
- Le code de lecture des commandes et la configuration existent déjà dans
  `lib/server`.
- À construire : l'authentification des associés (A3), les routes admin et
  leurs tests.

### 5.3 Variante : back-office hébergé, protégé par Cloudflare Access

Le back-office est une page web sur Cloudflare, par exemple
`admin.picaron.fr`, devant laquelle Cloudflare Access demande une connexion
(code reçu par email, ou compte Google). Il appelle l'API admin du 5.2.

- Rien à installer : un navigateur suffit, sur PC, Mac ou téléphone.
- Toujours à jour, une seule version.
- Cloudflare Access est gratuit jusqu'à 50 utilisateurs (à confirmer au moment
  de le configurer).
- Dépend du passage du domaine sur Cloudflare, déjà prévu dans la bascule v3.
- Il faut quand même vérifier côté API que l'appel vient bien de Cloudflare
  Access (jeton signé), sinon l'API admin reste ouverte à qui la trouve.

### 5.4 Comparaison rapide

| | 5.1 Local + base directe | 5.2 Local + API admin | 5.3 Hébergé + API admin |
|---|---|---|---|
| Secret de base sur les PC | Oui | Non | Non |
| Problème d'IP | Oui | Non | Non |
| Installation chez les associés | Lourde | Moyenne | Aucune |
| Mises à jour | Manuelles | Manuelles | Automatiques |
| Journal par associé | Difficile | Oui | Oui |
| Travail de développement | Plus faible au départ | Moyen | Moyen, plus la config Access |

**Avis préliminaire** : 5.3, ou 5.2 si vous tenez à une application locale.
La connexion directe (5.1) marche techniquement, mais met une clé d'accès à
toutes les données clients sur chaque PC et dépend d'IP qui changent.

### 5.5 Mondial Relay : création d'étiquettes

- Deux interfaces existent :
  - l'ancien web service SOAP (`WSI2_CreationEtiquette`), avec code enseigne
    et clé privée ;
  - la nouvelle API REST « Connect » (`/api/shipment`), qui a un bac à sable.
  - Laquelle utiliser dépend de ce que donne le contrat Picaron (T1).
- La réponse contient le numéro d'expédition et une étiquette déjà mise en
  forme. Mondial Relay interdit de la modifier ou de la redimensionner.
- Données nécessaires en plus de la commande : poids du colis (et
  éventuellement dimensions), nombre de colis, adresse de l'expéditeur
  Picaron, format d'impression.
- Le **vrai code enseigne** du contrat est indispensable ; `BDTEST` ne sert
  qu'au test.
- Créer une étiquette crée une expédition facturable : il faut éviter les
  doubles clics et les créations en double.

### 5.6 Changements de base prévisibles

À ajouter à `schema.sql`, toujours en `ALTER ... IF NOT EXISTS` :

- numéro d'expédition, transporteur, lien ou contenu de l'étiquette, date de
  création de l'étiquette ;
- poids et nombre de colis ;
- date d'expédition, éventuellement date de livraison ;
- qui a fait l'action (si journal) : une table `historique_commandes`
  (commande, associé, action, date, détails) ;
- notes internes (si retenu) ;
- des index sur `statut` et `date_creation` pour les filtres.

---

## 6. Décisions à prendre

### Architecture et sécurité

- **A1. Local ou hébergé ?** Voir le 5.4. C'est la décision qui conditionne
  presque tout le reste.
- **A2. Connexion directe à la base ou API admin ?** Si connexion directe :
  accepter une clé IAM par PC, ou une clé commune ? Restreindre par IP
  (associés avec IP fixe ?) ou pas ?
- **A3. Comment les associés se connectent-ils ?** Code par email via
  Cloudflare Access, compte Google, mot de passe par associé, ou une clé
  d'accès par PC ?
- **A4. Journal des actions** : faut-il savoir quel associé a fait quoi ?
- **A5. Forme de l'outil s'il est local** : page web lancée par un petit
  programme, application de bureau, ou script ? Et comment le distribuer et
  le mettre à jour ?
- **A6. Où vit le code ?** Dans `picaron-website` (réutilise le code commun
  et la CI) ou dans un dépôt séparé ?
- **A7. Staging et production** : un sélecteur dans l'outil, ou deux
  installations ou adresses séparées ?
- **A8. Données personnelles** : durée de conservation des commandes, et
  mention de cet accès dans la politique de confidentialité.

### Usage et périmètre

- **U1. Qui utilise l'outil ?** Combien d'associés, sur quels systèmes
  (Windows, Mac, téléphone) ?
- **U2. Tout le monde a-t-il les mêmes droits ?** Ou certains seulement
  consultent, et d'autres éditent les étiquettes ou annulent ?
- **U3. Quels statuts ?** Les cinq actuels suffisent-ils, ou faut-il
  « étiquette créée », « livré », « remboursé » ? Qui passe une commande en
  « expédiée », et quand : à la création de l'étiquette ou au dépôt du colis ?
- **U4. Étiquettes une par une, ou par lot** (toutes les commandes du jour) ?
- **U5. Email au client à l'expédition**, avec le numéro de suivi ? En
  français et en anglais selon la langue de la commande.
- **U6. Peut-on modifier une commande ?** L'adresse, le point relais, le
  téléphone ? Ou seulement le statut ?
- **U7. Notes internes** sur les commandes : oui ou non ?
- **U8. Remboursements** : seulement dans Stripe (le plus simple), ou depuis
  le back-office ?
- **U9. Exports CSV** : utiles ? Avec quelles colonnes ?
- **U10. Faut-il voir les commandes de v2** (mini-boutique Stripe) dans cet
  outil ? Probablement non, elles ne sont pas dans cette base.

### Transporteurs

- **T1. Contrat Mondial Relay** : quel code enseigne, quels identifiants
  d'API, quelle interface (SOAP ou REST Connect), quelle offre (point relais
  seulement, ou aussi domicile) ?
- **T2. Transporteur point relais** : *décidé le 2026-11-10*, c'est Mondial
  Relay (pas Relais Colis, qui est un autre transporteur).
- **T3. Paramètres des colis** : poids d'un jeu emballé, d'une nouvelle,
  plusieurs jeux dans un colis ou un colis par jeu ? Le calcul des frais de
  port (`lib/shipping.ts`) compte aujourd'hui un forfait par jeu, avec des
  montants provisoires.
- **T4. Impression** : quelle imprimante chez chaque associé (A4 ordinaire ou
  imprimante d'étiquettes 10×15) ? Cela fixe le format demandé à l'API.
- **T5. Adresse d'expédition** : une seule adresse Picaron, ou une par associé
  si plusieurs personnes expédient ?
- **T6. Colissimo** : quand, quel contrat, et le web service Colissimo
  (identifiants du contrat requis) ?


---

## 7. Points à vérifier avant de choisir

1. Sur staging : une condition IAM IP s'applique-t-elle bien à une connexion
   Postgres Serverless SQL ? Quelle syntaxe ? Une clé Owner l'ignore-t-elle ?
2. Les noms exacts des droits IAM Serverless SQL (lecture seule, lecture
   écriture des données) pour une clé limitée.
3. Les IP des associés sont-elles fixes ? Cela dépend de leur fournisseur.
4. Ce que donne le contrat Mondial Relay : identifiants d'API, interface,
   formats d'étiquette.
5. Le prix et les limites actuels de Cloudflare Access (offre gratuite).

## 8. Prochaines étapes proposées

1. Répondre aux décisions A1 à A3, U1, U2 et T1 : elles fixent l'architecture.
2. Faire les vérifications du point 7 sur staging.
3. Écrire la conception (schéma, routes, écrans), puis découper en PR :
   - liste et détail en lecture seule ;
   - statuts et historique ;
   - étiquettes Mondial Relay ;
   - Colissimo plus tard.

## Sources consultées

- Scaleway, Serverless SQL Database (page produit) :
  <https://www.scaleway.com/en/serverless-sql-database/>
- Scaleway, conditions de requête IAM :
  <https://www.scaleway.com/en/docs/iam/reference-content/understanding-request-level-conditions/>
- Scaleway, sécuriser un conteneur (clés Owner et restrictions IP) :
  <https://www.scaleway.com/en/docs/serverless-containers/how-to/secure-a-container/>
- Scaleway, erreurs de connexion Serverless SQL :
  <https://www.scaleway.com/en/docs/serverless/sql-databases/troubleshooting/connection-errors>
- Mondial Relay, documentation web service :
  <https://storage.mondialrelay.fr/web-service-solution-v514-EN.pdf>
- Mondial Relay, web service dual carrier (API Connect) :
  <https://storage.mondialrelay.fr/web-service-dual-carrier-v-271.pdf>
