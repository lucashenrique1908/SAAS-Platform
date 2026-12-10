import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperRecruitmentCommunication1765620000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE developer_profiles ADD COLUMN recruitment_contact boolean NOT NULL DEFAULT false;
      CREATE TABLE developer_recruitment_invites (
        organization_id uuid NOT NULL,vacancy_id uuid NOT NULL,recipient_profile_id uuid NOT NULL REFERENCES developer_profiles(id) ON DELETE CASCADE,
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), state text NOT NULL CHECK(state IN ('pending','accepted','declined')),
        message varchar(1000) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id,vacancy_id,recipient_profile_id),
        FOREIGN KEY (organization_id,vacancy_id) REFERENCES developer_vacancies(organization_id,id) ON DELETE CASCADE
      );
      CREATE INDEX ix_developer_recruitment_invites_recipient ON developer_recruitment_invites(recipient_profile_id,created_at DESC);
      CREATE TABLE developer_recruitment_messages (
        application_id uuid NOT NULL REFERENCES developer_recruitment_applications(id) ON DELETE CASCADE,
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL,
        audience text NOT NULL CHECK(audience IN ('candidate','recruitment')),body varchar(2000) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ix_developer_recruitment_messages_application ON developer_recruitment_messages(application_id,created_at DESC,id);
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_recruitment_invites,developer_recruitment_messages,developer_profiles IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_recruitment_invites) OR EXISTS(SELECT 1 FROM developer_recruitment_messages)
          OR EXISTS(SELECT 1 FROM developer_profiles WHERE recruitment_contact)
        THEN RAISE EXCEPTION 'Recruitment communication history and preferences must be retained'; END IF;
      END $$;
      DROP TABLE developer_recruitment_messages,developer_recruitment_invites;
      ALTER TABLE developer_profiles DROP COLUMN recruitment_contact;
    `);
  }
}
