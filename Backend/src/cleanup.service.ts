import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { OrdersService } from './orders/orders.service';
import { UploadsService } from './uploads/uploads.service';

@Injectable()
export class CleanupService {
  private running = false;
  private readonly logger = new Logger('Cleanup');
  constructor(private readonly orders: OrdersService, private readonly uploads: UploadsService, private readonly db: DataSource) {}
  @Interval(60000)
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const expired = await this.orders.expireDue();
      await this.uploads.cleanup();
      await this.db.query('DELETE FROM admin_sessions WHERE expires_at<=now()');
      await this.db.query("DELETE FROM rate_limits WHERE expires_at < now()-interval '1 hour'");
      if (expired) this.logger.log(JSON.stringify({ expired }));
    } catch { this.logger.error('Cleanup failed; retrying next minute'); }
    finally { this.running = false; }
  }
}
