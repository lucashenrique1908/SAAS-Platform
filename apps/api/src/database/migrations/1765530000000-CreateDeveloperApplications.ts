import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperApplications1765530000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE developer_applications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        profile_id uuid NOT NULL REFERENCES developer_profiles(id) ON DELETE CASCADE,
        resume_id uuid REFERENCES developer_resumes(id) ON DELETE SET NULL,
        company varchar(120) NOT NULL,
        title varchar(160) NOT NULL,
        opportunity_url varchar(2048),
        location varchar(160),
        modality varchar(16) CHECK (modality IN ('onsite', 'hybrid', 'remote')),
        applied_on date,
        status varchar(20) NOT NULL CHECK (status IN
          ('saved', 'applied', 'under_review', 'interview', 'offer', 'rejected', 'withdrawn')),
        notes text,
        next_steps text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ix_developer_applications_profile_updated
        ON developer_applications(profile_id, updated_at DESC, id);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE developer_applications IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM developer_applications)
        THEN RAISE EXCEPTION 'Developer applications must be retained'; END IF;
      END $$;
      DROP TABLE developer_applications;
    `);
  }
}
