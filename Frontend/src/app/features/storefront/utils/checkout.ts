import type { Checkout } from '../models/checkout.model.ts';
import { UUID } from '../../../shared/utils/validation.ts';

export function validateCheckout(payload: Checkout): string | null {
  if (
    !payload.items.length ||
    payload.items.length > 50 ||
    payload.items.some(
      (i) =>
        !UUID.test(i.variant_id) ||
        !Number.isInteger(i.quantity) ||
        i.quantity < 1 ||
        i.quantity > 100,
    ) ||
    payload.items.reduce((sum, i) => sum + i.quantity, 0) > 100
  )
    return 'items';
  if (
    !/^01[0125][0-9]{8}$/.test(payload.phone.replace(/[\s()-]/g, '').replace(/^(?:\+20|0020)/, '0'))
  )
    return 'phone';
  if (!/^[A-Z0-9_-]{2,20}$/.test(payload.governorate_code)) return 'governorate';
  if (
    payload.customer_name.trim().length < 2 ||
    payload.customer_name.length > 150 ||
    typeof payload.city !== 'string' ||
    payload.city.trim().length < 2 ||
    payload.city.length > 100 ||
    payload.address.trim().length < 10 ||
    payload.address.length > 1000 ||
    payload.notes.length > 1000
  )
    return 'details';
  if (!['CASH_ON_DELIVERY', 'VODAFONE_CASH', 'INSTAPAY'].includes(payload.payment_method))
    return 'payment';
  return null;
}
export function randomSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
export function checkoutStillUncertain(
  previouslyUncertain: boolean,
  status: number,
  message: string,
): boolean {
  // A rate limit on a retry cannot tell us whether the original checkout committed.
  return (
    previouslyUncertain ||
    !status ||
    status >= 500 ||
    (status === 409 && /idempotency|replay/i.test(message))
  );
}
