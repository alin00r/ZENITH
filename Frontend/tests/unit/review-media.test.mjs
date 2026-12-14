import test from 'node:test';
import assert from 'node:assert/strict';
import { validateReviewFile } from '../../src/app/features/admin/pages/reviews/review-media.ts';

test('review files accept supported images and MP4 with separate size limits', () => {
  assert.equal(
    validateReviewFile(new File(['image'], 'review.jpg', { type: 'image/jpeg' })),
    'image',
  );
  assert.equal(
    validateReviewFile(new File(['video'], 'review.mp4', { type: 'video/mp4' })),
    'video',
  );
  for (const file of [
    new File([], 'empty.jpg', { type: 'image/jpeg' }),
    new File(['svg'], 'review.svg', { type: 'image/svg+xml' }),
    new File([new Uint8Array(5_000_001)], 'large.jpg', { type: 'image/jpeg' }),
    new File([new Uint8Array(30_000_001)], 'large.mp4', { type: 'video/mp4' }),
  ])
    assert.throws(() => validateReviewFile(file));
});
