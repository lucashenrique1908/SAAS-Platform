import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SeparatePrivatePlanAssignments1765820000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE commercial_plan_assignments (
        plan_code varchar(40) PRIMARY KEY REFERENCES commercial_plans(code) ON DELETE CASCADE,
        client_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        external_project_id uuid REFERENCES external_projects(id) ON DELETE RESTRICT
      );
      INSERT INTO commercial_plan_assignments(plan_code,client_id,external_project_id)
      SELECT code,client_id,external_project_id FROM commercial_plans WHERE client_id IS NOT NULL;
      ALTER TABLE commercial_plans DROP CONSTRAINT commercial_plan_private_association,
        DROP COLUMN client_id, DROP COLUMN external_project_id;
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE commercial_plans
        ADD COLUMN client_id uuid REFERENCES users(id) ON DELETE RESTRICT,
        ADD COLUMN external_project_id uuid REFERENCES external_projects(id) ON DELETE RESTRICT,
        ADD CONSTRAINT commercial_plan_private_association CHECK (
          (NOT is_public OR (client_id IS NULL AND external_project_id IS NULL))
          AND (external_project_id IS NULL OR client_id IS NOT NULL)
        );
      UPDATE commercial_plans p SET client_id=a.client_id,external_project_id=a.external_project_id
        FROM commercial_plan_assignments a WHERE a.plan_code=p.code;
      DROP TABLE commercial_plan_assignments;
    `);
  }
}
