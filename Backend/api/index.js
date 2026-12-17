// Vercel serverless entry: boots the compiled NestJS app once per warm instance and reuses it.
require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { ConfigService } = require('@nestjs/config');
const { AppModule } = require('../dist/app.module');
const { configureApp } = require('../dist/setup-app');

let ready;
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  const config = app.get(ConfigService);
  const origins = [config.getOrThrow('FRONTEND_ORIGIN'), ...(config.get('FRONTEND_ORIGINS')?.split(',').map(s => s.trim()) ?? [])];
  configureApp(app, origins, config.getOrThrow('TRUST_PROXY_HOPS'));
  await app.init();
  return app.getHttpAdapter().getInstance();
}

module.exports = async (req, res) => {
  ready ??= bootstrap().catch(error => { ready = undefined; throw error; });
  try {
    const server = await ready;
    server(req, res);
  } catch {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ statusCode: 503, message: 'Service starting failed; verify environment and database configuration' }));
  }
};
