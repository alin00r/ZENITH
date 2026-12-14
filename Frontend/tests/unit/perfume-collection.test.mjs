import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { perfumeCollection } from '../../src/app/features/storefront/data/perfume-collection.ts';
import { productImage } from '../../src/app/shared/utils/product-image.ts';
import { muskCollection } from '../../src/app/features/storefront/data/musk-collection.ts';

test('shared fragrances are classified as unisex and gender-specific scents stay separate', () => {
  for (const slug of [
    'intense-cafe',
    'crazy-mix',
    'imperial-valley',
    'madawi',
    'vanilla-powder',
    'tobacco-vanille',
    'rosendo-5',
    'sand-dance',
    'ani-nishane',
    'naxos',
    'magic-al-jazeera',
    'bianco-latte',
  ]) {
    assert.equal(perfumeCollection.find((p) => p.slug === slug)?.audience, 'UNISEX');
  }
  assert.equal(perfumeCollection.find((p) => p.slug === 'coco-mademoiselle')?.audience, 'FOR_HER');
  assert.equal(perfumeCollection.find((p) => p.slug === 'paradise-garden')?.audience, 'FOR_HIM');
});

test('all four musk products have distinct bilingual names and matching images', () => {
  assert.equal(muskCollection.length, 4);
  assert.equal(new Set(muskCollection.map((p) => p.slug)).size, 4);
  for (const p of muskCollection) {
    assert.equal(p.product_type, 'MUSK');
    assert.match(p.name_ar, /[\u0600-\u06ff]/);
    assert.ok(p.name_en);
    assert.ok(existsSync(new URL(`../../public${p.image}`, import.meta.url)));
    assert.equal(productImage({ slug: p.slug, images: [] }), p.image);
  }
});

test('all 26 collection products have bilingual names, a section and their own image', () => {
  assert.equal(perfumeCollection.length, 26);
  assert.equal(new Set(perfumeCollection.map((p) => p.slug)).size, 26);
  for (const p of perfumeCollection) {
    assert.match(p.name_ar, /[\u0600-\u06ff]/);
    assert.ok(p.name_en && !p.name_en.includes('?'));
    assert.ok(['FOR_HER', 'FOR_HIM', 'UNISEX'].includes(p.audience));
    assert.ok(existsSync(new URL(`../../public${p.image}`, import.meta.url)));
    assert.equal(productImage({ slug: p.slug, images: [] }), p.image);
    const upload = '11111111-1111-4111-8111-111111111111';
    assert.equal(
      productImage({ slug: p.slug, images: [{ upload_id: upload }] }),
      p.slug === 'paradise-garden' ? p.image : `/api/uploads/public/${upload}`,
    );
  }
});
