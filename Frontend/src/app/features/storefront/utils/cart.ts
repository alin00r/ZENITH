import type { CartItem } from '../models/cart.model.ts';
import type { Product } from '../../../core/models/catalog.model.ts';
import { UUID } from '../../../shared/utils/validation.ts';

export function cleanCart(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value
    .filter((item): item is CartItem => {
      if (
        !item ||
        typeof item !== 'object' ||
        !UUID.test(item.variant_id) ||
        typeof item.slug !== 'string' ||
        seen.has(item.variant_id) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 100
      )
        return false;
      seen.add(item.variant_id);
      return true;
    })
    .slice(0, 50)
    .map((i) => ({ variant_id: i.variant_id, slug: i.slug, quantity: i.quantity }));
}
export function cartLines(cart: CartItem[], products: Product[]) {
  return cart.map((item) => {
    const product = products.find((p) => p.slug === item.slug);
    const variant = product?.variants.find((v) => v.id === item.variant_id);
    return {
      ...item,
      product,
      variant,
      total: variant ? variant.price * item.quantity : 0,
      unavailable: !product?.active || !variant?.active || item.quantity > variant.available_stock,
    };
  });
}
