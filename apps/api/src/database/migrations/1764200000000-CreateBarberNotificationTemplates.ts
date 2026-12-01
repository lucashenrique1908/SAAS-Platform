import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBarberNotificationTemplates1764200000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE barber_notification_branding (
        organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
        content jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE barber_notification_templates (
        organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
        event_type text NOT NULL,
        subject varchar(180) NOT NULL,
        body text NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id,event_type)
      );
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM barber_notification_templates)
          OR EXISTS (SELECT 1 FROM barber_notification_branding) THEN
          RAISE EXCEPTION 'Cannot remove customized Barber notification templates';
        END IF;
      END $$;
      DROP TABLE barber_notification_templates;
      DROP TABLE barber_notification_branding;
    `);
  }
}
