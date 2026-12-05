import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFinanceSettlements1765570000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE finance_settlements (
        organization_id uuid NOT NULL, pending_id uuid NOT NULL, payment_id uuid NOT NULL,
        PRIMARY KEY (organization_id,payment_id),
        FOREIGN KEY (organization_id,pending_id) REFERENCES finance_entries(organization_id,id),
        FOREIGN KEY (organization_id,payment_id) REFERENCES finance_entries(organization_id,id),
        CHECK (pending_id <> payment_id)
      );
      CREATE INDEX ix_finance_settlements_pending ON finance_settlements(organization_id,pending_id);
      CREATE VIEW finance_open_balances AS
        SELECT e.organization_id,e.id,e.amount_cents-
          coalesce(sum(payment.amount_cents) FILTER (WHERE reversal.id IS NULL),0)::integer AS remaining
        FROM finance_entries e
        LEFT JOIN finance_settlements s ON s.organization_id=e.organization_id AND s.pending_id=e.id
        LEFT JOIN finance_entries payment ON payment.organization_id=s.organization_id AND payment.id=s.payment_id
        LEFT JOIN finance_entries reversal ON reversal.organization_id=payment.organization_id AND reversal.voids_id=payment.id
        WHERE e.status='PENDING' AND e.voids_id IS NULL
        GROUP BY e.organization_id,e.id,e.amount_cents;
      CREATE VIEW finance_balance_movements AS
        SELECT m.organization_id,m.id,m.module_key,m.source,m.kind,m.status,
          CASE WHEN m.status='PENDING' THEN coalesce(b.remaining,m.amount_cents) ELSE m.amount_cents END AS amount_cents,
          m.currency,m.category_name,m.method_name,m.notes,m.effective_at,m.recorded_at,m.actor_id,m.original_id
        FROM finance_movements m
        LEFT JOIN finance_open_balances b ON m.source='MANUAL' AND b.organization_id=m.organization_id AND b.id=m.id
        WHERE m.status<>'PENDING' OR b.remaining IS DISTINCT FROM 0;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE finance_settlements IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM finance_settlements)
        THEN RAISE EXCEPTION 'Finance settlement history must be retained'; END IF;
      END $$;
      DROP VIEW finance_balance_movements,finance_open_balances;
      DROP TABLE finance_settlements;
    `);
  }
}
