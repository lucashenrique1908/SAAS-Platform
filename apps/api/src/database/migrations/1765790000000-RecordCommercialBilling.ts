import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RecordCommercialBilling1765790000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE commercial_stripe_accounts ADD COLUMN recurring_cents integer CHECK(recurring_cents>=0);
      CREATE TABLE commercial_billing_records (
        source_id text PRIMARY KEY,
        user_id uuid REFERENCES users(id) ON DELETE SET NULL,
        origin varchar(15) NOT NULL CHECK(origin IN ('stripe','private-plan')),
        kind varchar(10) NOT NULL CHECK(kind IN ('invoice','refund','receipt')),
        status varchar(20) NOT NULL,
        billed_cents integer NOT NULL CHECK(billed_cents>=0),
        paid_cents integer NOT NULL CHECK(paid_cents>=0),
        outstanding_cents integer NOT NULL CHECK(outstanding_cents>=0),
        occurred_at timestamptz NOT NULL,
        paid_at timestamptz,
        updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
      );
      CREATE INDEX commercial_billing_records_occurred
        ON commercial_billing_records(occurred_at DESC,source_id);
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM commercial_billing_records)
        THEN RAISE EXCEPTION 'Billing history must be retained'; END IF;
      END $$;
      DROP TABLE commercial_billing_records;
      ALTER TABLE commercial_stripe_accounts DROP COLUMN recurring_cents;
    `);
  }
}
