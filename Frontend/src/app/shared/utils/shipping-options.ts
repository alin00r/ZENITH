import type { Shipping } from '../../core/models/shipping.model.ts';

export function shippingOptions(rates: readonly Shipping[], language: 'ar' | 'en') {
  const rank = (code: string) => (code === 'CAI' ? 0 : code === 'GIZ' ? 1 : 2);
  const name = (rate: Shipping) => (language === 'ar' ? rate.name_ar : rate.name_en);
  return [...rates].sort(
    (a, b) => rank(a.code) - rank(b.code) || name(a).localeCompare(name(b), language),
  );
}
