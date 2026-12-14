import { MigrationInterface, QueryRunner } from 'typeorm';

export class CustomerReviews1796947380000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE customer_reviews (
      id uuid PRIMARY KEY, customer_name varchar(100) NOT NULL DEFAULT '', text varchar(1000) NOT NULL DEFAULT '',
      upload_id uuid NOT NULL REFERENCES uploads(id), poster_upload_id uuid REFERENCES uploads(id),
      active boolean NOT NULL DEFAULT false, display_order integer NOT NULL DEFAULT 0 CHECK(display_order BETWEEN 0 AND 1000),
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    ); CREATE INDEX customer_reviews_display ON customer_reviews(active,display_order,created_at);`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE customer_reviews');
  }
}
