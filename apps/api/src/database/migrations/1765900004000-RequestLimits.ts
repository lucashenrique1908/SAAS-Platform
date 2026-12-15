import type { MigrationInterface, QueryRunner } from 'typeorm';
export class RequestLimits1765900004000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE request_limits (
 digest char(64) PRIMARY KEY,
 hits integer NOT NULL CHECK(hits>0),
 expires_at timestamptz NOT NULL
 );
 CREATE INDEX request_limits_expiry ON request_limits(expires_at)`);
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE request_limits');
  }
}
