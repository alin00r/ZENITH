import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
@Injectable()
export class AdminsService {
  constructor(private readonly db: DataSource) {}
  list() { return this.db.query('SELECT id,email,active,created_at FROM admins ORDER BY created_at LIMIT 100'); }
}
