import type { OrderAction } from '@/lib/admin/order';
import { actionProblem } from '@/lib/admin/view';

/** Sends an action through the relay. null when it was done, else what to tell the partner. */
export async function postAction(orderId: number, action: OrderAction, body: object = {}): Promise<string | null> {
  try {
    const response = await fetch(`/api/orders/${orderId}/${action}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) return null;
    const answer = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
    return actionProblem(response.status, answer?.error?.code);
  } catch {
    return actionProblem(0);
  }
}
