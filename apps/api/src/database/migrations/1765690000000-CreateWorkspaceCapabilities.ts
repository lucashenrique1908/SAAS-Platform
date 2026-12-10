import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkspaceCapabilities1765690000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE workspace_capabilities (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        key varchar(48) NOT NULL,
        mode varchar(12) NOT NULL CHECK (mode IN ('active','blocked','read_only')),
        hidden boolean NOT NULL,
        position integer NOT NULL CHECK (position BETWEEN 0 AND 100),
        section varchar(16) NOT NULL CHECK (section IN ('shared','professional')),
        PRIMARY KEY (organization_id,key)
      )
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE workspace_capabilities');
  }
}
