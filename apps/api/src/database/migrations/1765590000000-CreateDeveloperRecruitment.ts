import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperRecruitment1765590000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE developer_vacancies (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        id uuid NOT NULL DEFAULT gen_random_uuid(), title varchar(160) NOT NULL,
        description text NOT NULL, location varchar(160), modality varchar(16) NOT NULL,
        contract_kind varchar(40) NOT NULL, skills jsonb NOT NULL DEFAULT '[]',
        closes_on date,
        state text NOT NULL CHECK (state IN ('draft','published','closed','archived')),
        recommendations boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id,id)
      );
      CREATE UNIQUE INDEX uq_developer_vacancy_id ON developer_vacancies(id);
      CREATE INDEX ix_developer_published_vacancies ON developer_vacancies(updated_at DESC,id) WHERE state='published';
      CREATE TABLE developer_recruitment_applications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL, vacancy_id uuid NOT NULL, applicant_workspace uuid NOT NULL,
        applicant_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        submission jsonb NOT NULL,
        stage text NOT NULL CHECK (stage IN ('received','screening','interview','approved','rejected','withdrawn')),
        interview_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id,vacancy_id) REFERENCES developer_vacancies(organization_id,id) ON DELETE CASCADE,
        UNIQUE (organization_id,vacancy_id,applicant_id)
      );
      CREATE INDEX ix_developer_recruitment_inbox ON developer_recruitment_applications(applicant_id,applicant_workspace,created_at DESC);
      CREATE TABLE developer_recruitment_history (
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        application_id uuid NOT NULL REFERENCES developer_recruitment_applications(id) ON DELETE CASCADE,
        author_id uuid NOT NULL, stage text NOT NULL, interview_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ix_developer_recruitment_history ON developer_recruitment_history(application_id,sequence DESC);
      CREATE TABLE developer_recruitment_notes (
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        application_id uuid NOT NULL REFERENCES developer_recruitment_applications(id) ON DELETE CASCADE,
        author_id uuid NOT NULL, note varchar(3000) NOT NULL,
        score smallint CHECK (score BETWEEN 1 AND 5), created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ix_developer_recruitment_notes ON developer_recruitment_notes(application_id,sequence DESC);
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_vacancies IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_vacancies)
        THEN RAISE EXCEPTION 'Recruitment history must be retained'; END IF;
      END $$;
      DROP TABLE developer_recruitment_notes,developer_recruitment_history,developer_recruitment_applications,developer_vacancies;
    `);
  }
}
