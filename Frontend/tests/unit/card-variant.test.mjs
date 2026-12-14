import test from 'node:test';
import assert from 'node:assert/strict';
import { cardVariant } from '../../src/app/features/storefront/utils/card-variant.ts';

test('catalog cards show bottle pricing instead of the cheaper tester', () => {
  const tester = { active: true, format: 'TESTER', price: 9000, volume_ml: 5 };
  const bottle = { active: true, format: 'FULL_BOTTLE', price: 65000, volume_ml: 55 };
  assert.equal(cardVariant({ variants: [tester, bottle] }), bottle);
  assert.equal(cardVariant({ variants: [bottle, tester] }), bottle);
  assert.equal(cardVariant({ variants: [tester, { ...bottle, active: false }] }), tester);
  assert.equal(cardVariant({ variants: [{ ...tester, active: false }] }), undefined);
  const larger = { ...bottle, price: 95000, volume_ml: 100 };
  assert.equal(cardVariant({ variants: [larger, tester, bottle] }), bottle);
});
