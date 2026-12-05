import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPublicBookingProfessionalChoice1765400000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public_booking_pages
        ADD COLUMN professional_choice text NOT NULL DEFAULT 'REQUIRED',
        ADD CONSTRAINT ck_public_booking_professional_choice
          CHECK (professional_choice IN ('REQUIRED','AUTO','OPTIONAL'));
    `);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE public_booking_pages IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM public_booking_pages WHERE professional_choice <> 'REQUIRED')
        THEN RAISE EXCEPTION 'Public professional choice settings must be retained'; END IF;
      END $$;
      ALTER TABLE public_booking_pages DROP COLUMN professional_choice;
    `);
  }
}
