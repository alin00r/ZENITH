import { MigrationInterface, QueryRunner } from 'typeorm';

export class StorefrontAnnouncements1797128000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE storefront_announcements (
      id varchar(32) PRIMARY KEY CHECK (id = 'main'),
      announcement_ar varchar(1200) NOT NULL,
      announcement_en varchar(1200) NOT NULL,
      enabled boolean NOT NULL DEFAULT true
    )`);
    await queryRunner.query(
      `INSERT INTO storefront_announcements(id, announcement_ar, announcement_en, enabled)
       VALUES($1, $2, $3, true)`,
      [
        'main',
        'عروض ZENITH لشهر 12 جاهزة ليكم | عروض المسك: القطعة بـ 150 ج. عرض الـ 4 أنواع بـ 480 ج بدلًا من 600 ج (خصم 20%) | عروض البرفيوم: اشتري 2 واحصلي على الثالثة بخصم 50%',
        'ZENITH December offers are here | Musk: EGP 150 per piece. Get 4 for EGP 480 instead of EGP 600 (20% off) | Perfume: Buy 2 and get the 3rd at 50% off',
      ],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE storefront_announcements');
  }
}
