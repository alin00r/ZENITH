import { UUID } from './validation.ts';
import { perfumeCollection } from '../../features/storefront/data/perfume-collection.ts';
import { muskCollection } from '../../features/storefront/data/musk-collection.ts';

const collectionImages = Object.fromEntries(
  [...perfumeCollection, ...muskCollection].map((p) => [p.slug, p.image]),
);

export function productImage(product: { slug: string; images: { upload_id: string }[] }): string {
  if (product.slug === 'paradise-garden') return collectionImages[product.slug];
  const id = product.images[0]?.upload_id;
  if (id && UUID.test(id)) return `/api/uploads/public/${id}`;
  return (
    (
      {
        ...collectionImages,
        'golden-bloom': '/assets/golden-bloom.webp',
        'midnight-blue': '/assets/midnight-blue.webp',
      } as Record<string, string>
    )[product.slug] || '/assets/zenith-mark.png'
  );
}

export function secondaryProductImage(product: { images: { upload_id: string }[] }): string | null {
  const primary = product.images[0]?.upload_id;
  const second = product.images
    .slice(1)
    .find((image) => UUID.test(image.upload_id) && image.upload_id !== primary);
  return second ? `/api/uploads/public/${second.upload_id}` : null;
}
