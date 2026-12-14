import { MigrationInterface, QueryRunner } from 'typeorm';
import { egyptGovernorates } from '../../shipping/egypt-governorates';

export class EgyptShippingRates1796947500000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const [code, en, ar] of egyptGovernorates) {
      const fee = code === 'CAI' ? 6000 : code === 'GIZ' ? 7000 : 8000;
      await queryRunner.query(`INSERT INTO shipping_rates(code,name_en,name_ar,fee,enabled) VALUES($1,$2,$3,$4,true)
        ON CONFLICT(code) DO NOTHING`, [code,en,ar,fee]);
      if (code === 'CAI' || code === 'GIZ') {
        await queryRunner.query(`UPDATE shipping_rates SET
          name_en=CASE WHEN name_en=$4 THEN $2 ELSE name_en END,
          name_ar=CASE WHEN name_ar=$5 THEN $3 ELSE name_ar END WHERE code=$1`,
          [code,en,ar,`${en} — SAMPLE`,`${ar} — تجريبي`]);
      }
    }
  }
  async down(): Promise<void> {
    // Keep destinations, owner-edited fees and historical order references on rollback.
  }
}
