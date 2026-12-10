import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeveloperTeamsAndVacancyRequirements1765650000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE developer_teams (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        id uuid NOT NULL DEFAULT gen_random_uuid(),name varchar(120) NOT NULL,
        archived boolean NOT NULL DEFAULT false,PRIMARY KEY (organization_id,id)
      );
      CREATE UNIQUE INDEX uq_developer_team_name ON developer_teams(organization_id,lower(name));
      CREATE TABLE developer_team_members (
        organization_id uuid NOT NULL,team_id uuid NOT NULL,user_id uuid NOT NULL,
        PRIMARY KEY(organization_id,team_id,user_id),
        FOREIGN KEY(organization_id,team_id) REFERENCES developer_teams(organization_id,id) ON DELETE CASCADE,
        FOREIGN KEY(user_id,organization_id) REFERENCES organization_memberships(user_id,organization_id) ON DELETE CASCADE
      );
      ALTER TABLE developer_vacancies
        ADD COLUMN requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
        ADD CHECK(jsonb_typeof(requirements)='object');
    `);
  }
  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_teams,developer_vacancies IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_teams)
          OR EXISTS(SELECT 1 FROM developer_vacancies WHERE requirements<>'{}'::jsonb)
        THEN RAISE EXCEPTION 'Teams and vacancy requirements must be retained'; END IF;
      END $$;
      DROP TABLE developer_team_members,developer_teams;
      ALTER TABLE developer_vacancies DROP COLUMN requirements;
    `);
  }
}
