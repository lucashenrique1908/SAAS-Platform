import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkspaceMeetings1765710000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE workspace_meetings (
        id uuid PRIMARY KEY,
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        organizer_id uuid REFERENCES users(id) ON DELETE SET NULL,
        title varchar(140) NOT NULL,
        starts_at timestamptz NOT NULL,
        ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
        cancelled_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id,id)
      );
      CREATE INDEX workspace_meetings_time_idx ON workspace_meetings(organization_id,starts_at)
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE workspace_meetings');
  }
}
