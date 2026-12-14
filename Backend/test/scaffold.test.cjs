const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const { Global, Module, Controller, Post, Body } = require('@nestjs/common');
const { DataSource } = require('typeorm');
const { NestFactory } = require('@nestjs/core');
const { IsInt } = require('class-validator');
const { Type } = require('class-transformer');
const { environmentSchema } = require('../dist/config/environment');
const { databaseOptions } = require('../dist/database/database-options');
const { configureApp } = require('../dist/setup-app');
const { HealthModule } = require('../dist/health/health.module');

const environment = {
  DB_HOST: 'localhost', DB_USERNAME: 'zenith', DB_PASSWORD: 'test-only',
  DB_DATABASE: 'zenith', FRONTEND_ORIGIN: 'http://localhost:5173',
  GUEST_TOKEN_SECRET: 'a'.repeat(64), STORAGE_PATH: './test-storage',
};

test('environment validates required values, ports, booleans and exact origins', () => {
  const result = environmentSchema.validate({ ...environment, DB_SSL: 'false', PORT: '3001' });
  assert.ifError(result.error);
  assert.equal(result.value.DB_SSL, false);
  assert.equal(result.value.PORT, 3001);
  assert.ok(environmentSchema.validate({ ...environment, FRONTEND_ORIGINS: 'http://localhost:4200,https://dashboard.example.com' }).value);
  for (const overrides of [
    { DB_PASSWORD: '' }, { DB_HOST: '' }, { DB_PORT: 65536 }, { PORT: 'invalid' },
    { DB_SSL: 'maybe' }, { NODE_ENV: 'invalid' }, { FRONTEND_ORIGIN: '*' },
    { FRONTEND_ORIGIN: 'https://example.com/path' },
    { FRONTEND_ORIGIN: 'https://example.com/' },
    { FRONTEND_ORIGIN: 'https://example.com,https://other.com' },
    { FRONTEND_ORIGINS: '*' }, { FRONTEND_ORIGINS: 'https://example.com/path' },
    { GUEST_TOKEN_SECRET: '' }, { STORAGE_PATH: '' },
  ]) {
    assert.ok(environmentSchema.validate({ ...environment, ...overrides }).error);
  }
});

test('unconfigured transfer methods are never offered', () => {
  const { OrdersService } = require('../dist/orders/orders.service');
  const { ConfigService } = require('@nestjs/config');
  const service = new OrdersService({}, new ConfigService({ ENABLED_PAYMENT_METHODS: 'CASH_ON_DELIVERY,VODAFONE_CASH,INSTAPAY' }));
  assert.deepEqual(service.paymentMethods(), ['CASH_ON_DELIVERY']);
});

test('startup validation errors never include rejected secret values', () => {
  const { validateEnvironment } = require('../dist/config/environment');
  const sensitive = 'do-not-log-this-secret';
  assert.throws(() => validateEnvironment({ ...environment, GUEST_TOKEN_SECRET: sensitive }), error => {
    assert.match(error.message, /GUEST_TOKEN_SECRET/);
    assert.equal(error.message.includes(sensitive), false);
    return true;
  });
});

test('database configuration disables automatic schema changes', () => {
  const { value, error } = environmentSchema.validate(environment);
  assert.ifError(error);
  const options = databaseOptions(value);
  assert.equal(options.type, 'postgres');
  assert.equal(options.synchronize, false);
  assert.equal(options.migrationsRun, false);
  assert.equal(options.ssl, false);
  assert.ok(options.entities[0].includes('*.entity.{ts,js}'));
  assert.ok(options.migrations[0].includes('migrations'));
});

test('startup rejects missing configuration and CLI data source loads without connecting', () => {
  const startup = spawnSync(process.execPath, [require('node:path').resolve('dist/main.js')], {
    cwd: require('node:path').resolve('test'),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
    encoding: 'utf8', timeout: 10000,
  });
  assert.equal(startup.status, 1);
  assert.match(startup.stderr, /DB_HOST/);
  assert.match(startup.stderr, /FRONTEND_ORIGIN/);
  const cli = spawnSync(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const source = require('./dist/database/data-source').default;
    assert.equal(source.isInitialized, false);
    assert.equal(source.options.synchronize, false);
    assert.equal(source.options.port, 5432);
  `], {
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...environment },
    encoding: 'utf8', timeout: 10000,
  });
  assert.equal(cli.status, 0, cli.stderr);
});

test('HTTP prefix, liveness, CORS and DTO validation', async () => {
  // This DTO and route exist only in the test harness, never in the application.
  class ProbeDto {}
  IsInt()(ProbeDto.prototype, 'quantity');
  Type(() => Number)(ProbeDto.prototype, 'quantity');
  class ProbeController {
    create(body) { return { quantity: body.quantity, isDto: body instanceof ProbeDto }; }
  }
  Controller('probe')(ProbeController);
  Post()(ProbeController.prototype, 'create', Object.getOwnPropertyDescriptor(ProbeController.prototype, 'create'));
  Body()(ProbeController.prototype, 'create', 0);
  Reflect.defineMetadata('design:paramtypes', [ProbeDto], ProbeController.prototype, 'create');
  class TestModule {}
  class TestDatabaseModule {}
  Global()(TestDatabaseModule);
  Module({ providers: [{ provide: DataSource, useValue: { query: async () => [{ ok: 1 }] } }], exports: [DataSource] })(TestDatabaseModule);
  Module({ imports: [TestDatabaseModule, HealthModule], controllers: [ProbeController] })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false });
  configureApp(app, environment.FRONTEND_ORIGIN);
  await app.listen(0, '127.0.0.1');
  try {
    const url = await app.getUrl();
    const health = await fetch(`${url}/api/health`, { headers: { Origin: environment.FRONTEND_ORIGIN } });
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
    assert.equal(health.headers.get('access-control-allow-origin'), environment.FRONTEND_ORIGIN);
    assert.equal((await fetch(`${url}/api/health/ready`)).status, 200);
    const other = await fetch(`${url}/api/health`, { headers: { Origin: 'https://other.example' } });
    assert.notEqual(other.headers.get('access-control-allow-origin'), 'https://other.example');
    assert.equal((await fetch(`${url}/health`)).status, 404);
    const post = (body) => fetch(`${url}/api/probe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const valid = await post({ quantity: '2' });
    assert.equal(valid.status, 201);
    assert.deepEqual(await valid.json(), { quantity: 2, isDto: true });
    assert.equal((await post({ quantity: 2, unexpected: true })).status, 400);
    assert.equal((await post({ quantity: 'invalid' })).status, 400);
  } finally {
    await app.close();
  }
});
