import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RecordIntegrationFailures1765830000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE organizations ADD COLUMN administratively_suspended boolean NOT NULL DEFAULT false;
      UPDATE commercial_plans SET limits=jsonb_set(limits,ARRAY['projectCredentials'],'20')
      WHERE NOT (limits ? 'projectCredentials');
      CREATE TABLE external_project_errors (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        project_id uuid NOT NULL REFERENCES external_projects(id) ON DELETE CASCADE,
        correlation_id uuid NOT NULL UNIQUE,
        category varchar(30) NOT NULL,
        status smallint NOT NULL CHECK(status BETWEEN 400 AND 599),
        created_at timestamptz NOT NULL DEFAULT statement_timestamp()
      );
      CREATE INDEX external_project_errors_recent ON external_project_errors(project_id,id DESC);
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`DO $$ BEGIN
      IF EXISTS(SELECT 1 FROM external_project_errors) THEN
        RAISE EXCEPTION 'Integration error history must be retained';
      END IF;
      IF EXISTS(SELECT 1 FROM organizations WHERE administratively_suspended) THEN
        RAISE EXCEPTION 'Administrative suspensions must be retained';
      END IF;
    END $; DROP TABLE external_project_errors;
    ALTER TABLE organizations DROP COLUMN administratively_suspended;
    UPDATE commercial_plans SET limits=limits-'projectCredentials';`);
  }
}
