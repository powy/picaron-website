'use client';

// What the cart and checkout pages show with the old shop
// (NEXT_PUBLIC_SHOP_MODE=legacy, see lib/shop-mode.ts): the v2 confirmation or
// cancel page, or, for the cart and checkout steps that the old shop does not
// have, a redirect to the shop.

import { Suspense, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { LegacyCancel, LegacySuccess } from './LegacyOrderResult';

export default function LegacyShopGate({ kind }: { kind: 'success' | 'cancel' | 'toShop' }) {
  const params = useParams();
  const locale = (params.locale as string) ?? 'fr';

  if (kind === 'success') {
    return (
      <Suspense>
        <LegacySuccess locale={locale} />
      </Suspense>
    );
  }
  if (kind === 'cancel') return <LegacyCancel locale={locale} />;
  return <ToShop locale={locale} />;
}

function ToShop({ locale }: { locale: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(`/${locale}/boutique`);
  }, [router, locale]);

  return (
    <div className="mt-8 max-w-2xl mx-auto px-4 py-16 text-center">
      <Link href={`/${locale}/boutique`} className="link-pirate">
        Boutique
      </Link>
    </div>
  );
}
