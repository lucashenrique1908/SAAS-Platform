import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBarberWebhookInbox1764400000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE barber_webhook_inbox (
        provider_id text PRIMARY KEY,
        event_type text NOT NULL,
        received_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX barber_webhook_inbox_received ON barber_webhook_inbox(received_at);
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM barber_webhook_inbox) THEN
          RAISE EXCEPTION 'Cannot remove pending Barber webhook events';
        END IF;
      END $$;
      DROP TABLE barber_webhook_inbox;
    `);
  }
}
