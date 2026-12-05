import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GroupPublicBookingRecords1765100000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public_booking_records
        ADD COLUMN root_id uuid,
        ADD COLUMN item_position integer NOT NULL DEFAULT 0,
        ADD CONSTRAINT uq_public_booking_record_tenant_key UNIQUE (organization_id,module_key,id),
        ADD CONSTRAINT fk_public_booking_record_root FOREIGN KEY (organization_id,module_key,root_id)
          REFERENCES public_booking_records (organization_id,module_key,id) ON DELETE CASCADE,
        ADD CONSTRAINT ck_public_booking_record_position
          CHECK ((root_id IS NULL AND item_position = 0)
             OR (root_id IS NOT NULL AND root_id <> id AND item_position BETWEEN 1 AND 3));
      CREATE UNIQUE INDEX uq_public_booking_item_position
        ON public_booking_records(root_id,item_position) WHERE root_id IS NOT NULL;
      DROP TRIGGER before_terminal_barber_booking ON public_booking_records;
      DROP TRIGGER after_barber_public_booking_change ON barber_appointments;
      CREATE FUNCTION sync_barber_public_booking_group() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE booking public_booking_records%ROWTYPE;
      DECLARE new_day date;
      DECLARE zone text;
      DECLARE has_children boolean;
      BEGIN
        SELECT * INTO booking FROM public_booking_records
          WHERE organization_id=OLD.organization_id AND module_key='barber' AND appointment_id=OLD.id;
        IF NOT FOUND THEN RETURN NULL; END IF;
        has_children := booking.root_id IS NULL AND EXISTS (
          SELECT 1 FROM public_booking_records WHERE root_id=booking.id
        );
        IF TG_OP='DELETE' THEN
          UPDATE public_booking_records SET status='CANCELLED',
            revoked_at=CASE WHEN NOT has_children THEN coalesce(revoked_at,statement_timestamp()) ELSE revoked_at END
            WHERE id=booking.id;
          RETURN NULL;
        END IF;
        SELECT timezone INTO zone FROM barber_business_profiles WHERE organization_id=NEW.organization_id;
        new_day := (NEW.starts_at AT TIME ZONE coalesce(zone,'Europe/Lisbon'))::date;
        IF NEW.status IN ('PENDING','CONFIRMED') AND new_day<>booking.local_day THEN
          PERFORM pg_advisory_xact_lock(hashtextextended(
            'public-booking-count:'||booking.organization_id||':'||booking.phone_hash||':'||new_day,0));
          IF (SELECT count(DISTINCT coalesce(b.root_id,b.id)) FROM public_booking_records b
              WHERE b.organization_id=booking.organization_id AND b.phone_hash=booking.phone_hash
              AND b.local_day=new_day AND b.status IN ('PENDING','CONFIRMED')
              AND coalesce(b.root_id,b.id)<>coalesce(booking.root_id,booking.id)
              AND NOT EXISTS (
                SELECT 1 FROM barber_appointments a WHERE b.module_key='barber' AND b.status='PENDING'
                  AND a.organization_id=b.organization_id AND a.id=b.appointment_id
                  AND a.booking_pending_until<=statement_timestamp()
              ))>=2 THEN
            RAISE EXCEPTION 'Public booking limit exceeded' USING ERRCODE='23514',CONSTRAINT='ck_public_booking_daily_phone';
          END IF;
        END IF;
        UPDATE public_booking_records SET status=NEW.status,local_day=new_day,expires_at=NEW.starts_at,
          revoked_at=CASE WHEN NOT has_children AND NEW.status IN ('CANCELLED','COMPLETED','EXPIRED','NO_SHOW')
            THEN coalesce(revoked_at,statement_timestamp()) ELSE revoked_at END
          WHERE id=booking.id;
        RETURN NULL;
      END $$;
      CREATE TRIGGER after_barber_public_booking_change
        AFTER UPDATE OF starts_at,status OR DELETE ON barber_appointments
        FOR EACH ROW EXECUTE FUNCTION sync_barber_public_booking_group();
    `);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE public_booking_records IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM public_booking_records WHERE root_id IS NOT NULL)
        THEN RAISE EXCEPTION 'Combined bookings must be retained'; END IF;
      END $$;
      DROP TRIGGER after_barber_public_booking_change ON barber_appointments;
      DROP FUNCTION sync_barber_public_booking_group();
      CREATE TRIGGER after_barber_public_booking_change
        AFTER UPDATE OF starts_at,status OR DELETE ON barber_appointments
        FOR EACH ROW EXECUTE FUNCTION sync_barber_public_booking();
      CREATE TRIGGER before_terminal_barber_booking
        BEFORE UPDATE OF status ON public_booking_records
        FOR EACH ROW EXECUTE FUNCTION revoke_terminal_barber_booking();
      DROP INDEX uq_public_booking_item_position;
      ALTER TABLE public_booking_records DROP CONSTRAINT fk_public_booking_record_root,
        DROP CONSTRAINT uq_public_booking_record_tenant_key,
        DROP CONSTRAINT ck_public_booking_record_position,
        DROP COLUMN root_id, DROP COLUMN item_position;
    `);
  }
}
