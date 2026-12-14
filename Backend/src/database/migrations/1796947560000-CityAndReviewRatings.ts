import { MigrationInterface, QueryRunner } from 'typeorm';

export class CityAndReviewRatings1796947560000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE orders ADD COLUMN city varchar(100);
      ALTER TABLE customer_reviews ALTER COLUMN upload_id DROP NOT NULL;
      ALTER TABLE customer_reviews ADD COLUMN rating integer CHECK(rating BETWEEN 1 AND 5);
      ALTER TABLE customer_reviews ADD COLUMN source varchar(10) NOT NULL DEFAULT 'ADMIN' CHECK(source IN ('ADMIN','CUSTOMER'));
      ALTER TABLE customer_reviews ADD CONSTRAINT review_content CHECK(upload_id IS NOT NULL OR length(trim(text)) >= 10);
      ALTER TABLE customer_reviews ADD CONSTRAINT review_poster CHECK(poster_upload_id IS NULL OR upload_id IS NOT NULL);`);
  }
  async down(q: QueryRunner): Promise<void> {
    // Text submissions and saved delivery details must survive a code rollback.
    await q.query('SELECT 1');
  }
}
