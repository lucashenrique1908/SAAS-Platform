import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ExposePublicBookingAppointmentStates1765680000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE VIEW public_booking_appointment_states AS
      SELECT organization_id, 'barber'::varchar(32) AS module_key,
        id, starts_at, ends_at, status, booking_pending_until
      FROM barber_appointments
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP VIEW public_booking_appointment_states');
  }
}
