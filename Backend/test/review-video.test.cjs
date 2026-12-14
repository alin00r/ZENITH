const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reviewVideoMetadata, REVIEW_VIDEO_MAX_BYTES } = require('../dist/uploads/review-video');
const { mp4 } = require('./fixtures/review-video.cjs');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
test('review videos accept a bounded MP4 H264 track and reject unsupported or malformed data',()=>{
  assert.deepEqual(reviewVideoMetadata(mp4()),{width:360,height:640});
  assert.deepEqual(reviewVideoMetadata(readFileSync(join(__dirname,'fixtures','review-browser.mp4'))),{width:360,height:640});
  for(const buffer of [Buffer.from('<script>alert(1)</script>'),mp4(121),mp4(0),mp4(2,'hvc1'),mp4().subarray(0,30),Buffer.alloc(REVIEW_VIDEO_MAX_BYTES+1)])
    assert.throws(()=>reviewVideoMetadata(buffer),/MP4 H264/);
});

