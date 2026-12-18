'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { DeliveryZone } from '@/lib/checkout/address';

/**
 * Where we deliver; anywhere else, customers contact us (also stated in the CGV).
 * - all: the shop and the cart (France, Monaco and the European Union);
 * - france / europe: the address and payment steps of that zone's shipping methods.
 * The old shop (lib/shop-mode.ts) keeps its own FranceOnlyNotice.
 * `alert` shows it as a highlighted error, repeated at the top of an address
 * form when an address is outside the zone.
 */
export default function DeliveryZoneNotice({
  zone = 'all',
  alert = false,
  className = '',
}: {
  zone?: DeliveryZone | 'all';
  alert?: boolean;
  className?: string;
}) {
  const t = useTranslations('deliveryZone');
  const locale = useParams().locale as string;
  // No font size: the site's paragraph size (app/globals.css), the same as the
  // CGV line beside it, and the same in the notice and in its alert repeat.
  const style = alert
    ? 'font-semibold text-pirate-red border-2 border-pirate-red bg-pirate-red/10 rounded-lg p-4'
    : 'text-ink';
  return (
    <p
      className={`${style} ${className}`}
      data-testid={alert ? 'delivery-zone-alert' : 'delivery-zone-notice'}
      role={alert ? 'alert' : undefined}
    >
      {t.rich(zone, {
        link: (chunks) => (
          <Link href={`/${locale}/contact`} className="link-pirate">
            {chunks}
          </Link>
        ),
        // Article 8 of the CGV lists every area served and not served.
        zones: (chunks) => (
          <Link href={`/${locale}/cgv#livraison`} className="link-pirate">
            {chunks}
          </Link>
        ),
        cart: (chunks) => (
          <Link href={`/${locale}/panier`} className="link-pirate">
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}
