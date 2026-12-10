import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperCommercialDocuments1765630000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE developer_commercial_documents (
        organization_id uuid NOT NULL,project_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
        proposal_id uuid,attachment_id uuid,kind text NOT NULL CHECK(kind IN ('proposal','quote','contract')),
        title varchar(160) NOT NULL,scope text NOT NULL,terms text NOT NULL,
        valid_until date,starts_on date,ends_on date,
        state text NOT NULL CHECK(state IN ('draft','sent','accepted','rejected','active','completed','cancelled','archived')),
        currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),items jsonb NOT NULL,
        discount_cents integer NOT NULL CHECK(discount_cents>=0), total_cents integer NOT NULL CHECK(total_cents>=0),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(organization_id,project_id,id),
        FOREIGN KEY(organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE,
        FOREIGN KEY(organization_id,project_id,proposal_id) REFERENCES developer_commercial_documents(organization_id,project_id,id),
        FOREIGN KEY(organization_id,project_id,attachment_id) REFERENCES developer_portal_documents(organization_id,project_id,id),
        CHECK(starts_on IS NULL OR ends_on IS NULL OR starts_on<=ends_on)
      );
      CREATE TABLE developer_commercial_history (
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        organization_id uuid NOT NULL,project_id uuid NOT NULL,document_id uuid NOT NULL,
        actor_id uuid NOT NULL,state text NOT NULL,total_cents integer NOT NULL,
        recorded_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id,project_id,document_id) REFERENCES developer_commercial_documents(organization_id,project_id,id) ON DELETE CASCADE
      );
      CREATE INDEX ix_developer_commercial_history ON developer_commercial_history(organization_id,project_id,document_id,sequence DESC);
    `);
  }
  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_commercial_documents IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_commercial_documents)
        THEN RAISE EXCEPTION 'Commercial documents must be retained'; END IF;
      END $$;
      DROP TABLE developer_commercial_history,developer_commercial_documents;
    `);
  }
}
