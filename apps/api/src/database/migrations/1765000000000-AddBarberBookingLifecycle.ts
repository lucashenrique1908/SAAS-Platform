import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBarberBookingLifecycle1765000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE barber_appointments
        ADD COLUMN booking_pending_until timestamptz,
        ADD COLUMN no_show_at timestamptz,
        ADD COLUMN no_show_by_user_id uuid,
        DROP CONSTRAINT barber_appointments_status_check,
        ADD CONSTRAINT barber_appointments_status_check
          CHECK (status IN ('PENDING','CONFIRMED','COMPLETED','CANCELLED','EXPIRED','NO_SHOW')),
        ADD CONSTRAINT barber_appointments_no_show_audit_check
          CHECK ((status = 'NO_SHOW' AND no_show_at IS NOT NULL AND no_show_by_user_id IS NOT NULL)
            OR (status <> 'NO_SHOW' AND no_show_at IS NULL AND no_show_by_user_id IS NULL));

      ALTER TABLE public_booking_records
        DROP CONSTRAINT public_booking_records_status_check,
        ADD CONSTRAINT public_booking_records_status_check
          CHECK (status IN ('PENDING','CONFIRMED','COMPLETED','CANCELLED','EXPIRED','NO_SHOW'));

      CREATE FUNCTION revoke_terminal_barber_booking() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.module_key = 'barber' AND NEW.status IN ('EXPIRED','NO_SHOW') THEN
          NEW.revoked_at := coalesce(NEW.revoked_at, statement_timestamp());
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER before_terminal_barber_booking
        BEFORE UPDATE OF status ON public_booking_records
        FOR EACH ROW EXECUTE FUNCTION revoke_terminal_barber_booking();

      CREATE INDEX ix_barber_expiring_bookings ON barber_appointments
        (booking_pending_until,organization_id) WHERE status = 'PENDING' AND booking_pending_until IS NOT NULL;

      UPDATE barber_appointments a
      SET booking_pending_until = least(a.starts_at, greatest(b.created_at, a.updated_at) + interval '30 minutes')
      FROM public_booking_records b
      WHERE b.organization_id = a.organization_id AND b.module_key = 'barber'
        AND b.appointment_id = a.id AND a.status = 'PENDING';
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE barber_appointments, public_booking_records IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM barber_appointments
          WHERE status IN ('EXPIRED','NO_SHOW') OR booking_pending_until IS NOT NULL)
          OR EXISTS(SELECT 1 FROM public_booking_records WHERE status IN ('EXPIRED','NO_SHOW'))
        THEN RAISE EXCEPTION 'Barber booking lifecycle data must be retained'; END IF;
      END $$;

      DROP TRIGGER before_terminal_barber_booking ON public_booking_records;
      DROP FUNCTION revoke_terminal_barber_booking();
      DROP INDEX ix_barber_expiring_bookings;
      ALTER TABLE barber_appointments
        DROP CONSTRAINT barber_appointments_no_show_audit_check,
        DROP CONSTRAINT barber_appointments_status_check,
        ADD CONSTRAINT barber_appointments_status_check
          CHECK (status IN ('PENDING','CONFIRMED','COMPLETED','CANCELLED')),
        DROP COLUMN booking_pending_until,
        DROP COLUMN no_show_at,
        DROP COLUMN no_show_by_user_id;

      ALTER TABLE public_booking_records
        DROP CONSTRAINT public_booking_records_status_check,
        ADD CONSTRAINT public_booking_records_status_check
          CHECK (status IN ('PENDING','CONFIRMED','COMPLETED','CANCELLED'));
    `);
  }
}
