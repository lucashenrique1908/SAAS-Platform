import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TrackDeveloperApplicationProgress1765560000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE developer_applications ADD COLUMN interview_on date;
      CREATE TABLE developer_application_stages (
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        application_id uuid NOT NULL REFERENCES developer_applications(id) ON DELETE CASCADE,
        previous_status text, status text NOT NULL,
        changed_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ix_developer_application_stages ON developer_application_stages(application_id,sequence DESC);
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      LOCK TABLE developer_applications, developer_application_stages IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM developer_application_stages)
          OR EXISTS (SELECT 1 FROM developer_applications WHERE interview_on IS NOT NULL)
        THEN RAISE EXCEPTION 'Application progress must be retained'; END IF;
      END $$;
      DROP TABLE developer_application_stages;
      ALTER TABLE developer_applications DROP COLUMN interview_on;
    `);
  }
}
