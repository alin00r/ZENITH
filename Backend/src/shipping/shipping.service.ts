import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ShippingDto } from './shipping.dto';
@Injectable()
export class ShippingService {
  constructor(private readonly db: DataSource) {}
  list(admin = false) { return this.db.query(`SELECT code,name_en,name_ar,fee,enabled FROM shipping_rates ${admin ? '' : 'WHERE enabled'} ORDER BY code`); }
  async save(dto: ShippingDto) {
    const rows = await this.db.query(`INSERT INTO shipping_rates(code,name_en,name_ar,fee,enabled) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(code) DO UPDATE SET name_en=$2,name_ar=$3,fee=$4,enabled=$5 RETURNING *`, [dto.code, dto.name_en, dto.name_ar, dto.fee, dto.enabled]);
    return rows[0];
  }
}
