import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEnterpriseFinance1764700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE finance_categories (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        id uuid NOT NULL DEFAULT gen_random_uuid(),
        name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
        PRIMARY KEY (organization_id,id)
      );
      CREATE UNIQUE INDEX uq_finance_category_name
        ON finance_categories(organization_id, lower(name));

      CREATE TABLE finance_entries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL CONSTRAINT fk_finance_entries_retained_organization
          REFERENCES organizations(id) ON DELETE RESTRICT,
        module_key varchar(40),
        kind text NOT NULL CHECK (kind IN ('INCOME','EXPENSE')),
        status text NOT NULL CHECK (status IN ('SETTLED','PENDING')),
        amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 1000000000),
        currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        category_name varchar(80) NOT NULL,
        method_name varchar(80),
        notes varchar(500) NOT NULL,
        effective_at timestamptz NOT NULL,
        recorded_at timestamptz NOT NULL DEFAULT now(),
        actor_id uuid NOT NULL,
        request_key uuid NOT NULL,
        request_hash char(64) NOT NULL,
        voids_id uuid,
        UNIQUE (organization_id,id),
        UNIQUE (organization_id,request_key),
        UNIQUE (organization_id,voids_id),
        FOREIGN KEY (organization_id,voids_id)
          REFERENCES finance_entries(organization_id,id),
        CHECK (id IS DISTINCT FROM voids_id)
      );
      CREATE INDEX ix_finance_entries_period
        ON finance_entries(organization_id,effective_at DESC,id);

      CREATE VIEW finance_reporting_zones AS
        SELECT organization_id, timezone FROM barber_business_profiles;

      CREATE VIEW finance_movements AS
        SELECT e.organization_id, e.id, e.module_key, 'MANUAL'::text AS source,
          e.kind, CASE WHEN e.voids_id IS NOT NULL THEN 'REVERSAL'
            WHEN v.id IS NOT NULL THEN 'VOIDED' ELSE e.status END AS status,
          e.amount_cents, e.currency, e.category_name, e.method_name,
          e.notes, e.effective_at, e.recorded_at, e.actor_id, e.voids_id AS original_id
        FROM finance_entries e
        LEFT JOIN finance_entries v
          ON v.organization_id=e.organization_id AND v.voids_id=e.id
        UNION ALL
        SELECT m.organization_id, m.id, 'barber', 'BARBER_PAYMENT',
          CASE WHEN m.kind='REFUND' THEN 'REFUND' ELSE 'INCOME' END, 'SETTLED',
          m.amount_cents, m.currency, 'Serviços', m.method_name,
          ''::varchar(500), m.effective_at, m.recorded_at, m.actor_id, m.original_id
        FROM barber_payment_movements m
        UNION ALL
        SELECT a.organization_id, a.id, 'barber', 'BARBER_BALANCE',
          'INCOME', 'PENDING', balance.cents::integer, 'EUR', 'Serviços', NULL,
          '', a.starts_at, a.created_at, a.created_by_user_id, NULL
        FROM barber_appointments a
        CROSS JOIN LATERAL (
          SELECT greatest(0,coalesce(min(due_cents),a.price_cents_snapshot) -
            coalesce(sum(CASE WHEN kind='REFUND' THEN -amount_cents ELSE amount_cents END),0)) AS cents
          FROM barber_payment_movements m WHERE m.organization_id=a.organization_id
            AND m.appointment_id=a.id
        ) balance
        WHERE a.status <> 'CANCELLED' AND balance.cents > 0;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE finance_entries, finance_categories IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM finance_entries) OR EXISTS (SELECT 1 FROM finance_categories)
        THEN RAISE EXCEPTION 'Finance data must be retained'; END IF;
      END $$;
      DROP VIEW finance_movements, finance_reporting_zones;
      DROP TABLE finance_entries, finance_categories;
    `);
  }
}
