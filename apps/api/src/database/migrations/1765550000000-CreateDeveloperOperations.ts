import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperOperations1765550000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE developer_clients (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        id uuid NOT NULL DEFAULT gen_random_uuid(),
        name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
        company varchar(120), email varchar(320), phone varchar(40),
        notes text, archived boolean NOT NULL DEFAULT false,
        PRIMARY KEY (organization_id, id)
      );
      CREATE TABLE developer_work_projects (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        id uuid NOT NULL DEFAULT gen_random_uuid(),
        client_id uuid, name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
        description text, objective text, starts_on date, due_on date,
        status text NOT NULL CHECK (status IN ('planned','active','review','completed','suspended','cancelled','archived')),
        budget_cents integer CHECK (budget_cents BETWEEN 0 AND 1000000000),
        progress smallint NOT NULL CHECK (progress BETWEEN 0 AND 100),
        PRIMARY KEY (organization_id, id),
        FOREIGN KEY (organization_id, client_id) REFERENCES developer_clients(organization_id,id),
        CHECK (starts_on IS NULL OR due_on IS NULL OR starts_on <= due_on)
      );
      CREATE INDEX ix_developer_work_projects_client ON developer_work_projects(organization_id,client_id);
      CREATE TABLE developer_work_members (
        organization_id uuid NOT NULL, project_id uuid NOT NULL, user_id uuid NOT NULL,
        PRIMARY KEY (organization_id,project_id,user_id),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE,
        FOREIGN KEY (user_id,organization_id) REFERENCES organization_memberships(user_id,organization_id) ON DELETE CASCADE
      );
      CREATE INDEX ix_developer_work_members_user ON developer_work_members(user_id,organization_id);
      CREATE TABLE developer_work_tasks (
        organization_id uuid NOT NULL, project_id uuid NOT NULL,
        id uuid NOT NULL DEFAULT gen_random_uuid(), assignee_id uuid,
        title varchar(160) NOT NULL CHECK (btrim(title) <> ''), description text, due_on date,
        status text NOT NULL CHECK (status IN ('backlog','active','review','done')),
        priority text NOT NULL CHECK (priority IN ('low','normal','high')),
        position integer NOT NULL CHECK (position >= 0),
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id,project_id,id),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id,project_id,assignee_id)
          REFERENCES developer_work_members(organization_id,project_id,user_id) ON DELETE SET NULL (assignee_id)
      );
      CREATE TABLE developer_work_history (
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        organization_id uuid NOT NULL, project_id uuid NOT NULL, actor_id uuid NOT NULL,
        event text NOT NULL, details jsonb NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE
      );
      CREATE INDEX ix_developer_work_history_project ON developer_work_history(organization_id,project_id,sequence DESC);
      CREATE TABLE developer_work_finance (
        organization_id uuid NOT NULL, project_id uuid NOT NULL, entry_id uuid NOT NULL,
        linked_by uuid NOT NULL, linked_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id,entry_id),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id,entry_id) REFERENCES finance_entries(organization_id,id)
      );
      CREATE INDEX ix_developer_work_finance_project ON developer_work_finance(organization_id,project_id);
      CREATE TABLE developer_work_portals (
        organization_id uuid NOT NULL, project_id uuid NOT NULL,
        token_hash char(64) NOT NULL UNIQUE, expires_at timestamptz NOT NULL,
        PRIMARY KEY (organization_id,project_id),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE
      );
      CREATE TABLE developer_work_deliveries (
        organization_id uuid NOT NULL, project_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
        title varchar(160) NOT NULL CHECK (btrim(title) <> ''), due_on date, published boolean NOT NULL,
        PRIMARY KEY (organization_id,project_id,id),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE
      );
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      LOCK TABLE developer_clients, developer_work_projects IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM developer_clients) OR EXISTS (SELECT 1 FROM developer_work_projects)
        THEN RAISE EXCEPTION 'Developer operational data must be retained'; END IF;
      END $$;
      DROP TABLE developer_work_deliveries, developer_work_portals, developer_work_finance,
        developer_work_history, developer_work_tasks, developer_work_members,
        developer_work_projects, developer_clients;
    `);
  }
}
