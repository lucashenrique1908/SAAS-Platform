import type { MigrationInterface, QueryRunner } from 'typeorm';
export class LocalSettlement1765900007000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE settlement_simulations(
 organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 appointment_id uuid NOT NULL, professional_id uuid NOT NULL,
 model text NOT NULL, gross integer NOT NULL CHECK(gross>0), commission integer NOT NULL, processor integer NOT NULL,
 professional integer NOT NULL, establishment integer NOT NULL, state text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,appointment_id), CHECK(gross::bigint=commission::bigint+professional+establishment+processor));
 CREATE TABLE settlement_history(
 organization_id uuid NOT NULL, appointment_id uuid NOT NULL, state text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,appointment_id,state),
 FOREIGN KEY(organization_id,appointment_id) REFERENCES settlement_simulations ON DELETE CASCADE);
 CREATE TABLE payment_method_candidates(country char(2) PRIMARY KEY, methods text[] NOT NULL, changed_by uuid, changed_at timestamptz DEFAULT now());`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'DROP TABLE payment_method_candidates,settlement_history,settlement_simulations',
    );
  }
}
