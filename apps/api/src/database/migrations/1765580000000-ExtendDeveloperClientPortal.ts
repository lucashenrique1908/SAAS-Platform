import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendDeveloperClientPortal1765580000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE developer_portal_messages (
        organization_id uuid NOT NULL, project_id uuid NOT NULL,
        id uuid NOT NULL DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
        author_id uuid, body varchar(2000) NOT NULL CHECK (btrim(body)<>''),
        PRIMARY KEY (organization_id,project_id,id),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE
      );
      CREATE INDEX ix_developer_portal_messages_recent ON developer_portal_messages(organization_id,project_id,created_at DESC,id);
      CREATE TABLE developer_portal_approvals (
        organization_id uuid NOT NULL, project_id uuid NOT NULL, delivery_id uuid NOT NULL,
        decision text NOT NULL CHECK (decision IN ('approved','changes_requested')),
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id,project_id,delivery_id)
          REFERENCES developer_work_deliveries(organization_id,project_id,id) ON DELETE CASCADE
      );
      CREATE INDEX ix_developer_portal_approvals_delivery ON developer_portal_approvals(organization_id,project_id,delivery_id,sequence DESC);
      CREATE TABLE developer_portal_documents (
        organization_id uuid NOT NULL, project_id uuid NOT NULL,
        id uuid NOT NULL DEFAULT gen_random_uuid(), name varchar(160) NOT NULL,
        content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 5242880),
        published boolean NOT NULL DEFAULT false,
        PRIMARY KEY (organization_id,project_id,id),
        FOREIGN KEY (organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE
      );
      ALTER TABLE developer_work_finance ADD COLUMN portal_shared boolean NOT NULL DEFAULT false;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_portal_messages,developer_portal_approvals,developer_portal_documents,developer_work_finance IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM developer_portal_messages)
          OR EXISTS (SELECT 1 FROM developer_portal_approvals)
          OR EXISTS (SELECT 1 FROM developer_portal_documents)
          OR EXISTS (SELECT 1 FROM developer_work_finance WHERE portal_shared)
        THEN RAISE EXCEPTION 'Developer client portal data must be retained'; END IF;
      END $$;
      ALTER TABLE developer_work_finance DROP COLUMN portal_shared;
      DROP TABLE developer_portal_messages,developer_portal_approvals,developer_portal_documents;
    `);
  }
}
