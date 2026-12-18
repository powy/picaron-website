'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCart } from '@/lib/cart-context';
import { PRODUCTS, ProductId, formatPriceCents } from '@/lib/products';
import { isChristmasNoticeVisible } from '@/lib/christmas-notice';
import { computeShippingCents, countFreeNovels } from '@/lib/shipping';
import { CART_SHOP_PATH } from '@/lib/cart-shop-path';
import { useShippingMethod, ShippingMethod } from '@/lib/use-shipping-method';
import CartItemRow from '@/components/cart/CartItemRow';
import DeliveryZoneNotice from '@/components/checkout/DeliveryZoneNotice';
import { checkoutAddressPath } from '@/lib/checkout/address-path';

// NEXT_PUBLIC_SHIPPING_METHODS restricts the choice (e.g. "colissimo" to open
// the shop without Mondial Relay). Keep it in sync with SHIPPING_METHODS on the
// API side, which rejects a disabled method. Default: all three.
const ENABLED_METHODS = (process.env.NEXT_PUBLIC_SHIPPING_METHODS ?? 'mondial_relay,colissimo,colissimo_europe')
  .split(',')
  .map((method) => method.trim());
const SHIPPING_METHODS = (
  [
    { method: 'mondial_relay', i18nKey: 'mondialRelay' },
    { method: 'colissimo', i18nKey: 'colissimo' },
    { method: 'colissimo_europe', i18nKey: 'colissimoEurope' },
  ] as { method: ShippingMethod; i18nKey: 'mondialRelay' | 'colissimo' | 'colissimoEurope' }[]
).filter(({ method }) => ENABLED_METHODS.includes(method));

export default function PanierPage() {
  const params = useParams();
  const router = useRouter();
  const locale = params.locale as string;
  // Server snapshot is false: the static HTML must not depend on the build date.
  const showChristmasNotice = useSyncExternalStore(
    () => () => {},
    () => isChristmasNoticeVisible(new Date()),
    () => false
  );
  const t = useTranslations('cart');
  const { items, subtotalCents } = useCart();
  // Every product keeps its row, even at 0, so a visitor who missed the novel
  // still sees it here as a suggestion.
  const rows = (Object.keys(PRODUCTS) as ProductId[]).map(
    (productId) => items.find((item) => item.productId === productId) ?? { productId, quantity: 0 }
  );
  const [shippingMethod, setShippingMethod] = useShippingMethod();
  // A single enabled method is selected for the customer (also overrides a
  // now-disabled method remembered from an earlier session).
  const onlyMethod = SHIPPING_METHODS.length === 1 ? SHIPPING_METHODS[0].method : null;
  useEffect(() => {
    if (onlyMethod && shippingMethod !== onlyMethod) setShippingMethod(onlyMethod);
  }, [onlyMethod, shippingMethod, setShippingMethod]);
  // Same rule as the server, which bills it (lib/shipping.ts).
  const shippingCents = shippingMethod ? computeShippingCents(items, shippingMethod) : null;
  const freeNovels = countFreeNovels(items);

  return (
    <div className="mt-8">
      <h1 className="title-page">{t('title')}</h1>

      <div className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 stack-y-10">
          <div>
            {rows.map((item) => (
              <CartItemRow key={item.productId} item={item} locale={locale} />
            ))}
          </div>

          <div>
            <h2 className="font-oldstyle text-2xl text-pirate-red mb-1">{t('shippingMethod.title')}</h2>
            <p className="text-base text-ink mb-1">{t('shippingMethod.deliveryEstimate')}</p>
            {showChristmasNotice && (
              <p className="text-base font-semibold text-pirate-red mb-1" data-testid="christmas-notice">
                {t('shippingMethod.christmasNotice')}
              </p>
            )}
            <DeliveryZoneNotice className="mb-4" />

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {SHIPPING_METHODS.map(({ method, i18nKey }) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setShippingMethod(method)}
                  aria-pressed={shippingMethod === method}
                  className={`text-left border-2 rounded-lg p-4 transition-colors ${
                    shippingMethod === method
                      ? 'border-pirate-red bg-pirate-red text-bone'
                      : 'border-wood text-ink bg-parchment/50 hover:bg-parchment/80'
                  }`}
                >
                  <p className="flex justify-between gap-2 font-oldstyle text-lg">
                    <span>{t(`shippingMethod.${i18nKey}.name`)}</span>
                    {items.length > 0 && (
                      <span data-testid={`shipping-fee-${method}`}>
                        {formatPriceCents(computeShippingCents(items, method), locale)}
                      </span>
                    )}
                  </p>
                  <p className="text-base">{t(`shippingMethod.${i18nKey}.description`)}</p>
                  <p className="text-sm">{t(`shippingMethod.${i18nKey}.zone`)}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-1">
          <div className="stack-y-4 border-2 border-parchment bg-parchment/50 rounded-lg p-6">
            <div className="flex justify-between items-center text-ink">
              <span>{t('summary.itemsSubtotal')}</span>
              <span>{formatPriceCents(subtotalCents, locale)}</span>
            </div>
            <div className="flex justify-between items-center text-ink" data-testid="cart-shipping">
              <span>{t('summary.shipping')}</span>
              {shippingCents === null ? (
                <span className="text-base italic">{t('summary.shippingPending')}</span>
              ) : (
                <span>{formatPriceCents(shippingCents, locale)}</span>
              )}
            </div>
            {freeNovels > 0 && (
              <p className="m-0 text-base text-ink" data-testid="cart-free-novels">
                {t('summary.freeNovels', { count: freeNovels })}
              </p>
            )}
            <div className="flex justify-between items-center text-2xl font-semibold text-ink border-t border-parchment pt-4">
              <span>{t('summary.total')}</span>
              <span data-testid="cart-total">{formatPriceCents(subtotalCents + (shippingCents ?? 0), locale)}</span>
            </div>

            <button
              type="button"
              disabled={items.length === 0 || shippingMethod === null}
              onClick={() => shippingMethod && router.push(`/${locale}${checkoutAddressPath(shippingMethod)}`)}
              className="btn-primary-full block text-center w-full disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t('summary.checkout')}
            </button>
            {items.length > 0 && shippingMethod === null && (
              <p role="alert" className="m-0 text-base text-center text-pirate-red" data-testid="cart-select-delivery">
                {t('summary.selectDelivery')}
              </p>
            )}

            <Link href={`/${locale}${CART_SHOP_PATH}`} className="link-pirate block text-center text-base">
              {t('summary.continueShopping')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
