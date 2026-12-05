import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ShareWorkspaceContacts1765700000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE workspace_contact_links (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        module_key varchar(32) NOT NULL,
        source_id uuid NOT NULL,
        identity_id uuid NOT NULL,
        PRIMARY KEY (organization_id,module_key,source_id)
      );
      CREATE INDEX workspace_contact_identity_idx
        ON workspace_contact_links(organization_id,identity_id);
      CREATE VIEW workspace_contact_sources AS
      SELECT organization_id, 'barber'::varchar(32) AS module_key, id AS source_id,
        full_name AS display_name, NULL::varchar AS company, email, phone
      FROM barber_clients
      UNION ALL
      SELECT organization_id, 'developer'::varchar(32), id, name, company, email, phone
      FROM developer_clients WHERE NOT archived
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      'DROP VIEW workspace_contact_sources; DROP TABLE workspace_contact_links',
    );
  }
}
