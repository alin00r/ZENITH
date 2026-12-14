import { MigrationInterface, QueryRunner } from 'typeorm';

export class ShortOrderNumbers1796947200000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE SEQUENCE order_reference_number START WITH 100001');
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP SEQUENCE order_reference_number');
  }
}
