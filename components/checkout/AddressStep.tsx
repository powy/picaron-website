'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCart } from '@/lib/cart-context';
import { PRODUCTS, formatPriceCents } from '@/lib/products';
import { computeShippingCents } from '@/lib/shipping';
import { CART_SHOP_PATH } from '@/lib/cart-shop-path';
import { useSessionState } from '@/lib/use-session-state';
import { useShippingMethod } from '@/lib/use-shipping-method';
import { checkoutAddressPath } from '@/lib/checkout/address-path';
import { ADDRESS_SESSION_KEYS } from '@/lib/checkout/session-keys';
import { isOutsideZoneError } from '@/lib/checkout/address';
import MondialRelayPicker, { ParcelShopData } from '@/components/checkout/MondialRelayPicker';
import MockRelayPicker from '@/components/checkout/MockRelayPicker';
import DeliveryZoneNotice from '@/components/checkout/DeliveryZoneNotice';
import { createOrder } from '@/lib/checkout/api-client';
import { isHomeDelivery, SHIPPING_ZONES, type CreateOrderRequest } from '@/lib/checkout/order';
import AddressFields, {
  AddressErrorKey,
  AddressFormData,
  AddressFieldKey,
  DeliveryZone,
  defaultAddress,
  validateAddress,
} from '@/components/checkout/AddressFields';

// Offline test mode swaps the Mondial Relay widget (CDN scripts + API) for
// fixed fake relay points — see lib/server/config.ts for the other switches.
const RelayPicker = process.env.NEXT_PUBLIC_RELAY_PICKER === 'mock' ? MockRelayPicker : MondialRelayPicker;

const ALL_TOUCHED = Object.fromEntries(
  (Object.keys(defaultAddress('france')) as AddressFieldKey[]).map((key) => [key, true])
) as Record<AddressFieldKey, boolean>;

type Errors = Partial<Record<AddressFieldKey, AddressErrorKey>>;
const hasOutsideZoneError = (errors: Errors) => Object.values(errors).some(isOutsideZoneError);

/**
 * The address step of the checkout, for one delivery zone:
 * - france (/commande/adresse): Mondial Relay (relay point + billing address)
 *   or Colissimo (delivery address), mainland France and Monaco;
 * - europe (/commande/adresse-europe): Colissimo Europe, the other EU countries.
 * An address outside the zone blocks the next step: the zone notice, always
 * shown above the button, is then repeated as an alert at the top of the form.
 */
