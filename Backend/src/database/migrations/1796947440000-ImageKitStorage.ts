import { MigrationInterface, QueryRunner } from 'typeorm';

export class ImageKitStorage1796947440000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE uploads ADD COLUMN imagekit_file_id varchar(128)');
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE uploads DROP COLUMN imagekit_file_id');
  }
}
