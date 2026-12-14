import test from 'node:test';
import assert from 'node:assert/strict';
import { productImage, secondaryProductImage } from '../../src/app/shared/utils/product-image.ts';

test('card preview chooses a distinct valid gallery photo and leaves single-image products alone', () => {
  const first = '11111111-1111-4111-8111-111111111111',
    second = '22222222-2222-4222-8222-222222222222';
  const product = {
    slug: 'paris-hilton',
    images: [
      { upload_id: first },
      { upload_id: first },
      { upload_id: 'invalid' },
      { upload_id: second },
    ],
  };
  assert.equal(productImage(product), '/api/uploads/public/' + first);
  assert.equal(secondaryProductImage(product), '/api/uploads/public/' + second);
  assert.equal(secondaryProductImage({ images: [] }), null);
  assert.equal(secondaryProductImage({ images: [{ upload_id: first }] }), null);
  assert.equal(
    secondaryProductImage({
      images: [{ upload_id: first }, { upload_id: first }, { upload_id: 'invalid' }],
    }),
    null,
  );
});
