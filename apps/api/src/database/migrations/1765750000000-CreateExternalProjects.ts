import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateExternalProjects1765750000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE external_projects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL,
        kind varchar(40) NOT NULL,
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id,name)
      );
      CREATE TABLE external_project_credentials (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id uuid NOT NULL REFERENCES external_projects(id) ON DELETE CASCADE,
        digest char(64) NOT NULL UNIQUE,
        scopes text[] NOT NULL CHECK (scopes <@ ARRAY['events:read','events:write']::text[]),
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        last_used_at timestamptz
      );
      CREATE INDEX external_project_credentials_project_idx ON external_project_credentials(project_id);
      CREATE TABLE external_project_events (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        project_id uuid NOT NULL REFERENCES external_projects(id) ON DELETE CASCADE,
        external_id varchar(120) NOT NULL,
        kind varchar(40) NOT NULL,
        payload jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (project_id,external_id)
      );
      CREATE INDEX external_project_events_project_idx ON external_project_events(project_id,id DESC)
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM external_projects) THEN
          RAISE EXCEPTION 'External project history must be retained';
        END IF;
      END $$;
      DROP TABLE external_project_events,external_project_credentials,external_projects
    `);
  }
}
