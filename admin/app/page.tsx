import { Suspense } from 'react';
import { OrderList } from '@/admin/components/OrderList';

export default function Page() {
  // useSearchParams needs this boundary in a static export.
  return (
    <Suspense fallback={<p>Chargement…</p>}>
      <OrderList />
    </Suspense>
  );
}
