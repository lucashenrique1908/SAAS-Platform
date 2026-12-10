import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperResumes1765510000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE developer_resumes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        profile_id uuid NOT NULL REFERENCES developer_profiles(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
        configuration jsonb NOT NULL,
        CONSTRAINT uq_developer_resume_slot UNIQUE (user_id, slot)
      );
      CREATE INDEX ix_developer_resumes_profile ON developer_resumes(profile_id);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE developer_resumes IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM developer_resumes)
        THEN RAISE EXCEPTION 'Saved developer resumes must be retained'; END IF;
      END $$;
      DROP TABLE developer_resumes;
    `);
  }
}
