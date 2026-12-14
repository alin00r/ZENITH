import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Public } from '../auth/security';

@Controller('health')
@Public()
export class HealthController {
  constructor(private readonly db: DataSource) {}
  @Get()
  check(): { status: string } {
    return { status: 'ok' };
  }
  @Get('ready')
  async ready() {
    try { await this.db.query('SELECT 1'); return { status: 'ready' }; }
    catch { throw new ServiceUnavailableException('Database unavailable'); }
  }
}
