import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkspaceNotifications1765720000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE workspace_notification_preferences (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        mentions_enabled boolean NOT NULL,
        PRIMARY KEY (organization_id,recipient_id)
      );
      CREATE TABLE workspace_notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_key varchar(160) NOT NULL,
        kind varchar(40) NOT NULL,
        read_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id,recipient_id,event_key)
      );
      CREATE INDEX workspace_notifications_recipient_idx
        ON workspace_notifications(organization_id,recipient_id,created_at DESC,id)
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      'DROP TABLE workspace_notifications,workspace_notification_preferences',
    );
  }
}
