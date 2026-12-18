import test from 'node:test';
import assert from 'node:assert/strict';
import { SECRET } from '../../src/app/shared/utils/validation.ts';
import { toPiastres } from '../../src/app/shared/utils/money.ts';
import { cleanCart, cartLines } from '../../src/app/features/storefront/utils/cart.ts';
import {
  validateCheckout,
  checkoutFieldErrors,
  randomSecret,
  checkoutStillUncertain,
} from '../../src/app/features/storefront/utils/checkout.ts';
import { trackingCredentials } from '../../src/app/features/storefront/utils/order-access.ts';
import { allowedTransitions } from '../../src/app/features/admin/utils/order-transitions.ts';
const id = '11111111-1111-4111-8111-111111111112';
const item = { variant_id: id, slug: 'golden-bloom', quantity: 2 };
test('EGP conversion keeps money in exact integer piastres', () => {
  assert.equal(toPiastres('650.10'), 65010);
  assert.equal(toPiastres('0.01'), 1);
  assert.equal(toPiastres('0'), 0);
  for (const value of ['-1', '1.234', 'NaN', '', '1e3', '20000001'])
    assert.throws(() => toPiastres(value));
});
test('persisted cart discards invalid IDs, duplicate lines and untrusted extra fields', () => {
  assert.deepEqual(
    cleanCart([
      item,
      item,
      { ...item, variant_id: 'bad' },
      { ...item, quantity: -1 },
      { ...item, variant_id: '22222222-2222-4222-8222-222222222222', price: 1 },
    ]),
    [
      item,
      { variant_id: '22222222-2222-4222-8222-222222222222', slug: 'golden-bloom', quantity: 2 },
    ],
  );
  assert.deepEqual(cleanCart(null), []);
});
test('cart totals use catalog prices, and unavailable items cannot pass stock validation', () => {
  const product = {
    slug: 'golden-bloom',
    active: true,
    variants: [{ id, active: true, price: 65000, available_stock: 1 }],
  };
  const [line] = cartLines([item], [product]);
  assert.equal(line.total, 130000);
  assert.equal(line.unavailable, true);
  assert.equal(cartLines([item], [])[0].unavailable, true);
});
test('checkout accepts actual UUIDs and governorate codes, rejects names and excess quantities', () => {
  const body = {
    items: [{ variant_id: id, quantity: 2 }],
    customer_name: 'Test Guest',
    phone: '+20 100 000 0000',
    governorate_code: 'CAI',
    address: '10 Example Street, Cairo',
    city: 'Nasr City',
    notes: '',
    payment_method: 'CASH_ON_DELIVERY',
  };
  assert.equal(validateCheckout(body), null);
  assert.equal(validateCheckout({ ...body, city: ' ' }), 'details');
  assert.equal(validateCheckout({ ...body, city: 'a'.repeat(101) }), 'details');
  assert.equal(validateCheckout({ ...body, governorate_code: 'القاهرة' }), 'governorate');
  assert.equal(validateCheckout({ ...body, phone: '123' }), 'phone');
  assert.equal(validateCheckout({ ...body, items: [{ variant_id: id, quantity: 101 }] }), 'items');
  assert.equal(validateCheckout({ ...body, payment_method: 'CARD' }), 'payment');
});
test('checkout identifies each invalid field and accepts formatted Egyptian mobile numbers', () => {
  const details = {
    customer_name: 'Eman',
    phone: '01012345678',
    governorate_code: 'CAI',
    city: 'Cairo',
    address: '10 Example Street',
    notes: '',
    payment_method: 'CASH_ON_DELIVERY',
  };
  assert.ok(Object.values(checkoutFieldErrors(details)).every((value) => !value));
  for (const phone of ['5555555', '0101234567', '01312345678', '010123456789'])
    assert.equal(checkoutFieldErrors({ ...details, phone }).phone, true);
  for (const phone of ['+20 101 234 5678', '00201012345678', '010-1234-5678'])
    assert.equal(checkoutFieldErrors({ ...details, phone }).phone, false);
  for (const field of ['customer_name', 'city', 'address', 'governorate_code', 'payment_method'])
    assert.equal(checkoutFieldErrors({ ...details, [field]: ' ' })[field], true);
  assert.equal(checkoutFieldErrors({ ...details, notes: 'a'.repeat(1001) }).notes, true);
});

test('checkout secrets are independent 32-byte lowercase hex values', () => {
  const key = randomSecret(),
    secret = randomSecret();
  assert.match(key, SECRET);
  assert.match(secret, SECRET);
  assert.notEqual(key, secret);
});
test('transfer confirmation requires approval and shipment does not allow cancellation', () => {
  assert.deepEqual(
    allowedTransitions({
      status: 'PENDING_CONFIRMATION',
      payment_method: 'INSTAPAY',
      payment_status: 'AWAITING_REVIEW',
    }),
    ['CANCELLED'],
  );
  assert.deepEqual(
    allowedTransitions({
      status: 'PENDING_CONFIRMATION',
      payment_method: 'CASH_ON_DELIVERY',
      payment_status: 'UNPAID',
    }),
    ['CONFIRMED', 'CANCELLED'],
  );
  assert.deepEqual(
    allowedTransitions({
      status: 'SHIPPED',
      payment_method: 'CASH_ON_DELIVERY',
      payment_status: 'UNPAID',
    }),
    ['DELIVERED'],
  );
});
test('access file imports validate credentials and ignore additional data', () => {
  const access = { reference: 'ZEN-' + 'A'.repeat(32), token: 'a'.repeat(64) };
  assert.deepEqual(trackingCredentials({ ...access, endpoint: 'https://example.com' }), access);
  assert.throws(() => trackingCredentials({ ...access, token: 'bad' }));
});
test('checkout retries keep their original keys after uncertain outcomes, including a subsequent rate limit', () => {
  assert.equal(checkoutStillUncertain(false, 0, 'Network error'), true);
  assert.equal(checkoutStillUncertain(false, 500, 'Server error'), true);
  assert.equal(checkoutStillUncertain(true, 429, 'Too many requests'), true);
  assert.equal(
    checkoutStillUncertain(false, 409, 'Idempotency key conflicts with this request'),
    true,
  );
  assert.equal(
    checkoutStillUncertain(false, 409, 'Variant unavailable or insufficient stock'),
    false,
  );
  assert.equal(checkoutStillUncertain(false, 400, 'Unsupported destination'), false);
});
