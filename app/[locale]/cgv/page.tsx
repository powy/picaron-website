import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'cgv', '/cgv')
}

export default function CGV() {
  return (
    <div className="mt-8">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <h1 className="title-page">Conditions Générales de Vente</h1>

        <div className="prose prose-lg max-w-none text-ink stack-y-8">
          <section>
            <h2 className="heading-section-on-light">1. Identification du vendeur</h2>
            <p>Le site https://picaron.fr/ est exploité par :</p>
            <p className="ml-4">
              Picaron SARL<br />
              Siège social : 15 rue Georges Pitard, 75015 Paris<br />
              Société à responsabilité limitée au capital de 6 000 €<br />
              Immatriculée au RCS Paris sous le numéro 940441843<br />
              Formulaire de contact :{' '}
              <a href="https://picaron.fr/fr/contact" className="text-pirate-red underline">
                https://picaron.fr/fr/contact
              </a>
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">2. Objet</h2>
            <p>
              Les présentes Conditions Générales de Vente définissent les droits et obligations de Picaron SARL
              et des clients particuliers dans le cadre de la vente en ligne du jeu de société BOUCANIERS.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">3. Champ d&apos;application</h2>
            <p>
              Les présentes CGV s&apos;appliquent aux ventes réalisées auprès de consommateurs particuliers, à
              destination de la France métropolitaine (Corse comprise), de Monaco et des autres pays de l&apos;Union
              européenne, dans les conditions de l&apos;article 8. Pour toute autre destination, le client est invité à
              nous contacter via le formulaire de contact avant de commander.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">4. Produits</h2>
            <p>
              Le produit proposé à la vente est un jeu de société. Les caractéristiques essentielles
              (contenu, dimensions, composition, âge recommandé, etc.) sont indiquées sur le site.
              Les photographies et descriptions sont présentées à titre indicatif et n&apos;ont pas de valeur contractuelle.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">5. Prix</h2>
            <p>
              Les prix sont indiqués en euros (€), toutes taxes comprises (TTC), hors frais de livraison.
              Les frais de livraison dépendent du mode de livraison choisi et de la destination ; ils sont
              précisés dans le panier, avant validation de la commande.
              Aucun droit de douane n&apos;est dû pour une livraison dans l&apos;Union européenne.
              Picaron SARL se réserve le droit de modifier ses prix à tout moment, mais le produit sera facturé
              sur la base du tarif en vigueur au moment de la commande.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">6. Commande</h2>
            <p>
              Toute commande implique l&apos;acceptation pleine et entière des présentes CGV.
              Le client reçoit un courriel de confirmation après validation de la commande.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">7. Paiement</h2>
            <p>
              Le paiement s&apos;effectue en ligne par carte bancaire via la plateforme sécurisée Stripe.
              La commande n&apos;est définitive qu&apos;après validation du paiement par Stripe.
            </p>
          </section>

          <section id="livraison" className="scroll-mt-24">
            <h2 className="heading-section-on-light">8. Livraison</h2>
            <p>La livraison est assurée, selon les modes de livraison proposés lors de la commande :</p>
            <ul className="list-disc ml-6">
              <li>
                en France métropolitaine (Corse comprise) et à Monaco : à domicile par Colissimo, ou en point relais
                Mondial Relay (points relais situés en France métropolitaine) ;
              </li>
              <li>
                dans les autres pays de l&apos;Union européenne, y compris les Açores et Madère : à domicile par
                Colissimo Europe.
              </li>
            </ul>
            <p className="mt-4">
              Ne sont pas desservis depuis le site, car situés hors de l&apos;Union européenne ou hors de son
              territoire douanier ou fiscal :
            </p>
            <ul className="list-disc ml-6">
              <li>
                l&apos;outre-mer français : Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Pierre-et-Miquelon,
                Saint-Barthélemy, Saint-Martin, Nouvelle-Calédonie, Polynésie française, Wallis-et-Futuna et Terres
                australes et antarctiques françaises ;
              </li>
              <li>Espagne : îles Canaries, Ceuta et Melilla ;</li>
              <li>Finlande : îles Åland ;</li>
              <li>Danemark : Groenland et îles Féroé ;</li>
              <li>Italie : Saint-Marin, le Vatican, Livigno et Campione d&apos;Italia ;</li>
              <li>Allemagne : Heligoland et Büsingen am Hochrhein ;</li>
              <li>Grèce : mont Athos ;</li>
              <li>Chypre : la partie nord de l&apos;île ;</li>
              <li>
                tous les pays hors Union européenne, notamment la Suisse, le Royaume-Uni, la Norvège, l&apos;Islande,
                Andorre et le Liechtenstein.
              </li>
            </ul>
            <p className="mt-4">
              Pour ces destinations, le client doit nous contacter via le{' '}
              <a href="https://picaron.fr/fr/contact" className="text-pirate-red underline">
                formulaire de contact
              </a>{' '}
              avant de commander. L&apos;adresse de livraison et l&apos;adresse de facturation doivent se trouver dans
              la zone du mode de livraison choisi.
            </p>
            <p className="mt-4">
              Lorsque le produit est indiqué comme étant en stock au moment de la commande, le délai indicatif
              de livraison est de 15 jours ouvrés à compter de la validation de la commande en France métropolitaine
              et à Monaco, et de 20 jours ouvrés vers les autres pays de l&apos;Union européenne.
            </p>
            <p className="mt-4">
              En cas de rupture temporaire de stock ou de difficulté logistique, le client sera informé dans les meilleurs délais.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">9. Réception et réclamations</h2>
            <p>Le client est invité à vérifier l&apos;état du colis à sa réception.</p>
            <p className="mt-4">
              Pour faciliter le traitement des dommages liés au transport, le client est encouragé à signaler
              tout dommage dans les 48 heures suivant la livraison et à fournir une photographie via le{' '}
              <a href="https://picaron.fr/fr/contact" className="text-pirate-red underline">
                formulaire de contact
              </a>.
            </p>
            <p className="mt-4">
              L&apos;absence de signalement dans ce délai n&apos;empêche pas l&apos;application des garanties légales,
              notamment la garantie légale de conformité et de vices cachés.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">10. Droit de rétractation</h2>
            <p>
              Conformément aux articles L.221-18 et suivants du Code de la consommation, le client dispose
              d&apos;un délai de 14 jours calendaires à compter de la réception du produit pour exercer son droit
              de rétractation, sans justification ni pénalité.
            </p>
            <p className="mt-4">
              Pour exercer ce droit, le client doit soumettre une demande via le formulaire de contact :{' '}
              <a href="https://picaron.fr/fr/contact" className="text-pirate-red underline">
                https://picaron.fr/fr/contact
              </a>
            </p>
            <p className="mt-4">
              Le produit doit être renvoyé à la charge du client, dans son état d&apos;origine et complet.
              Picaron SARL se réserve le droit de différer le remboursement jusqu&apos;à réception et vérification du produit retourné.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">11. Garantie légale</h2>
            <p>
              Les produits vendus bénéficient des garanties légales prévues par les articles L.217-3 à L.217-20
              du Code de la consommation (garantie de conformité) et des articles 1641 à 1649 du Code civil
              (garantie des vices cachés).
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">12. Responsabilité</h2>
            <p>
              Picaron SARL ne saurait être tenue responsable des dommages indirects.
              Sa responsabilité est limitée au montant de la commande.
              Cette clause est rédigée conformément aux prescriptions légales afin d&apos;éviter toute interprétation
              abusive ou non conforme.
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">13. Données personnelles</h2>
            <p>
              Les données collectées lors d&apos;une commande sont utilisées uniquement pour son traitement
              et la gestion du service client.
            </p>
            <p className="mt-4">
              Les paiements sont traités exclusivement via Stripe, qui agit en tant que prestataire indépendant.
              Picaron SARL ne conserve aucune donnée de paiement.
            </p>
            <p className="mt-4">
              Les droits d&apos;accès, de rectification, de suppression et d&apos;opposition peuvent être exercés via le formulaire :{' '}
              <a href="https://picaron.fr/fr/contact" className="text-pirate-red underline">
                https://picaron.fr/fr/contact
              </a>
            </p>
          </section>

          <section>
            <h2 className="heading-section-on-light">14. Médiation et litiges</h2>
            <p>
              En cas de litige, le client est invité à contacter Picaron SARL via le{' '}
              <a href="https://picaron.fr/fr/contact" className="text-pirate-red underline">
                formulaire de contact
              </a>{' '}
              afin de rechercher une solution amiable.
            </p>
            <p className="mt-4">
              Conformément aux articles L.612-1 et suivants du Code de la consommation, le client pourra
              recourir gratuitement à un médiateur de la consommation.
              Les coordonnées du médiateur seront ajoutées dès désignation par Picaron SARL.
            </p>
            <p className="mt-4">
              Les présentes CGV sont soumises au droit français. Le client qui réside dans un autre pays de
              l&apos;Union européenne conserve la protection que lui accordent les dispositions impératives de la loi
              de son pays de résidence.
            </p>
            <p className="mt-4">
              À défaut de solution amiable, le litige est porté devant les tribunaux compétents : le client
              consommateur peut saisir les tribunaux de son lieu de résidence ou ceux du siège de Picaron SARL, et ne
              peut être assigné que devant les tribunaux de son lieu de résidence.
            </p>
          </section>

          <p className="legal-update-note">
            Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}
          </p>
        </div>
      </div>
    </div>
  );
}
