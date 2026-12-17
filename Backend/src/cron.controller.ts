import { Controller, Get, Headers, NotFoundException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import { Public } from './auth/security';
import { CleanupService } from './cleanup.service';

/**
 * Scheduled maintenance for serverless hosts (Vercel Cron), where the in-process interval never runs.
 * Vercel sends `Authorization: Bearer <CRON_SECRET>`; without a configured secret the route does not exist.
 */
@ApiExcludeController() @Controller('internal')
export class CronController {
  constructor(private readonly cleanup: CleanupService) {}
  @Public() @Get('cron')
  async run(@Headers('authorization') authorization?: string): Promise<{ status: string }> {
    const secret = process.env.CRON_SECRET;
    const expected = Buffer.from(`Bearer ${secret ?? ''}`), actual = Buffer.from(authorization ?? '');
    if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new NotFoundException();
    await this.cleanup.run();
    return { status: 'ok' };
  }
}
