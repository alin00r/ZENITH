import { MigrationInterface, QueryRunner } from 'typeorm';

export class CleanPromotionText1797128400000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE storefront_announcements
       SET announcement_ar = $1
       WHERE id = $2 AND announcement_ar = $3`,
      [
        'عروض ZENITH لشهر 12 جاهزة ليكم | عروض المسك: القطعة بـ 150 ج. عرض الـ 4 أنواع بـ 480 ج بدلًا من 600 ج (خصم 20%) | عروض البرفيوم: اشتري 2 واحصلي على الثالثة بخصم 50%',
        'main',
        '❤️ عروض ZENITH لشهر 12 جاهزة ليكم | 🔹 عروض المسك: القطعة بـ 150 ج. عرض الـ 4 أنواع بـ 480 ج بدلًا من 600 ج (خصم 20%) | 🔹 عروض البرفيوم: اشتري 2 واحصلي على الثالثة بخصم 50% 😍',
      ],
    );
    await queryRunner.query(
      `UPDATE storefront_announcements
       SET announcement_en = $1
       WHERE id = $2 AND announcement_en = $3`,
      [
        'ZENITH December offers are here | Musk: EGP 150 per piece. Get 4 for EGP 480 instead of EGP 600 (20% off) | Perfume: Buy 2 and get the 3rd at 50% off',
        'main',
        '❤️ ZENITH December offers are here | 🔹 Musk: EGP 150 per piece. Get 4 for EGP 480 instead of EGP 600 (20% off) | 🔹 Perfume: Buy 2 and get the 3rd at 50% off 😍',
      ],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('SELECT 1');
  }
}
