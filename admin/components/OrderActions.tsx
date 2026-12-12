'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import type {
  AdminOrderDetail,
  CorrectTrackingRequest,
  CreateLabelRequest,
  OrderAction,
  ShipOrderRequest,
} from '@/lib/admin/order';
import { MAX_TRACKING_NUMBER_LENGTH, parseTrackingNumber } from '@/lib/admin/tracking-number';
import { labelPanel } from '@/lib/admin/view';
import { OrderLabel } from './OrderLabel';
import { postAction } from './post-action';

type Run = (action: OrderAction, body?: ShipOrderRequest | CorrectTrackingRequest | CreateLabelRequest) => void;

const BUTTON = 'rounded bg-stone-800 px-3 py-1 text-white disabled:opacity-50';
const SECONDARY = 'rounded border border-stone-400 px-3 py-1 disabled:opacity-50';

function TrackingForm({
  label,
  button,
  current,
  initial,
  disabled,
  onSubmit,
}: {
  label: string;
  button: string;
  /** The number the order has: submitting it again would change nothing. */
  current: string | null;
  initial: string;
  disabled: boolean;
  onSubmit: (trackingNumber: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const number = parseTrackingNumber(value);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (number && number !== current && !disabled) onSubmit(number);
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col">
        {label}
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={MAX_TRACKING_NUMBER_LENGTH}
          className="rounded border border-stone-300 px-2 py-1"
        />
      </label>
      <button type="submit" disabled={disabled || !number || number === current} className={BUTTON}>
        {button}
      </button>
      {value.trim() !== '' && !number && (
        <p className="w-full text-red-900">Lettres, chiffres, espaces et tirets uniquement.</p>
      )}
    </form>
  );
}

/** BO-R15: the refund is not the back-office's to do. */
function Refund({ payment }: { payment: AdminOrderDetail['payment'] }) {
  return (
    <p>
      Le remboursement se fait dans Stripe.{' '}
      {payment?.dashboardUrl && (
        <a href={payment.dashboardUrl} target="_blank" rel="noreferrer" className="underline">
          Rembourser dans Stripe
        </a>
      )}
    </p>
  );
}

function Cancel({ order, disabled, run }: { order: AdminOrderDetail; disabled: boolean; run: Run }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} disabled={disabled} className={SECONDARY}>
        Annuler la commande
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded border border-red-300 bg-red-50 p-3">
      <p>Annuler la commande {order.reference} ? C'est définitif.</p>
      <Refund payment={order.payment} />
      <div className="flex gap-2">
        <button type="button" onClick={() => run('cancel')} disabled={disabled} className={BUTTON}>
          Confirmer l'annulation
        </button>
        <button type="button" onClick={() => setConfirming(false)} disabled={disabled} className={SECONDARY}>
          Ne pas annuler
        </button>
      </div>
    </div>
  );
}

function actionsFor(order: AdminOrderDetail, disabled: boolean, run: Run): ReactNode {
  switch (order.status) {
    case 'paid':
      return (
        <>
          <TrackingForm
            // A label's number, once made, fills the field afresh (BO-R25).
            key={order.trackingNumber ?? ''}
            label="Numéro de suivi"
            button="Marquer expédiée"
            current={null}
            initial={order.trackingNumber ?? ''}
            disabled={disabled}
            onSubmit={(trackingNumber) => run('ship', { trackingNumber })}
          />
          <p className="text-stone-500">Le client reçoit un e-mail avec ce numéro.</p>
          <Cancel order={order} disabled={disabled} run={run} />
        </>
      );
    case 'shipped':
      return (
        <>
          {order.trackingNumber && !order.shippingEmailSentAt && (
            <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-3">
              <p>L'e-mail d'expédition n'est pas parti : le client n'est pas prévenu.</p>
              <button type="button" onClick={() => run('shipping-email')} disabled={disabled} className={BUTTON}>
                Renvoyer l'e-mail d'expédition
              </button>
            </div>
          )}
          <TrackingForm
            // A new number from the server empties the field.
            key={order.trackingNumber}
            label="Nouveau numéro de suivi"
            button="Corriger le numéro"
            current={order.trackingNumber}
            initial=""
            disabled={disabled}
            onSubmit={(trackingNumber) =>
              run('tracking', { trackingNumber, previousTrackingNumber: order.trackingNumber })
            }
          />
          <p className="text-stone-500">Aucun e-mail n'est renvoyé après une correction.</p>
        </>
      );
    case 'cancelled':
      return <Refund payment={order.payment} />;
    default:
      return null;
  }
}

/**
 * BO-R14 to BO-R16 and BO-R20. After an action, whatever its outcome, onDone
 * reloads the order, with a message when it did not go through (BO-R18).
 */
export function OrderActions({
  order,
  reloading,
  onDone,
}: {
  order: AdminOrderDetail;
  reloading: boolean;
  onDone: (problem: string | null) => void;
}) {
  const [sending, setSending] = useState(false);
  const disabled = sending || reloading;
  const run: Run = async (action, body) => {
    setSending(true);
    const problem = await postAction(order.id, action, body);
    setSending(false);
    onDone(problem);
  };
  const actions = actionsFor(order, disabled, run);
  const label = <OrderLabel order={order} disabled={disabled} onRequest={(weightGrams) => run('label', { weightGrams })} />;
  // Nothing to show: no section either. A label is shown whatever the status.
  if (!actions && labelPanel(order) === 'none') return null;
  return (
    <section className="mb-4 space-y-3 rounded border border-stone-200 bg-white p-4">
      <h2 className="font-semibold">Actions</h2>
      {label}
      {actions}
    </section>
  );
}
