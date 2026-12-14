import test from 'node:test';
import assert from 'node:assert/strict';
import { shippingOptions } from '../../src/app/shared/utils/shipping-options.ts';

test('checkout and dashboard keep Cairo/Giza first, sort other destinations and preserve rates', () => {
  const rates = [
    { code: 'ASW', name_en: 'Aswan', name_ar: 'أسوان', fee: 8000, enabled: true },
    { code: 'GIZ', name_en: 'Giza', name_ar: 'الجيزة', fee: 7000, enabled: true },
    { code: 'CAI', name_en: 'Cairo', name_ar: 'القاهرة', fee: 6000, enabled: true },
    { code: 'ALX', name_en: 'Alexandria', name_ar: 'الإسكندرية', fee: 8050, enabled: false },
  ];
  const snapshot = JSON.stringify(rates);
  assert.deepEqual(
    shippingOptions(rates, 'en').map((rate) => rate.code),
    ['CAI', 'GIZ', 'ALX', 'ASW'],
  );
  assert.equal(shippingOptions(rates, 'ar')[0].fee, 6000);
  assert.equal(JSON.stringify(rates), snapshot);
});
