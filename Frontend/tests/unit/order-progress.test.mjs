import assert from 'node:assert/strict';
import test from 'node:test';
import { orderProgress } from '../../src/app/features/storefront/utils/order-progress.ts';

test('order progress shows only reached steps as completed and the actual current stage', () => {
  const preparing = orderProgress('PREPARING');
  assert.deepEqual(
    preparing.map((step) => step.state),
    ['done', 'done', 'current', 'upcoming', 'upcoming'],
  );
  assert.equal(preparing[2].status, 'PREPARING');
  assert.equal(orderProgress('PENDING_CONFIRMATION')[0].state, 'current');
  assert.equal(orderProgress('DELIVERED').filter((step) => step.state === 'upcoming').length, 0);
});

test('cancelled, expired and unknown orders never imply shipping or delivery progress', () => {
  for (const status of ['CANCELLED', 'EXPIRED', 'UNKNOWN'])
    assert.deepEqual(orderProgress(status), []);
});
