import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBarberNotificationSettings1764000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE barber_notification_settings (
        organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
        enabled boolean NOT NULL DEFAULT false,
        require_client_email boolean NOT NULL DEFAULT false,
        retention_days integer NOT NULL DEFAULT 90 CHECK (retention_days IN (30,90,180,365)),
        event_types text[] NOT NULL DEFAULT '{}',
        reminder_minutes integer[] NOT NULL DEFAULT '{1440,60}',
        daily_summary_time varchar(5),
        updated_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE barber_notification_preferences (
        organization_id uuid NOT NULL,
        professional_id uuid NOT NULL,
        event_types text[] NOT NULL DEFAULT '{}',
        updated_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id, professional_id),
        FOREIGN KEY (organization_id, professional_id) REFERENCES barber_professionals(organization_id,id) ON DELETE CASCADE
      );
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM barber_notification_settings)
          OR EXISTS (SELECT 1 FROM barber_notification_preferences) THEN
          RAISE EXCEPTION 'Cannot remove persisted Barber notification settings';
        END IF;
      END $$;
      DROP TABLE barber_notification_preferences;
      DROP TABLE barber_notification_settings;
    `);
  }
}
