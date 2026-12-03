'use client';

// The v2 shop (NEXT_PUBLIC_SHOP_MODE=legacy, see lib/shop-mode.ts): each button
// opens a Stripe Payment Link, and Stripe takes the address and the payment.
// The v3 shop with its own cart is CartShop.tsx.

import { useState, useEffect, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import FranceOnlyNotice from '@/components/checkout/FranceOnlyNotice';
import { isChristmasNoticeVisible } from '@/lib/christmas-notice';
import { PRODUCTS, formatPriceCents } from '@/lib/products';

// Stripe Payment Links (live), the same as on v2.
const PAYMENT_LINKS = {
  game: 'https://buy.stripe.com/dRmdR8fVY9T31pw45W67S01',
  novel: 'https://buy.stripe.com/6oUfZgh028OZ0ls45W67S02',
  gameAndNovel: 'https://buy.stripe.com/eVqdR84dg2qB0ls6e467S04',
} as const;

export default function LegacyShop({ locale }: { locale: string }) {
  const t = useTranslations('cart');
  // Server snapshot is false: the static HTML must not depend on the build date.
  const showChristmasNotice = useSyncExternalStore(
    () => () => {},
    () => isChristmasNoticeVisible(new Date()),
    () => false
  );
  const christmasNotice = showChristmasNotice && (
    <p className="text-base font-semibold text-pirate-red text-center" data-testid="christmas-notice">
      {t('shippingMethod.christmasNotice')}
    </p>
  );

  // State pour gérer l'image agrandie dans le lightbox
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  // Gérer la fermeture du lightbox avec la touche Escape
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && zoomedImage) {
        setZoomedImage(null);
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [zoomedImage]);

  const legalLinks = (
    <div className="text-sm text-ink stack-y-1">
      <p>
        En commandant, vous acceptez nos{' '}
        <a href={`/${locale}/cgv`} className="text-pirate-red hover:underline">
          Conditions Générales de Vente
        </a>
        {' '}et notre{' '}
        <a href={`/${locale}/politique-confidentialite`} className="text-pirate-red hover:underline">
          Politique de Confidentialité
        </a>
      </p>
    </div>
  );

  return (
    <div className="mt-8">
      <div className="max-w-6xl mx-auto px-4 py-8">
        <div id="boucaniers" className="flex flex-col md:flex-row gap-8 scroll-mt-24">
          {/* Galerie d'images - Deuxième sur mobile, gauche sur desktop */}
          <div className="order-2 md:order-1 md:w-1/2 stack-y-4">
            {/* Boîte du jeu */}
            <div className="relative cursor-pointer hover:opacity-90 transition-opacity">
              <Image
                src={PRODUCTS.boucaniers.image}
                alt="Boîte du jeu Boucaniers"
                width={1600}
                height={1323}
                className="w-full h-auto"
                onClick={() => setZoomedImage(PRODUCTS.boucaniers.image)}
              />
            </div>
            {/* Matériel du jeu */}
            <div className="relative cursor-pointer hover:opacity-90 transition-opacity">
              <Image
                src="/boutique/boucaniers-materiel.webp"
                alt="Matériel Boucaniers"
                width={1099}
                height={2256}
                className="w-full h-auto"
                onClick={() => setZoomedImage('/boutique/boucaniers-materiel.webp')}
              />
            </div>
          </div>

          {/* Wrapper info - contents sur mobile pour permettre le réordonnancement */}
          <div className="contents md:block md:w-1/2 md:stack-y-4">
            {/* Header (nom + commande) - Premier sur mobile */}
            <div className="order-1">
              <h1 className="text-3xl font-oldstyle text-pirate-red mb-2">Boucaniers</h1>

              {/* Stock status */}
              <div className="mb-3">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-base font-semibold bg-green-100 text-green-800">
                  Stocks limités
                </span>
              </div>

              <p className="text-2xl font-semibold text-ink mb-4">
                {formatPriceCents(PRODUCTS.boucaniers.priceCents, locale)}
              </p>

              {/* Boutons de commande */}
              <div className="stack-y-4 mb-6">
                <a href={PAYMENT_LINKS.game} className="btn-primary-full block text-center">
                  Commander le Jeu seul
                </a>

                <a href={PAYMENT_LINKS.gameAndNovel} className="btn-primary-full block text-center">
                  Commander le jeu et la nouvelle
                </a>

                <p className="text-sm text-gray-500 text-center">
                  Paiement sécurisé par Stripe
                </p>
                {christmasNotice}
                <FranceOnlyNotice />
              </div>
            </div>

            {/* Description - Troisième sur mobile */}
            <div className="order-3 stack-y-6">
              <p className="text-lg text-ink mb-4">
                Jeu de stratégie en simultané. Pour 2 à 5 joueurs à partir de 10 ans et des parties de 30 à 60 minutes.
              </p>

              <p className="text-lg text-ink mb-4">
                Embarquez dans une chasse au trésor en simultané ! Voguez dans un archipel changeant
                truffé de cannibales, de comptoirs corrompus et de mystères vaudous. Armez votre bateau,
                recrutez, pillez et commercez en prenant garde aux Compagnies des Indes.
                Le dénouement n&apos;est jamais certain et chaque tour donne le frisson !
              </p>
              <p>Livraison en France, prévue sous 7 jours indicatifs. Livraison à l&apos;international : Nous contacter directement.</p>

              {legalLinks}
            </div>
          </div>
        </div>

        {/* Deuxième produit - Armand */}
        <div id="armand" className="flex flex-col md:flex-row gap-8 mt-8 pt-8 border-t-2 border-parchment scroll-mt-24">
          {/* Galerie d'images - Armand - Deuxième sur mobile, gauche sur desktop */}
          <div className="order-2 md:order-1 md:w-1/2 stack-y-4">
            <div className="relative cursor-pointer hover:opacity-90 transition-opacity">
              <Image
                src="/assets/Nouvelle-illustrée.webp"
                alt="Armand ou Les Rêveurs du Nouveau Monde - Couverture"
                width={600}
                height={800}
                className="w-full h-auto"
                onClick={() => setZoomedImage('/assets/Nouvelle-illustrée.webp')}
              />
            </div>
            <div className="relative cursor-pointer hover:opacity-90 transition-opacity">
              <Image
                src="/assets/Nouvelle-illustrée-intérieur.webp"
                alt="Armand ou Les Rêveurs du Nouveau Monde - Intérieur"
                width={600}
                height={800}
                className="w-full h-auto"
                onClick={() => setZoomedImage('/assets/Nouvelle-illustrée-intérieur.webp')}
              />
              <p className="text-center text-sm text-gray-500 italic mt-2">
                Cliquer pour agrandir
              </p>
            </div>
          </div>

          {/* Wrapper info - contents sur mobile pour permettre le réordonnancement */}
          <div className="contents md:block md:w-1/2 md:stack-y-4">
            {/* Header (nom + commande) - Premier sur mobile */}
            <div className="order-1">
              <h2 className="text-3xl font-oldstyle text-pirate-red mb-2">Armand ou Les Rêveurs du Nouveau Monde</h2>

              {/* Stock status */}
              <div className="mb-3">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-base font-semibold bg-green-100 text-green-800">
                  En stock
                </span>
              </div>

              <p className="text-2xl font-semibold text-ink mb-4">
                {formatPriceCents(PRODUCTS.armand.priceCents, locale)}
              </p>

              <div className="stack-y-4 mb-6">
                <a href={PAYMENT_LINKS.gameAndNovel} className="btn-primary-full block text-center">
                  Commander le jeu et la nouvelle
                </a>

                <a href={PAYMENT_LINKS.novel} className="btn-primary-full block text-center">
                  Commander la nouvelle seule
                </a>

                <p className="text-sm text-gray-500 text-center">
                  Paiement sécurisé par Stripe
                </p>
                {christmasNotice}
              </div>
            </div>

            {/* Description - Troisième sur mobile */}
            <div className="order-3 prose max-w-none">
              <p className="text-ink text-lg leading-relaxed">
                <em>Armand ou Les Rêveurs du Nouveau Monde</em> se plonge dans la vie et les pensées des contemporains du siècle des Lumières, sentant les préludes des chamboulements de l&apos;Ancien Monde quand le Nouveau éclot déjà. Cette nouvelle illustrée introduit le jeu de société Boucaniers. Texte et illustrations par VINCENT TELLIER.
              </p>

              <p>Livraison en France, prévue sous 7 jours indicatifs. Livraison à l&apos;international : Nous contacter directement.</p>

              {legalLinks}
            </div>
          </div>
        </div>

      </div>

      {/* Lightbox Modal */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 transition-opacity duration-300"
          onClick={() => setZoomedImage(null)}
        >
          {/* Bouton fermer */}
          <button
            onClick={() => setZoomedImage(null)}
            className="absolute top-4 right-4 text-white hover:text-gray-300 transition-colors z-10"
            aria-label="Fermer"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-10 w-10"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          {/* Image agrandie */}
          <div
            className="relative max-w-7xl max-h-[90vh] w-auto h-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <Image
              src={zoomedImage}
              alt="Image agrandie"
              width={1200}
              height={1600}
              className="object-contain max-h-[90vh] w-auto h-auto"
            />
          </div>
        </div>
      )}
    </div>
  );
}
