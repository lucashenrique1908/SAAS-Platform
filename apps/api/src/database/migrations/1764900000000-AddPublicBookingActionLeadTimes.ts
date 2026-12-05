import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPublicBookingActionLeadTimes1764900000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public_booking_pages
        ADD COLUMN min_cancel_minutes integer NOT NULL DEFAULT 0
          CHECK (min_cancel_minutes BETWEEN 0 AND 10080),
        ADD COLUMN min_reschedule_minutes integer NOT NULL DEFAULT 0
          CHECK (min_reschedule_minutes BETWEEN 0 AND 10080)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE public_booking_pages IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM public_booking_pages
          WHERE min_cancel_minutes <> 0 OR min_reschedule_minutes <> 0
        ) THEN
          RAISE EXCEPTION 'Public booking action lead times must be retained';
        END IF;
      END $$;
      ALTER TABLE public_booking_pages
        DROP COLUMN min_reschedule_minutes,
        DROP COLUMN min_cancel_minutes
    `);
  }
}
