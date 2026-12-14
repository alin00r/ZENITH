import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { Request, Response, NextFunction } from 'express';

export function configureApp(app: INestApplication, frontendOrigin: string | string[], proxyHops = 0): void {
  app.getHttpAdapter().getInstance().set('trust proxy', proxyHops === 0 ? false : proxyHops);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Request-ID', randomUUID());
    res.setHeader('Cache-Control', 'private, no-store');
    const start = Date.now();
    res.on('finish', () => {
      console.log(JSON.stringify({ requestId: res.getHeader('X-Request-ID'), method: req.method, route: req.route?.path ?? 'unmatched', status: res.statusCode, durationMs: Date.now() - start }));
    });
    next();
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));
  const origins = Array.isArray(frontendOrigin) ? frontendOrigin : [frontendOrigin];
  app.enableCors({ origin: origins, credentials: false, allowedHeaders: ['Content-Type','Authorization','Idempotency-Key','X-Checkout-Secret','X-Guest-Token'], exposedHeaders: ['X-Request-ID'], maxAge: 600 });
}
