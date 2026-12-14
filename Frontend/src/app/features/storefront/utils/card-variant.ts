import type { Product } from '../../../core/models/catalog.model.ts';

export function cardVariant(product: Pick<Product, 'variants'>) {
  const active = product.variants.filter((v) => v.active);
  const bottles = active.filter((v) => v.format === 'FULL_BOTTLE');
  return (bottles.length ? bottles : active).reduce<(typeof active)[number] | undefined>(
    (lowest, variant) => (!lowest || variant.price < lowest.price ? variant : lowest),
    undefined,
  );
}
