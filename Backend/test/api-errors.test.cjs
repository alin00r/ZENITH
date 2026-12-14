const assert = require('node:assert/strict');
const { test } = require('node:test');
const { QueryFailedError } = require('typeorm');
const { ApiErrorFilter } = require('../dist/common/api');

function responseFor(code, constraint) {
  let status, body;
  const response = {
    getHeader: () => 'test-request',
    status: value => { status = value; return response; },
    json: value => { body = value; },
  };
  const error = new QueryFailedError('sensitive SQL', ['secret parameter'], Object.assign(new Error('private database detail'), { code, constraint }));
  new ApiErrorFilter().catch(error, { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ method: 'POST' }) }) });
  return { status, body };
}

test('duplicate product links have a specific safe conflict message', () => {
  const response = responseFor('23505', 'products_slug_key');
  assert.equal(response.status, 409);
  assert.equal(response.body.message, 'Product slug already exists');
  assert.equal(response.body.requestId, 'test-request');
  assert.doesNotMatch(JSON.stringify(response), /sensitive|secret|private|products_slug_key/);
});

test('other constraints and concurrent changes keep their existing conflict handling', () => {
  for (const [code, constraint] of [['23505', 'variants_sku_key'], ['23514', 'products_audience_check'], ['40001', undefined], ['40P01', undefined]]) {
    const response = responseFor(code, constraint);
    assert.equal(response.status, 409);
    assert.match(response.body.message, /^Conflicting data/);
  }
});
