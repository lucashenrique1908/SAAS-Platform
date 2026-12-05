import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWorkspaceKind1765520000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE organizations
        ADD COLUMN workspace_kind varchar(16) NOT NULL DEFAULT 'business',
        ADD CONSTRAINT ck_organizations_workspace_kind
          CHECK (workspace_kind IN ('personal', 'business'));
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE organizations DROP COLUMN workspace_kind',
    );
  }
}
