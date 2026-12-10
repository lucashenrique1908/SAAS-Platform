import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DescribePrivatePlans1765780000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE commercial_plans
        ADD COLUMN description varchar(500) NOT NULL DEFAULT '',
        ADD COLUMN client_id uuid REFERENCES users(id) ON DELETE RESTRICT,
        ADD COLUMN external_project_id uuid REFERENCES external_projects(id) ON DELETE RESTRICT,
        ADD CONSTRAINT commercial_plan_private_association
          CHECK ((NOT is_public OR (client_id IS NULL AND external_project_id IS NULL))
             AND (external_project_id IS NULL OR client_id IS NOT NULL));
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM commercial_plans WHERE client_id IS NOT NULL OR description<>'')
        THEN RAISE EXCEPTION 'Private plan details must be retained'; END IF;
      END $$;
      ALTER TABLE commercial_plans DROP CONSTRAINT commercial_plan_private_association,
        DROP COLUMN description, DROP COLUMN client_id,DROP COLUMN external_project_id;
    `);
  }
}
