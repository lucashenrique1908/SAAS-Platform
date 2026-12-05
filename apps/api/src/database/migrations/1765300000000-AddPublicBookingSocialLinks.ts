import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPublicBookingSocialLinks1765300000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public_booking_pages
        ADD COLUMN social_links jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD CONSTRAINT ck_public_booking_social_links
          CHECK (jsonb_typeof(social_links) = 'array' AND jsonb_array_length(social_links) <= 4);
    `);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE public_booking_pages IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM public_booking_pages WHERE social_links <> '[]'::jsonb)
        THEN RAISE EXCEPTION 'Public booking social links must be retained'; END IF;
      END $$;
      ALTER TABLE public_booking_pages DROP COLUMN social_links;
    `);
  }
}
