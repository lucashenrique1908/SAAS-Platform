import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBarberPreviousAppointmentTime1764300000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      'ALTER TABLE barber_notifications ADD COLUMN previous_start timestamptz',
    );
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM barber_notifications WHERE previous_start IS NOT NULL) THEN
          RAISE EXCEPTION 'Cannot remove persisted Barber rescheduling history';
        END IF;
      END $$;
      ALTER TABLE barber_notifications DROP COLUMN previous_start;
    `);
  }
}
