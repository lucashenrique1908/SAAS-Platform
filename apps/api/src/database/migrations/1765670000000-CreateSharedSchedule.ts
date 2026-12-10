import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSharedSchedule1765670000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE schedule_reservations (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        source varchar(48) NOT NULL,
        source_id uuid NOT NULL,
        resource_id uuid NOT NULL,
        starts_at timestamptz NOT NULL,
        ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
        PRIMARY KEY (organization_id, source, source_id)
      );
      CREATE INDEX schedule_reservations_resource_time_idx
      ON schedule_reservations (organization_id, resource_id, starts_at, ends_at);
      INSERT INTO schedule_reservations (
        organization_id,source,source_id,resource_id,starts_at,ends_at
      )
      SELECT a.organization_id,'developer-interview',a.id,h.author_id,
        a.interview_at,a.interview_at + interval '30 minutes'
      FROM developer_recruitment_applications a
      CROSS JOIN LATERAL (
        SELECT author_id FROM developer_recruitment_history
        WHERE application_id=a.id AND stage='interview' AND author_id IS NOT NULL
        ORDER BY sequence DESC LIMIT 1
      ) h
      WHERE a.stage='interview' AND a.interview_at IS NOT NULL
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE schedule_reservations');
  }
}
