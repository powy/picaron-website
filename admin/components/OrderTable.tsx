import Link from 'next/link';
import type { AdminOrderListItem } from '@/lib/admin/order';
import { DELIVERY_LABELS, describeItems, formatDateTime, STATUS_LABELS } from '@/lib/admin/view';
import { formatPriceCents } from '@/lib/products';

const COLUMNS = ['Commande', 'Date', 'Client', 'Produits', 'Total', 'Livraison', 'Statut', 'Suivi'];
const CELL = 'px-3 py-2 align-top';

/** BO-R6. listQuery is the list's current filters, so that the detail can come back to them. */
export function OrderTable({ orders, listQuery }: { orders: AdminOrderListItem[]; listQuery: string }) {
  const back = listQuery ? `&${new URLSearchParams({ retour: listQuery })}` : '';
  return (
    <div className="overflow-x-auto rounded border border-stone-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 bg-stone-100">
          <tr>
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className={CELL}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} data-testid="order-row" className="border-b border-stone-100 last:border-0">
              <td className={`${CELL} whitespace-nowrap`}>
                <Link href={`/commande?id=${order.id}${back}`} className="font-semibold underline">
                  {order.reference}
                </Link>
              </td>
              <td className={`${CELL} whitespace-nowrap`}>{formatDateTime(order.createdAt)}</td>
              <td className={CELL}>{order.customerName}</td>
              <td className={CELL}>{describeItems(order.items)}</td>
              <td className={`${CELL} whitespace-nowrap`}>{formatPriceCents(order.totalCents, 'fr')}</td>
              <td className={CELL}>{DELIVERY_LABELS[order.shippingMethod]}</td>
              <td className={CELL}>{STATUS_LABELS[order.status]}</td>
              <td className={CELL}>{order.trackingNumber ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
