import test from 'node:test';
import assert from 'node:assert/strict';
import {
  credentialsFromTrackingLink,
  trackingCredentials,
  trackingPath,
} from '../../src/app/features/storefront/utils/order-access.ts';

const access = { reference: 'ZEN-' + 'A'.repeat(32), token: 'b'.repeat(64) };

test('short order numbers work alongside existing references', () => {
  const short = { ...access, reference: 'ZEN-100001' };
  assert.deepEqual(credentialsFromTrackingLink(trackingPath(short), 'https://example.com'), short);
});
const origin = 'https://zenith.example';

test('one tracking link contains both credentials in its fragment and round trips without exposing them in the request URL', () => {
  const path = trackingPath(access);
  const link = new URL(path, origin);
  assert.equal(link.pathname, '/track');
  assert.equal(link.search, '');
  assert.equal(link.pathname.includes(access.token), false);
  assert.deepEqual(credentialsFromTrackingLink('  ' + link.href + '  ', origin), access);
  assert.deepEqual(credentialsFromTrackingLink(path, origin), access);
});

test('tracking links reject wrong sites, paths, duplicate keys, query-string secrets and malformed credentials', () => {
  const hash = trackingPath(access).split('#')[1];
  for (const value of [
    '',
    'not a link',
    'javascript:alert(1)',
    'https://other.example/track#' + hash,
    'https://zenith.example.evil/track#' + hash,
    origin + '/shop#' + hash,
    origin + '/track?' + hash,
    origin + '/track#' + hash + '&token=' + access.token,
    origin + '/track#' + hash + '&reference=' + access.reference,
    origin + '/track#reference=' + access.reference,
    origin + '/track#token=' + access.token,
    origin + '/track#reference=' + access.reference + '&token=bad',
    'https://username:password@zenith.example/track#' + hash,
    'a'.repeat(2049),
  ])
    assert.throws(() => credentialsFromTrackingLink(value, origin));
});

test('saved files still work while coerced non-string credentials are rejected', () => {
  assert.deepEqual(trackingCredentials({ ...access, extra: 'ignored' }), access);
  assert.throws(() => trackingCredentials({ ...access, token: [access.token] }));
  assert.throws(() => trackingCredentials({ ...access, reference: [access.reference] }));
});
