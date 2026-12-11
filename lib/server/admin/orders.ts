// What the back-office reads from the database.

import type { AdminOrderDetail, AdminOrderList } from '../../admin/order';
import type { AppEnv } from '../config';
import type { Queryable } from '../db';
import type { OrderListQuery } from './list-query';

export const PAGE_SIZE = 50;

export async function listOrders(db: Queryable, query: OrderListQuery): Promise<AdminOrderList> {
  void db;
  void query;
  throw new Error('not implemented');
}

/** null when there is no order with this id. appEnv picks the Stripe dashboard (test or live). */
export async function getOrderDetail(db: Queryable, id: number, appEnv: AppEnv): Promise<AdminOrderDetail | null> {
  void db;
  void id;
  void appEnv;
  throw new Error('not implemented');
}
