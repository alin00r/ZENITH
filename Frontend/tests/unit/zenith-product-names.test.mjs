import test from 'node:test';
import assert from 'node:assert/strict';
import { zenithProductNames } from '../../src/app/features/storefront/data/zenith-product-names.ts';
import { perfumeCollection } from '../../src/app/features/storefront/data/perfume-collection.ts';
import { muskCollection } from '../../src/app/features/storefront/data/musk-collection.ts';

test('ZENITH names cover the real collection, have distinct bilingual identities and exclude disposable fixtures', () => {
  assert.equal(zenithProductNames.length, 33);
  assert.equal(new Set(zenithProductNames.map((n) => n.slug)).size, 33);
  for (const field of ['name_en', 'name_ar'])
    assert.equal(new Set(zenithProductNames.map((n) => n[field].toLowerCase())).size, 33);
  for (const product of [...perfumeCollection, ...muskCollection]) {
    const name = zenithProductNames.find((n) => n.slug === product.slug);
    assert.ok(name, product.slug);
    if (product.product_type !== 'MUSK') assert.notEqual(name.name_en, product.name_en);
    assert.match(name.name_ar, /[\u0600-\u06ff]/);
    assert.ok(name.name_en.length <= 200 && name.name_ar.length <= 200);
  }
  assert.ok(zenithProductNames.every((n) => n.slug !== 'jdlkk' && !n.slug.startsWith('postman-')));
});
