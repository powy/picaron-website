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

export default function SharedOrderResult(props: SharedOrderResultProps) {
  return (
    <Suspense>
      <ResultOfTheShopUsed {...props} />
    </Suspense>
  );
}

function ResultOfTheShopUsed({ kind, children }: SharedOrderResultProps) {
  const hasCartOrder = Boolean(useSearchParams().get('order'));
  return hasCartOrder ? children : <LegacyShopGate kind={kind} />;
}
