'use client';

import { useState } from 'react';
import { LIST_STATUS_FILTERS, type AdminOrderList } from '@/lib/admin/order';
import { MAX_SEARCH_LENGTH } from '@/lib/admin/query-values';
import { DELIVERY_LABELS, STATUS_FILTER_LABELS, statusCount, type ListFilters } from '@/lib/admin/view';
import { SHIPPING_METHODS } from '@/lib/checkout/order';

const FIELD = 'rounded border border-stone-300 bg-white px-2 py-1';

/**
 * What a field shows: what the partner is typing, until the filter changes from
 * elsewhere (the address, the browser's back button).
 */
function useDraft(value: string): [string, (draft: string) => void] {
  const [state, setState] = useState({ value, draft: value });
  if (state.value !== value) setState({ value, draft: value });
  return [state.draft, (draft) => setState({ value, draft })];
}

interface Props {
  filters: ListFilters;
  /** null while the first page loads. */
  counts: AdminOrderList['counts'] | null;
  onChange: (change: Partial<ListFilters>) => void;
}

export function OrderFilters({ filters, counts, onChange }: Props) {
  const [search, setSearch] = useDraft(filters.search);
  const [delivery, setDelivery] = useDraft(filters.delivery ?? '');
  const [from, setFrom] = useDraft(filters.from);
  const [to, setTo] = useDraft(filters.to);

  return (
    <div className="mb-4 space-y-3">
      <div role="group" aria-label="Statut" className="flex flex-wrap gap-2">
        {LIST_STATUS_FILTERS.map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={filters.status === status}
            onClick={() => onChange({ status })}
            className="rounded-full border border-stone-300 bg-white px-3 py-1 aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white"
          >
            {STATUS_FILTER_LABELS[status]}
            {counts ? ` (${statusCount(status, counts)})` : ''}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onChange({ search: search.trim() });
          }}
        >
          <input
            type="search"
            aria-label="Nom, e-mail, numéro de commande ou de suivi"
            placeholder="Nom, e-mail, n° de commande ou de suivi"
            maxLength={MAX_SEARCH_LENGTH}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={`${FIELD} w-80 max-w-full`}
          />
          <button type="submit" className={FIELD}>
            Rechercher
          </button>
        </form>

        <label className="flex items-center gap-2">
          Livraison
          <select
            value={delivery}
            onChange={(event) => {
              setDelivery(event.target.value);
              onChange({ delivery: SHIPPING_METHODS.find((method) => method === event.target.value) ?? null });
            }}
            className={FIELD}
          >
            <option value="">Toutes</option>
            {SHIPPING_METHODS.map((method) => (
              <option key={method} value={method}>
                {DELIVERY_LABELS[method]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Du
          <input
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              onChange({ from: event.target.value });
            }}
            className={FIELD}
          />
        </label>
        <label className="flex items-center gap-2">
          Au
          <input
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              onChange({ to: event.target.value });
            }}
            className={FIELD}
          />
        </label>
      </div>
    </div>
  );
}
