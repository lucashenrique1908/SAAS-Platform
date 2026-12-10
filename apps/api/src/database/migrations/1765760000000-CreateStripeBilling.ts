import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStripeBilling1765760000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE commercial_stripe_accounts (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        customer_id varchar(80) UNIQUE NOT NULL,
        subscription_id varchar(80) UNIQUE,
        status varchar(32) NOT NULL DEFAULT 'free',
        interval varchar(8) CHECK (interval IN ('month','year')),
        renews_until timestamptz,
        grace_since timestamptz,
        cancel_scheduled boolean NOT NULL DEFAULT false,
        checkout_session_id varchar(100),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE commercial_stripe_events (
        id varchar(100) PRIMARY KEY,
        event_type varchar(100) NOT NULL,
        processed_at timestamptz NOT NULL DEFAULT now()
      )
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM commercial_stripe_accounts) OR EXISTS(SELECT 1 FROM commercial_stripe_events) THEN
          RAISE EXCEPTION 'Stripe billing records must be retained';
        END IF;
      END $$;
      DROP TABLE commercial_stripe_events,commercial_stripe_accounts
    `);
  }
}
