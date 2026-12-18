'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { useCart } from '@/lib/cart-context';
import { PRODUCTS, ProductId, formatPriceCents } from '@/lib/products';
import CartPreview from '@/components/cart/CartPreview';
import CartPreviewBar from '@/components/cart/CartPreviewBar';
import FranceOnlyNotice from '@/components/checkout/FranceOnlyNotice';
import ProductShortcuts from '@/components/shop/ProductShortcuts';

const ADDED_FEEDBACK_MS = 1500;

// Each "add" button puts one or more products in the cart, like the v2 shop's
// "game only" / "game and novel" / "novel only" buttons.
const ADD_BUTTONS = {
  game: { products: ['boucaniers'], label: 'addGame' },
  gameAndNovel: { products: ['boucaniers', 'armand'], label: 'addGameAndNovel' },
  novel: { products: ['armand'], label: 'addNovel' },
} as const satisfies Record<string, { products: readonly ProductId[]; label: string }>;
type AddButton = keyof typeof ADD_BUTTONS;

export default function CartShop() {
  const params = useParams();
  const locale = params.locale as string;
  const t = useTranslations('cart');
  const tPreview = useTranslations('cart.preview');
  const { addItem } = useCart();

  // Brief "added" feedback on the button and in the cart preview, instead of
  // a popup that would cover the product sheet.
  const [justAdded, setJustAdded] = useState<AddButton | null>(null);
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleAdd = (button: AddButton) => {
    for (const productId of ADD_BUTTONS[button].products) addItem(productId, 1);
    setJustAdded(button);
    if (addedTimer.current) clearTimeout(addedTimer.current);
    addedTimer.current = setTimeout(() => setJustAdded(null), ADDED_FEEDBACK_MS);
  };
  useEffect(() => () => {
    if (addedTimer.current) clearTimeout(addedTimer.current);
  }, []);
  const renderAddButton = (button: AddButton) => (
    <button
      key={button}
      onClick={() => handleAdd(button)}
      className="btn-primary-full"
      aria-live="polite"
    >
      {justAdded === button ? `✓ ${tPreview('added')}` : t(ADD_BUTTONS[button].label)}
    </button>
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

  return (
    <div className="mt-8">
      {/* Products on the left, cart preview on the right (desktop). Below lg the
          preview becomes a bottom bar (CartPreviewBar). */}
      <div className="max-w-7xl mx-auto px-4 py-8 lg:grid lg:grid-cols-[1fr_22rem] lg:gap-10 lg:items-start">
      <div className="min-w-0">
        <div className="lg:hidden mb-8">
          <ProductShortcuts locale={locale} compact />
        </div>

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

              {/* Boutons d'ajout au panier */}
              <div className="stack-y-4 mb-6">
                {renderAddButton('game')}
                {renderAddButton('gameAndNovel')}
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
              <p>Livraison en France : préparation de la commande prévue sous 7 jours (délai indicatif), puis acheminement par le transporteur. Livraison à l'international : Nous contacter directement.</p>

              {/* Liens vers les pages légales */}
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
              <p className="text-center text-sm text-ink italic mt-2">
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
                {renderAddButton('gameAndNovel')}
                {renderAddButton('novel')}
              </div>
            </div>

            {/* Description - Troisième sur mobile */}
            <div className="order-3 prose max-w-none">
              <p className="text-ink text-lg leading-relaxed">
                <em>Armand ou Les Rêveurs du Nouveau Monde</em> se plonge dans la vie et les pensées des contemporains du siècle des Lumières, sentant les préludes des chamboulements de l&apos;Ancien Monde quand le Nouveau éclot déjà. Cette nouvelle illustrée introduit le jeu de société Boucaniers. Texte et illustrations par VINCENT TELLIER.
              </p>

               <p>Livraison en France : préparation de la commande prévue sous 7 jours (délai indicatif), puis acheminement par le transporteur. Livraison à l'international : Nous contacter directement.</p>

              {/* Liens vers les pages légales */}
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
            </div>
          </div>
        </div>

      </div>

        <div className="hidden lg:block lg:sticky lg:top-20 stack-y-6">
          <CartPreview locale={locale} highlightIds={justAdded ? ADD_BUTTONS[justAdded].products : []} />
          <ProductShortcuts locale={locale} />
        </div>
      </div>

      <CartPreviewBar locale={locale} />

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
