import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Checks1765900013000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      `CREATE TABLE maintenance_checks(run_id text PRIMARY KEY,period text NOT NULL CHECK(period IN ('weekly','monthly')),quality text NOT NULL,secrets_scan text NOT NULL,received_at timestamptz NOT NULL DEFAULT now())`,
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE maintenance_checks');
  }
}
