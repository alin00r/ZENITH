import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AnnouncementDto } from './announcements.dto';

@Injectable()
export class AnnouncementsService {
  constructor(private readonly db: DataSource) {}

  async get() {
    const rows = await this.db.query(
      'SELECT announcement_ar, announcement_en, enabled FROM storefront_announcements WHERE id = $1',
      ['main'],
    );
    if (!rows[0]) {
      throw new InternalServerErrorException('Storefront announcement is not configured');
    }
    return rows[0];
  }

  async save(dto: AnnouncementDto) {
    const rows = await this.db.query(
      `INSERT INTO storefront_announcements(id, announcement_ar, announcement_en, enabled)
       VALUES($1, $2, $3, $4)
       ON CONFLICT(id) DO UPDATE SET
         announcement_ar = EXCLUDED.announcement_ar,
         announcement_en = EXCLUDED.announcement_en,
         enabled = EXCLUDED.enabled
       RETURNING announcement_ar, announcement_en, enabled`,
      ['main', dto.announcement_ar.trim(), dto.announcement_en.trim(), dto.enabled],
    );
    return rows[0];
  }
}
