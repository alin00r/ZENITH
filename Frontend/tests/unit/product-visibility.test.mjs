import test from 'node:test';
import assert from 'node:assert/strict';
import { productVisibility } from '../../src/app/features/admin/utils/product-visibility.ts';

test('an active product with an uploaded image but no variants is not storefront-ready', () => {
  assert.equal(
    productVisibility({ active: true, variants: [], images: [{ upload_id: 'image' }] }),
    'needs-variant',
  );
});

test('archiving or deactivating the last variant removes storefront eligibility', () => {
  assert.equal(productVisibility({ active: false, variants: [{ active: true }] }), 'archived');
  assert.equal(productVisibility({ active: true, variants: [{ active: false }] }), 'needs-variant');
});

test('an active variant is visible even when stock is zero, matching the catalog API', () => {
  assert.equal(
    productVisibility({
      active: true,
      variants: [{ active: true, price: 65000, available_stock: 0 }],
    }),
    'visible',
  );
});
