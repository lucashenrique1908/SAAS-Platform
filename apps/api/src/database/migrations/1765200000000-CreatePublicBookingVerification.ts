import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePublicBookingVerification1765200000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public_booking_verifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        module_key varchar(32) NOT NULL,
        flow_hash char(64) NOT NULL,
        phone_digest char(64) NOT NULL,
        email_digest char(64) NOT NULL,
        phone_code_hash char(64) NOT NULL,
        email_code_hash char(64) NOT NULL,
        phone_attempts integer NOT NULL DEFAULT 0 CHECK(phone_attempts BETWEEN 0 AND 5),
        email_attempts integer NOT NULL DEFAULT 0 CHECK(email_attempts BETWEEN 0 AND 5),
        created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
        expires_at timestamptz NOT NULL,
        phone_verified_at timestamptz,
        email_verified_at timestamptz,
        UNIQUE (organization_id,module_key,flow_hash),
        UNIQUE (organization_id,module_key,id),
        FOREIGN KEY (organization_id,module_key)
          REFERENCES public_booking_pages(organization_id,module_key) ON DELETE CASCADE
      );
      CREATE INDEX ix_public_booking_verification_limits
        ON public_booking_verifications (organization_id,module_key,created_at);
      ALTER TABLE public_booking_records ADD COLUMN verified_identity_id uuid,
        ADD COLUMN last_recovery_at timestamptz,
        ADD CONSTRAINT fk_booking_verified_identity FOREIGN KEY (organization_id,module_key,verified_identity_id)
          REFERENCES public_booking_verifications(organization_id,module_key,id);
    `);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE public_booking_records, public_booking_verifications IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM public_booking_verifications)
        THEN RAISE EXCEPTION 'Public booking verification history must be retained'; END IF;
      END $$;
      ALTER TABLE public_booking_records DROP COLUMN last_recovery_at, DROP COLUMN verified_identity_id;
      DROP TABLE public_booking_verifications;
    `);
  }
}
