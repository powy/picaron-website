'use client';

// The v2 confirmation and cancel pages, used with the old shop
// (NEXT_PUBLIC_SHOP_MODE=legacy, see lib/shop-mode.ts). Stripe Payment Links
// send the customer back here; Stripe has the order, so nothing is loaded.

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

export function LegacySuccess({ locale }: { locale: string }) {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session_id');

  return (
    <div className="mt-8">
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 rounded-full mb-4">
            <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <h1 className="title-page">Commande confirmée !</h1>

          <p className="text-xl text-ink mb-6">
            Merci pour votre achat de Boucaniers !
          </p>

          <div className="bg-parchment/30 rounded-lg p-6 text-left mb-6">
            <h2 className="text-xl font-oldstyle font-semibold text-pirate-red mb-3">Prochaines étapes :</h2>
            <ul className="stack-y-2 text-ink">
              <li className="flex items-start gap-2">
                <span>✉️</span>
                <span>Vous allez recevoir un email de confirmation</span>
              </li>
              <li className="flex items-start gap-2">
                <span>📦</span>
                <span>Votre commande sera préparée dans les 48h</span>
              </li>
              <li className="flex items-start gap-2">
                <span>🚚</span>
                <span>Livraison en France, prévue sous 7 jours indicatifs.</span>
              </li>
              <li className="flex items-start gap-2">
                <span>📧</span>
                <span>Vous recevrez un email avec le suivi de livraison</span>
              </li>
            </ul>
          </div>

          {sessionId && (
            <p className="text-sm text-gray-500 mb-6">
              Référence de commande: {sessionId.slice(0, 8)}...
            </p>
          )}

          <div className="stack-y-3">
            <Link href={`/${locale}`} className="btn-secondary-lg">
              Retour à l&apos;accueil
            </Link>

            <p className="text-sm text-ink pt-4">
              Des questions ? Contactez-nous à{' '}
              <a href="mailto:contact@picaron.fr" className="text-pirate-red hover:underline">
                contact@picaron.fr
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LegacyCancel({ locale }: { locale: string }) {
  return (
    <div className="mt-8">
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <div className="mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-yellow-100 rounded-full mb-4">
            <svg className="w-8 h-8 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>

          <h1 className="title-page">Commande annulée</h1>

          <p className="text-xl text-ink mb-6">
            Votre commande a été annulée. Aucun montant n&apos;a été débité.
          </p>

          <div className="bg-parchment/30 rounded-lg p-6 mb-6">
            <p className="text-ink mb-3">
              Vous avez changé d&apos;avis ? Boucaniers vous attend toujours !
            </p>
            <p className="text-sm text-gray-600">
              💡 Astuce : L&apos;aventure pirate n&apos;attend que vous pour commencer
            </p>
          </div>

          <div className="stack-y-4">
            <Link href={`/${locale}/boutique`} className="btn-secondary-lg">
              Retourner à la boutique
            </Link>

            <div>
              <Link href={`/${locale}`} className="text-pirate-red hover:underline font-oldstyle">
                Retour à l&apos;accueil
              </Link>
            </div>

            <p className="text-sm text-ink pt-4">
              Besoin d&apos;aide ? Contactez-nous à{' '}
              <a href="mailto:contact@picaron.fr" className="text-pirate-red hover:underline">
                contact@picaron.fr
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
