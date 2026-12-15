'use client';

// FLAG-CLEANUP(hidden-cart): remove this component once the v3 shop is on /boutique.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { CART_SHOP_PATH } from '@/lib/cart-shop-path';

interface CartShopLinkProps {
  locale: string;
  className: string;
  children: ReactNode;
}

/** Back to the v3 shop, wherever it is (lib/cart-shop-path.ts). */
export default function CartShopLink({ locale, className, children }: CartShopLinkProps) {
  return (
    <Link href={`/${locale}${CART_SHOP_PATH}`} className={className}>
      {children}
    </Link>
  );
}
