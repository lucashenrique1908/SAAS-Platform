import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperRecruitmentPreferences1765660000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE developer_recruitment_preferences (
      organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
      recommendations boolean NOT NULL DEFAULT true
    )`);
  }
  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_recruitment_preferences IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_recruitment_preferences WHERE NOT recommendations)
        THEN RAISE EXCEPTION 'Workspace recruitment preferences must be retained'; END IF;
      END $$;
      DROP TABLE developer_recruitment_preferences;
    `);
  }
}
