import { Suspense } from 'react';
import { OrderDetail } from '@/admin/components/OrderDetail';

// /commande?id=12 rather than /commande/12: a static export cannot have a page
// per order.
export default function Page() {
  return (
    <Suspense fallback={<p>Chargement…</p>}>
      <OrderDetail />
    </Suspense>
  );
}
