const assert = require('node:assert/strict');
const { test } = require('node:test');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validate } = require('class-validator');
const { CatalogDto } = require('../dist/products/products.dto');
const { ProductsService } = require('../dist/products/products.service');

test('scent product selection rejects malformed and oversized slug lists', async () => {
  assert.equal((await validate(plainToInstance(CatalogDto, { slugs: 'black-extreme,vanilla-powder' }))).length, 0);
  for (const slugs of ['', 'vanilla-powder,', "x') OR true--", ['black-extreme'], 'a'.repeat(4001)]) {
    assert.ok((await validate(plainToInstance(CatalogDto, { slugs }))).some(e => e.property === 'slugs'));
  }
});

test('scent selection is parameterized in both count and page queries alongside audience and price sorting', async () => {
  const calls = [];
  const db = { query: async (sql, args) => {
    calls.push({ sql, args: structuredClone(args) });
    return sql.includes('count(*)') ? [{ total: 3 }] : [];
  } };
  const result = await new ProductsService(db).list({
    slugs: 'black-extreme,vanilla-powder', audience: 'UNISEX',
    sort: 'price_desc', page: 2, limit: 2,
  });
  assert.equal(result.total, 3);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.match(call.sql, /p\.slug=ANY\(\$2::text\[\]\)/);
    assert.equal(call.sql.includes('black-extreme'), false);
    assert.deepEqual(call.args.slice(0, 2), ['UNISEX', ['black-extreme', 'vanilla-powder']]);
  }
  assert.match(calls[1].sql, /ORDER BY price\.card_price DESC NULLS LAST/);
  assert.deepEqual(calls[1].args.slice(-2), [2, 2]);
});
