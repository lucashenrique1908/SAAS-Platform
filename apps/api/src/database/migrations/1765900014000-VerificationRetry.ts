import type { MigrationInterface, QueryRunner } from 'typeorm';
export class VerificationRetry1765900014000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE verification_retry(
 reference text PRIMARY KEY,organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 flow_hash text NOT NULL,channel text NOT NULL CHECK(channel IN ('sms','whatsapp')),
 sender text NOT NULL,payload bytea,expires_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','claimed','accepted','unconfirmed','suppressed')),
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organization_id,flow_hash));
 CREATE INDEX verification_pending ON verification_retry(expires_at) WHERE state IN ('waiting','claimed')`);
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE verification_retry');
  }
}
