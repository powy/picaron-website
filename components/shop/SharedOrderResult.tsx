'use client';

// FLAG-CLEANUP(hidden-cart): remove this component once the v3 shop is on /boutique.
// While both shops run side by side (lib/shop-mode.ts), their customers come
// back to the same confirmation and cancel addresses. The v3 checkout always
// gives its order (?order=...); anyone else comes from the v2 Payment Links.

import { Suspense, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import LegacyShopGate from './LegacyShopGate';

interface SharedOrderResultProps {
  kind: 'success' | 'cancel';
  /** The v3 page. */
  children: ReactNode;
}

/** The v3 page when the address has `?order=`, otherwise the v2 one. */
export default function SharedOrderResult(props: SharedOrderResultProps) {
  // The address is only known in the browser. Until then the cancel page shows
  // the live shop's version, as the static page always did; the v2 confirmation
  // reads the address too, so it has nothing to show earlier.
  return (
    <Suspense fallback={props.kind === 'cancel' ? <LegacyShopGate kind="cancel" /> : null}>
      <ResultOfTheShopUsed {...props} />
    </Suspense>
  );
}

function ResultOfTheShopUsed({ kind, children }: SharedOrderResultProps) {
  const hasCartOrder = Boolean(useSearchParams().get('order'));
  return hasCartOrder ? children : <LegacyShopGate kind={kind} />;
}
