import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderEmailNotifications1797300000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE order_notification_settings (
      id varchar(32) PRIMARY KEY CHECK (id = 'main'),
      recipients text[] NOT NULL DEFAULT '{}' CHECK (cardinality(recipients) <= 10),
      enabled boolean NOT NULL DEFAULT true
    )`);
    await queryRunner.query(
      'INSERT INTO order_notification_settings(id, recipients, enabled) VALUES($1, $2, true)',
      ['main', ['info.zenith.perfume@gmail.com']],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE order_notification_settings');
  }
}
