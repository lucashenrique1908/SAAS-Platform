import type { MigrationInterface, QueryRunner } from 'typeorm';
export class ConnectAccounts1765900003000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE connect_accounts(
 organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
 account_id text UNIQUE NOT NULL, charges boolean NOT NULL DEFAULT false,
 payouts boolean NOT NULL DEFAULT false, transfers boolean NOT NULL DEFAULT false,
 pending text[] NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE connect_events(id text PRIMARY KEY,account_id text NOT NULL,received_at timestamptz NOT NULL DEFAULT now());`);
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE connect_events, connect_accounts');
  }
}
