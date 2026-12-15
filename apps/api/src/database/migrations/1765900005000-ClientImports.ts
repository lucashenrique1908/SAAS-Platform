import type { MigrationInterface, QueryRunner } from 'typeorm';
export class ClientImports1765900005000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE client_imports(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES users(id) ON DELETE SET NULL, digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), confirmed_at timestamptz, undone_at timestamptz,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 500), client_ids uuid[] NOT NULL DEFAULT '{}', fingerprints text[] NOT NULL DEFAULT '{}');
 CREATE INDEX client_imports_org ON client_imports(organization_id,created_at DESC)`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE client_imports');
  }
}