export default function AddressStep({ zone }: { zone: DeliveryZone }) {
  const params = useParams();
  const router = useRouter();
  const locale = params.locale as string;
  const t = useTranslations('checkout');
  const tCart = useTranslations('cart');
  const { items, subtotalCents } = useCart();
  const sessionKeys = ADDRESS_SESSION_KEYS[zone];

  const [shippingMethod, , methodHydrated] = useShippingMethod();

  const [deliveryAddress, setDeliveryAddress] = useSessionState<AddressFormData>(
    sessionKeys.delivery,
    defaultAddress(zone)
  );
  const [billingAddress, setBillingAddress] = useSessionState<AddressFormData>(
    sessionKeys.billing,
    defaultAddress(zone)
  );
  const [billingDifferent, setBillingDifferent] = useSessionState<boolean>(sessionKeys.billingDifferent, false);

  const [deliveryTouched, setDeliveryTouched] = useState<Partial<Record<AddressFieldKey, boolean>>>({});
  const [billingTouched, setBillingTouched] = useState<Partial<Record<AddressFieldKey, boolean>>>({});
  const [selectedRelay, setSelectedRelay] = useState<ParcelShopData | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const topRef = useRef<HTMLHeadingElement>(null);

  // No method chosen: back to the cart. A method of the other zone: its own page.
  useEffect(() => {
    if (!methodHydrated || items.length === 0) return;
    if (shippingMethod === null) router.replace(`/${locale}/panier`);
    else if (SHIPPING_ZONES[shippingMethod] !== zone) router.replace(`/${locale}${checkoutAddressPath(shippingMethod)}`);
  }, [methodHydrated, items.length, shippingMethod, zone, locale, router]);

  if (items.length === 0) {
    return (
      <div className="mt-8">
        <h1 className="title-page">{t('title')}</h1>
        <div className="max-w-2xl mx-auto px-4 py-16 text-center stack-y-4">
          <p className="text-2xl font-oldstyle text-pirate-red">{tCart('empty.title')}</p>
          <p className="text-lg text-ink">{tCart('empty.message')}</p>
          <Link href={`/${locale}${CART_SHOP_PATH}`} className="btn-primary-rounded inline-block mt-4">
            {tCart('empty.cta')}
          </Link>
        </div>
      </div>
    );
  }

  if (!methodHydrated || shippingMethod === null || SHIPPING_ZONES[shippingMethod] !== zone) {
    // Brief flash while sessionStorage hydrates, or while a redirect above is in flight.
    return null;
  }

  const homeDelivery = isHomeDelivery(shippingMethod);
  const shippingCents = computeShippingCents(items, shippingMethod);
  const deliveryErrors = validateAddress(deliveryAddress, zone);
  const billingErrors = validateAddress(billingAddress, zone);
  const checkedBillingErrors = !homeDelivery || billingDifferent ? billingErrors : {};
  const checkedDeliveryErrors = homeDelivery ? deliveryErrors : {};

  const canContinue =
    Object.keys(checkedDeliveryErrors).length === 0 &&
    Object.keys(checkedBillingErrors).length === 0 &&
    (homeDelivery || selectedRelay !== null);
  const outsideZone = hasOutsideZoneError(checkedDeliveryErrors) || hasOutsideZoneError(checkedBillingErrors);

  const setDeliveryField = (key: AddressFieldKey, value: string) =>
    setDeliveryAddress((prev) => ({ ...prev, [key]: value }));
  const setBillingField = (key: AddressFieldKey, value: string) =>
    setBillingAddress((prev) => ({ ...prev, [key]: value }));
  const touchDelivery = (key: AddressFieldKey) => setDeliveryTouched((prev) => ({ ...prev, [key]: true }));
  const touchBilling = (key: AddressFieldKey) => setBillingTouched((prev) => ({ ...prev, [key]: true }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!canContinue) {
      // Show every error, and the zone alert at the top when that is the reason.
      setAttempted(true);
      setDeliveryTouched(ALL_TOUCHED);
      setBillingTouched(ALL_TOUCHED);
      if (outsideZone) topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const payload: CreateOrderRequest = homeDelivery
      ? {
          locale,
          items,
          shippingMethod,
          deliveryAddress,
          billingAddress: billingDifferent ? billingAddress : deliveryAddress,
        }
      : { locale, items, shippingMethod, billingAddress, relay: selectedRelay! };
    setSubmitting(true);
    setSubmitError(false);
    try {
      // The order is created 'pending' before payment (task 5); the cart is
      // only cleared once the payment is confirmed (success page).
      const { publicId } = await createOrder(payload);
      router.push(`/${locale}/commande/paiement?order=${publicId}`);
    } catch (error) {
      console.error('create-order failed:', error);
      setSubmitError(true);
      setSubmitting(false);
    }
  };

  const billingFields = (
    <div>
      <p className="font-oldstyle text-xl text-pirate-red mb-3">{t('billingAddressTitle')}</p>
      <AddressFields
        idPrefix="billing"
        zone={zone}
        values={billingAddress}
        errors={billingErrors}
        touched={billingTouched}
        onChange={setBillingField}
        onBlur={touchBilling}
        t={t}
      />
    </div>
  );

  return (
    <div className="mt-8">
      <h1 ref={topRef} className="title-page scroll-mt-24">{homeDelivery ? t('deliveryAddressTitle') : t('title')}</h1>

      <div className="max-w-7xl mx-auto px-4 py-8 stack-y-10">
        <form className="stack-y-6" onSubmit={handleSubmit} noValidate>
          {attempted && outsideZone && <DeliveryZoneNotice zone={zone} alert />}

          <p className="text-sm text-ink">{t('requiredHint')}</p>

          {homeDelivery ? (
            <>
              <div>
                <p className="font-oldstyle text-xl text-pirate-red mb-3">{t('deliveryAddressTitle')}</p>
                <AddressFields
                  idPrefix="delivery"
                  zone={zone}
                  values={deliveryAddress}
                  errors={deliveryErrors}
                  touched={deliveryTouched}
                  onChange={setDeliveryField}
                  onBlur={touchDelivery}
                  t={t}
                />
              </div>

              <label className="flex items-center gap-2 text-ink text-sm">
                <input
                  type="checkbox"
                  checked={billingDifferent}
                  onChange={(e) => setBillingDifferent(e.target.checked)}
                />
                {t('differentBillingCheckbox')}
              </label>

              {billingDifferent && billingFields}
            </>
          ) : (
            <>
              <div>
                <p className="font-oldstyle text-ink mb-1">{t('relay.title')}</p>
                <p className="text-sm text-ink mb-3">{t('relay.chooseCta')}</p>
                <RelayPicker onSelect={setSelectedRelay} />
                {selectedRelay && (
                  <p className="text-sm text-ink mt-3">
                    {t('relay.selectedLabel')} : {selectedRelay.Nom} — {selectedRelay.Adresse1}
                    {selectedRelay.Adresse2 ? `, ${selectedRelay.Adresse2}` : ''}, {selectedRelay.CP}{' '}
                    {selectedRelay.Ville}
                  </p>
                )}
                {attempted && !selectedRelay && (
                  <p role="alert" className="error-text mt-3">
                    {t('relay.required')}
                  </p>
                )}
              </div>

              {billingFields}
            </>
          )}

          <DeliveryZoneNotice zone={zone} className={outsideZone ? 'font-semibold' : ''} />

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary-full disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? t('submitting') : t('continueToPayment')}
          </button>

          {attempted && !canContinue && (
            <p role="alert" className="error-text text-center" data-testid="address-incomplete">
              {outsideZone ? t('outsideZoneSummary') : t('incompleteSummary')}
            </p>
          )}

          {submitError && (
            <p role="alert" className="error-text text-center">
              {t('submitError')}
            </p>
          )}
        </form>

        <div className="border-t-2 border-parchment pt-6">
          <h2 className="font-oldstyle text-xl text-pirate-red mb-4">{t('orderSummary')}</h2>

          <div className="stack-y-2">
            {items.map((item) => (
              <div key={item.productId} className="flex justify-between text-ink">
                <span>
                  {tCart(`products.${item.productId}.name`)} × {item.quantity}
                </span>
                <span>
                  {formatPriceCents(PRODUCTS[item.productId].priceCents * item.quantity, locale)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex justify-between text-ink mt-4 pt-4 border-t border-parchment">
            <span>{tCart('summary.shipping')}</span>
            <span>{formatPriceCents(shippingCents, locale)}</span>
          </div>

          <div className="flex justify-between items-center text-xl font-semibold text-ink mt-2">
            <span>{tCart('summary.total')}</span>
            <span>{formatPriceCents(subtotalCents + shippingCents, locale)}</span>
          </div>

          <Link href={`/${locale}/panier`} className="link-pirate text-sm inline-block mt-4">
            {t('modifyCart')}
          </Link>
        </div>
      </div>
    </div>
  );
}
