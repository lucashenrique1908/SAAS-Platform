import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBarberPayments1764500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE barber_appointments ADD CONSTRAINT uq_barber_appointment_org_id UNIQUE (organization_id,id);
      CREATE TABLE barber_payment_methods (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        code text,
        name varchar(80) NOT NULL CHECK (btrim(name) <> ''),
        active boolean NOT NULL DEFAULT true,
        sort_order integer NOT NULL DEFAULT 100 CHECK (sort_order BETWEEN 0 AND 10000),
        UNIQUE (organization_id,id),
        UNIQUE (organization_id,code)
      );
      CREATE UNIQUE INDEX uq_barber_payment_method_name
        ON barber_payment_methods (organization_id,lower(name));
      CREATE TABLE barber_payment_movements (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        appointment_id uuid NOT NULL,
        client_id uuid,
        professional_id uuid,
        amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 10000000),
        due_cents integer NOT NULL CHECK (due_cents >= 0),
        currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
        method_id uuid NOT NULL,
        method_name varchar(80) NOT NULL,
        kind text NOT NULL CHECK (kind IN ('PAYMENT','REFUND')),
        status text NOT NULL DEFAULT 'CONFIRMED' CHECK (status = 'CONFIRMED'),
        effective_at timestamptz NOT NULL,
        recorded_at timestamptz NOT NULL DEFAULT now(),
        actor_id uuid NOT NULL,
        reference varchar(120),
        notes varchar(500),
        refund_reason varchar(500),
        original_id uuid,
        idempotency_key uuid NOT NULL,
        request_hash char(64) NOT NULL,
        UNIQUE (organization_id,idempotency_key),
        UNIQUE (organization_id,appointment_id,id),
        FOREIGN KEY (organization_id,appointment_id) REFERENCES barber_appointments(organization_id,id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY (organization_id,method_id) REFERENCES barber_payment_methods(organization_id,id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY (organization_id,appointment_id,original_id)
          REFERENCES barber_payment_movements(organization_id,appointment_id,id),
        CHECK ((kind='PAYMENT' AND original_id IS NULL AND refund_reason IS NULL) OR
               (kind='REFUND' AND original_id IS NOT NULL AND COALESCE(btrim(refund_reason),'') <> ''))
      );
      CREATE INDEX ix_barber_payment_appointment_date ON barber_payment_movements(organization_id,appointment_id,recorded_at DESC,id DESC);
      CREATE INDEX ix_barber_payment_customer ON barber_payment_movements(organization_id,client_id,effective_at);
      CREATE INDEX ix_barber_payment_professional ON barber_payment_movements(organization_id,professional_id,effective_at);
      CREATE INDEX ix_barber_payment_date ON barber_payment_movements(organization_id,effective_at);
      CREATE INDEX ix_barber_payment_method ON barber_payment_movements(organization_id,method_id,effective_at);
      CREATE INDEX ix_barber_payment_status ON barber_payment_movements(organization_id,status,effective_at);
      CREATE INDEX ix_barber_payment_refund ON barber_payment_movements(organization_id,appointment_id,original_id)
        WHERE original_id IS NOT NULL;
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      LOCK TABLE barber_payment_methods, barber_payment_movements IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM barber_payment_movements) OR
           EXISTS (SELECT 1 FROM barber_payment_methods WHERE code IS NULL OR NOT active OR sort_order <>
              CASE code WHEN 'CASH' THEN 10 WHEN 'CARD' THEN 20 WHEN 'TRANSFER' THEN 30 WHEN 'MBWAY' THEN 40 ELSE -1 END) THEN
          RAISE EXCEPTION 'Cannot remove persisted Barber financial records or configuration';
        END IF;
      END $$;
      DROP TABLE barber_payment_movements, barber_payment_methods;
      ALTER TABLE barber_appointments DROP CONSTRAINT uq_barber_appointment_org_id;
    `);
  }
}
