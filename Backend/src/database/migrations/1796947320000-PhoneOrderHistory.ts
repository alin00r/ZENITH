import { MigrationInterface, QueryRunner } from 'typeorm';

export class PhoneOrderHistory1796947320000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE INDEX orders_phone_date ON orders(phone,created_at DESC,id DESC)');
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX orders_phone_date');
  }
}
