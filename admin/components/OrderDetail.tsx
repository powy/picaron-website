'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { AdminOrderDetail } from '@/lib/admin/order';
import {
  DELIVERY_LABELS,
  describeItems,
  filtersToQuery,
  formatDateTime,
  historyActionLabel,
  readFilters,
  STATUS_LABELS,
} from '@/lib/admin/view';
import { formatPriceCents } from '@/lib/products';
import { LoadError } from './LoadError';
import { useApi } from './use-api';

const LANGUAGES: Record<string, string> = { fr: 'Français', en: 'Anglais' };
const price = (cents: number) => formatPriceCents(cents, 'fr');
const sentOn = (date: string | null) => (date ? `Envoyé le ${formatDateTime(date)}` : 'Non envoyé');

function Section({ title, testId, children }: { title: string; testId?: string; children: ReactNode }) {
  return (
    <section data-testid={testId} className="rounded border border-stone-200 bg-white p-4">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, testId, children }: { label: string; testId?: string; children: ReactNode }) {
  return (
    <div data-testid={testId} className="flex gap-2">
      <dt className="text-stone-500">{label} :</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One line per non-empty value. */
function Lines({ values }: { values: (string | null)[] }) {
  return (
    <address className="not-italic">
      {values.filter(Boolean).map((value, index) => (
        <div key={index}>{value}</div>
      ))}
    </address>
  );
}

function Delivery({ order }: { order: AdminOrderDetail }) {
  const { relay, delivery } = order;
  if (relay) {
    return (
      <Section title="Point relais">
        <Lines values={[relay.name, relay.address, `${relay.postalCode} ${relay.city}`, `Identifiant : ${relay.id}`]} />
      </Section>
    );
  }
  if (delivery) {
    return (
      <Section title="Adresse de livraison">
        <Lines
          values={[
            delivery.name,
            delivery.line1,
            delivery.line2,
            `${delivery.postalCode} ${delivery.city}`,
            delivery.country,
            delivery.email,
            delivery.phone,
          ]}
        />
      </Section>
    );
  }
  return (
    <Section title="Livraison">
      <p>Aucune adresse enregistrée.</p>
    </Section>
  );
}

function Payment({ payment }: { payment: AdminOrderDetail['payment'] }) {
  if (!payment) return <p>Aucun paiement commencé.</p>;
  if (!payment.dashboardUrl) return <p>Paiement simulé ({payment.paymentIntentId}), absent de Stripe.</p>;
  return (
    <a href={payment.dashboardUrl} target="_blank" rel="noreferrer" className="underline">
      Voir le paiement dans Stripe
    </a>
  );
}

function History({ history }: { history: AdminOrderDetail['history'] }) {
  if (history.length === 0) return <p>Aucune action pour l'instant.</p>;
  return (
    <ol className="space-y-1">
      {history.map((entry, index) => (
        <li key={index}>
          {formatDateTime(entry.at)} — {historyActionLabel(entry.action)} par {entry.partnerEmail}
          {typeof entry.details.trackingNumber === 'string' && ` (suivi : ${entry.details.trackingNumber})`}
        </li>
      ))}
    </ol>
  );
}

/** BO-R11 to BO-R13. */
function Order({ order }: { order: AdminOrderDetail }) {
  return (
    <>
      <h1 className="text-2xl font-semibold">{order.reference}</h1>
      <p className="mb-4">{STATUS_LABELS[order.status]}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Produits">
          <ul>
            {order.items.map((item, index) => (
              <li key={index}>
                {describeItems([item])} à {price(item.unitPriceCents)}
              </li>
            ))}
          </ul>
          <dl className="mt-2 border-t border-stone-200 pt-2">
            <Field label="Frais de port">{price(order.shippingCents)}</Field>
            <Field label="Total">{price(order.totalCents)}</Field>
          </dl>
        </Section>
        <Section title="Client">
          <dl>
            <Field label="Nom">{order.customer.name}</Field>
            <Field label="E-mail">
              <a href={`mailto:${order.customer.email}`} className="underline">
                {order.customer.email}
              </a>
            </Field>
            <Field label="Téléphone">{order.customer.phone ?? 'Non renseigné'}</Field>
            <Field label="Langue">{LANGUAGES[order.language] ?? order.language}</Field>
          </dl>
        </Section>
        <Delivery order={order} />
        <Section title="Adresse de facturation">
          <Lines
            values={[
              order.billingAddress.name,
              order.billingAddress.line1,
              order.billingAddress.line2,
              `${order.billingAddress.postalCode} ${order.billingAddress.city}`,
              order.billingAddress.country,
            ]}
          />
        </Section>
        <Section title="Suivi">
          <dl>
            <Field label="Mode de livraison">{DELIVERY_LABELS[order.shippingMethod]}</Field>
            <Field label="Numéro de suivi">{order.trackingNumber ?? 'Aucun'}</Field>
            <Field label="Commande passée le">{formatDateTime(order.createdAt)}</Field>
            <Field label="Dernière mise à jour">{formatDateTime(order.updatedAt)}</Field>
            <Field label="Expédiée le">{order.shippedAt ? formatDateTime(order.shippedAt) : 'Pas encore'}</Field>
            <Field label="E-mail de confirmation" testId="confirmation-email">
              {sentOn(order.confirmationEmailSentAt)}
            </Field>
            <Field label="E-mail d'expédition">{sentOn(order.shippingEmailSentAt)}</Field>
          </dl>
        </Section>
        <Section title="Paiement">
          <Payment payment={order.payment} />
        </Section>
        <Section title="Historique" testId="history">
          <History history={order.history} />
        </Section>
      </div>
    </>
  );
}

function LoadedOrder({ id }: { id: string }) {
  const order = useApi<AdminOrderDetail>(`/api/orders/${id}`);
  if (order.state === 'error') return <LoadError status={order.status} />;
  if (order.state === 'loading') return <p>Chargement…</p>;
  return <Order order={order.data} />;
}

export function OrderDetail() {
  const params = useSearchParams();
  const id = params.get('id') ?? '';
  // Read and rewritten as filters: whatever the address says, the link stays on the list.
  const back = filtersToQuery(readFilters(new URLSearchParams(params.get('retour') ?? '')));
  return (
    <>
      <Link href={back ? `/?${back}` : '/'} className="mb-4 inline-block underline">
        ← Retour aux commandes
      </Link>
      {/* Digits only: the id goes into the API's path. */}
      {/^\d+$/.test(id) ? <LoadedOrder key={id} id={id} /> : <LoadError status={404} />}
    </>
  );
}
