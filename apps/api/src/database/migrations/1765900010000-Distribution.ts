import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Distribution1765900010000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE connect_professional_accounts(
organization_id uuid REFERENCES organizations ON DELETE CASCADE, professional_id uuid, user_id uuid REFERENCES users ON DELETE CASCADE, account_id text UNIQUE NOT NULL, PRIMARY KEY(organization_id,professional_id));
ALTER TABLE connect_orders ADD model text NOT NULL DEFAULT 'central' CHECK(model IN ('central','individual','split')), ADD beneficiary text, ADD professional_id uuid, ADD professional_cents integer, ADD fee_due integer NOT NULL DEFAULT 0, ADD reconciliation text NOT NULL DEFAULT 'pending';
CREATE TABLE connect_movements(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,order_id uuid REFERENCES connect_orders ON DELETE CASCADE,kind text NOT NULL,ref text NOT NULL,amount integer NOT NULL,created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(order_id,kind,ref))`);
  }
  async down(r: QueryRunner) {
    await r.query(
      `DROP TABLE connect_movements,connect_professional_accounts;ALTER TABLE connect_orders DROP model,DROP beneficiary,DROP professional_id,DROP professional_cents,DROP fee_due,DROP reconciliation`,
    );
  }
}
