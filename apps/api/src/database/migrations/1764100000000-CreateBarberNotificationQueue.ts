import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBarberNotificationQueue1764100000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE barber_notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        appointment_id uuid,
        client_id uuid,
        professional_id uuid,
        event_type text NOT NULL,
        channel text NOT NULL DEFAULT 'EMAIL' CHECK (channel = 'EMAIL'),
        status text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','PROCESSING','SENT','DELIVERED','FAILED','SKIPPED','CANCELLED')),
        event_key text NOT NULL UNIQUE,
        due_at timestamptz NOT NULL,
        lease_token uuid,
        lease_until timestamptz,
        attempts integer NOT NULL DEFAULT 0,
        provider_id text UNIQUE,
        reason text,
        parent_id uuid REFERENCES barber_notifications(id) ON DELETE SET NULL,
        appointment_start timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX barber_notifications_ready ON barber_notifications(due_at, id) WHERE status IN ('QUEUED','PROCESSING');
      CREATE INDEX barber_notifications_history ON barber_notifications(organization_id, created_at DESC, id);
      CREATE INDEX barber_notifications_appointment ON barber_notifications(organization_id, appointment_id);
      CREATE TABLE barber_notification_attempts (
        notification_id uuid NOT NULL REFERENCES barber_notifications(id) ON DELETE CASCADE,
        attempt integer NOT NULL,
        result text NOT NULL,
        recorded_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (notification_id, attempt)
      );
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM barber_notifications) THEN
          RAISE EXCEPTION 'Cannot remove persisted Barber notification history';
        END IF;
      END $$;
      DROP TABLE barber_notification_attempts;
      DROP TABLE barber_notifications;
    `);
  }
}
