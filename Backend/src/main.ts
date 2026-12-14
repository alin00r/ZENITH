import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { configureApp } from './setup-app';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  configureApp(app, [config.getOrThrow<string>('FRONTEND_ORIGIN'), ...(config.get<string>('FRONTEND_ORIGINS')?.split(',').map(s => s.trim()) ?? [])], config.getOrThrow<number>('TRUST_PROXY_HOPS'));
  if (config.get<string>('NODE_ENV') !== 'production') {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('ZENITH PERFUME').setVersion('1.0')
      .setDescription('Bilingual perfume store. All money is integer EGP piastres. Admin: bearer session; guest: X-Guest-Token. See docs/API.md for complete workflows.')
      .addBearerAuth().addApiKey({ type: 'apiKey', in: 'header', name: 'X-Guest-Token' }, 'guest').build());
    SwaggerModule.setup('api/docs', app, document);
  }
  app.enableShutdownHooks();
  await app.listen(config.getOrThrow<number>('PORT'));
}

void bootstrap().catch(() => {
  console.error('Startup failed; verify environment, database and persistent storage configuration.');
  process.exitCode = 1;
});
