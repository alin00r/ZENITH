import type { Product } from '../../../core/models/catalog.model.ts';

export function productVisibility(product: Pick<Product, 'active' | 'variants'>) {
  if (!product.active) return 'archived';
  return product.variants.some((variant) => variant.active) ? 'visible' : 'needs-variant';
}
