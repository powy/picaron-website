'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { AdminOrderList } from '@/lib/admin/order';
import { changeFilters, filtersToQuery, readFilters, type ListFilters } from '@/lib/admin/view';
import { ExportButton } from './ExportButton';
import { LoadError } from './LoadError';
import { OrderFilters } from './OrderFilters';
import { OrderTable } from './OrderTable';
import { useApi } from './use-api';

const PAGE_BUTTON = 'rounded border border-stone-300 bg-white px-3 py-1 disabled:opacity-40';

/** BO-R6 to BO-R10. The filters live in the page's address. */
export function OrderList() {
  const router = useRouter();
  const filters = readFilters(useSearchParams());
  const query = filtersToQuery(filters);
  const list = useApi<AdminOrderList>(`/api/orders?${query}`);
  const data = list.state === 'ok' ? list.data : list.state === 'loading' ? list.previous : null;

  const change = (changes: Partial<ListFilters>) => {
    const next = filtersToQuery(changeFilters(filters, changes));
    router.replace(next ? `/?${next}` : '/', { scroll: false });
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Commandes</h1>
        {/* The key drops the message of a failed export when the filters change. */}
        <ExportButton key={query} query={query} />
      </div>
      <OrderFilters filters={filters} counts={data?.counts ?? null} onChange={change} />
      {list.state === 'error' && <LoadError status={list.status} />}
      {list.state === 'loading' && !data && <p>Chargement…</p>}
      {data && (
        <div aria-busy={list.state === 'loading'} className="aria-busy:opacity-60">
          {data.orders.length > 0 ? (
            <OrderTable orders={data.orders} listQuery={query} />
          ) : (
            <p>Aucune commande ne correspond.</p>
          )}
          {(pages > 1 || filters.page > 1) && (
            <nav aria-label="Pages" className="mt-3 flex items-center gap-3">
              <button
                type="button"
                className={PAGE_BUTTON}
                disabled={filters.page <= 1}
                onClick={() => change({ page: Math.min(filters.page - 1, pages) })}
              >
                Précédent
              </button>
              <span>
                Page {filters.page} sur {pages}
              </span>
              <button
                type="button"
                className={PAGE_BUTTON}
                disabled={filters.page >= pages}
                onClick={() => change({ page: filters.page + 1 })}
              >
                Suivant
              </button>
            </nav>
          )}
        </div>
      )}
    </>
  );
}
