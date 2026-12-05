import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePublicBooking1764800000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE barber_appointments ALTER COLUMN created_by_user_id DROP NOT NULL;

      CREATE TABLE public_booking_pages (
        organization_id uuid NOT NULL,
        module_key varchar(32) NOT NULL,
        enabled boolean NOT NULL DEFAULT false,
        confirmation text NOT NULL DEFAULT 'AUTO' CHECK (confirmation IN ('AUTO','MANUAL')),
        min_lead_minutes integer NOT NULL CHECK (min_lead_minutes BETWEEN 0 AND 10080),
        max_lead_days integer NOT NULL CHECK (max_lead_days BETWEEN 1 AND 90),
        service_ids uuid[] NOT NULL,
        professional_ids uuid[] NOT NULL,
        show_email boolean NOT NULL DEFAULT false,
        allow_cancel boolean NOT NULL DEFAULT false,
        allow_reschedule boolean NOT NULL DEFAULT false,
        display_name varchar(120) NOT NULL,
        description varchar(500) NOT NULL,
        contact varchar(120) NOT NULL,
        logo_url varchar(500) NOT NULL,
        accent_color char(7) NOT NULL CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
        confirmation_message varchar(500) NOT NULL,
        CHECK (min_lead_minutes < max_lead_days * 1440),
        PRIMARY KEY (organization_id,module_key),
        FOREIGN KEY (organization_id,module_key) REFERENCES organization_modules(organization_id,key) ON DELETE CASCADE
      );
      CREATE TABLE public_booking_records (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        module_key varchar(32) NOT NULL,
        appointment_id uuid NOT NULL,
        phone_hash char(64) NOT NULL,
        local_day date NOT NULL,
        status text NOT NULL CHECK (status IN ('PENDING','CONFIRMED','COMPLETED','CANCELLED')),
        token_hash char(64) NOT NULL UNIQUE,
        request_key uuid NOT NULL,
        request_hash char(64) NOT NULL,
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id,module_key,appointment_id),
        UNIQUE (organization_id,module_key,request_key),
        FOREIGN KEY (organization_id,module_key) REFERENCES public_booking_pages(organization_id,module_key) ON DELETE CASCADE
      );
      CREATE INDEX ix_public_booking_active_count
        ON public_booking_records (organization_id,phone_hash,local_day)
        WHERE status IN ('PENDING','CONFIRMED');

      CREATE FUNCTION sync_barber_public_booking() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE booking public_booking_records%ROWTYPE;
      DECLARE zone text;
      DECLARE new_day date;
      BEGIN
        SELECT * INTO booking FROM public_booking_records
          WHERE organization_id=OLD.organization_id AND module_key='barber' AND appointment_id=OLD.id;
        IF NOT FOUND THEN RETURN NULL; END IF;
        IF TG_OP='DELETE' THEN
          UPDATE public_booking_records SET status='CANCELLED',revoked_at=coalesce(revoked_at,now())
            WHERE id=booking.id;
          RETURN NULL;
        END IF;
        SELECT timezone INTO zone FROM barber_business_profiles WHERE organization_id=NEW.organization_id;
        new_day := (NEW.starts_at AT TIME ZONE coalesce(zone,'Europe/Lisbon'))::date;
        IF NEW.status IN ('PENDING','CONFIRMED') AND new_day<>booking.local_day THEN
          PERFORM pg_advisory_xact_lock(hashtextextended(
            'public-booking-count:'||booking.organization_id||':'||booking.phone_hash||':'||new_day,0));
          IF (SELECT count(*) FROM public_booking_records WHERE organization_id=booking.organization_id
              AND phone_hash=booking.phone_hash AND local_day=new_day
              AND status IN ('PENDING','CONFIRMED') AND id<>booking.id)>=2 THEN
            RAISE EXCEPTION 'Public booking limit exceeded' USING ERRCODE='23514',CONSTRAINT='ck_public_booking_daily_phone';
          END IF;
        END IF;
        UPDATE public_booking_records SET status=NEW.status,local_day=new_day,expires_at=NEW.starts_at,
          revoked_at=CASE WHEN NEW.status IN ('CANCELLED','COMPLETED') THEN coalesce(revoked_at,now()) ELSE revoked_at END
          WHERE id=booking.id;
        RETURN NULL;
      END $$;
      CREATE TRIGGER after_barber_public_booking_change
        AFTER UPDATE OF starts_at,status OR DELETE ON barber_appointments
        FOR EACH ROW EXECUTE FUNCTION sync_barber_public_booking();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE public_booking_records, public_booking_pages IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM public_booking_records)
          OR EXISTS(SELECT 1 FROM public_booking_pages)
          OR EXISTS(SELECT 1 FROM barber_appointments WHERE created_by_user_id IS NULL)
        THEN RAISE EXCEPTION 'Public booking data must be retained'; END IF;
      END $$;
      DROP TRIGGER after_barber_public_booking_change ON barber_appointments;
      DROP FUNCTION sync_barber_public_booking();
      DROP TABLE public_booking_records,public_booking_pages;
      ALTER TABLE barber_appointments ALTER COLUMN created_by_user_id SET NOT NULL;
    `);
  }
}
