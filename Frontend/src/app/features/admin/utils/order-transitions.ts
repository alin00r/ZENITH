import type { Order } from '../../../core/models/order.model.ts';

export function allowedTransitions(
  order: Pick<Order, 'status' | 'payment_method' | 'payment_status'>,
) {
  const transitions: Record<string, string[]> = {
    PENDING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
    CONFIRMED: ['PREPARING', 'CANCELLED'],
    PREPARING: ['SHIPPED', 'CANCELLED'],
    SHIPPED: ['DELIVERED'],
  };
  return (transitions[order.status] || []).filter(
    (s) =>
      s !== 'CONFIRMED' ||
      order.payment_method === 'CASH_ON_DELIVERY' ||
      order.payment_status === 'APPROVED',
  );
}
