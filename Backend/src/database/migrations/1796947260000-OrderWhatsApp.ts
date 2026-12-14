import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrderWhatsApp1796947260000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE order_whatsapp (
      order_id uuid PRIMARY KEY REFERENCES orders(id),
      consent_at timestamptz NOT NULL DEFAULT now(),
      attempts integer NOT NULL DEFAULT 0,
      next_attempt_at timestamptz NOT NULL DEFAULT now(),
      accepted_at timestamptz,
      provider_message_id varchar(250),
      last_error varchar(40)
    )`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE order_whatsapp');
  }
}
