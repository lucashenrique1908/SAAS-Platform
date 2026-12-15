import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Receipts1765900011000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE provider_dispatch(provider text NOT NULL,reference text NOT NULL,organization_id uuid REFERENCES organizations ON DELETE CASCADE,channel text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(provider,reference));
 CREATE TABLE provider_receipt(provider text NOT NULL,reference text NOT NULL,state text NOT NULL,rank smallint NOT NULL,received_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(provider,reference,state));
 CREATE VIEW provider_latest AS SELECT DISTINCT ON(provider,reference) provider,reference,state,received_at FROM provider_receipt ORDER BY provider,reference,rank DESC,received_at DESC`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'DROP VIEW provider_latest;DROP TABLE provider_dispatch,provider_receipt',
    );
  }
}
