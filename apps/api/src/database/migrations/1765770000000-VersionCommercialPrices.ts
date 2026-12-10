import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VersionCommercialPrices1765770000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE commercial_price_versions (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        plan_code varchar(40) NOT NULL REFERENCES commercial_plans(code),
        period varchar(5) NOT NULL CHECK (period IN ('month','year')),
        amount_cents integer NOT NULL CHECK (amount_cents>=0),
        stripe_price_id text UNIQUE,
        effective_at timestamptz NOT NULL DEFAULT statement_timestamp()
      );
      CREATE INDEX commercial_price_versions_lookup
        ON commercial_price_versions(plan_code,period,id DESC);
      INSERT INTO commercial_price_versions(plan_code,period,amount_cents)
      SELECT code,'month',monthly_cents FROM commercial_plans WHERE monthly_cents IS NOT NULL
      UNION ALL
      SELECT code,'year',annual_cents FROM commercial_plans WHERE annual_cents IS NOT NULL;
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM commercial_price_versions WHERE stripe_price_id IS NOT NULL)
          OR EXISTS(SELECT 1 FROM commercial_price_versions GROUP BY plan_code,period HAVING count(*)>1)
        THEN RAISE EXCEPTION 'Commercial price history must be retained'; END IF;
      END $$;
      DROP TABLE commercial_price_versions;
    `);
  }
}
