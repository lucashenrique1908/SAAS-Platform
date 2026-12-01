import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PreserveBarberAppointmentHistory1763900000000 implements MigrationInterface {
  name = 'PreserveBarberAppointmentHistory1763900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "barber_appointments"
        DROP CONSTRAINT "fk_barber_appointments_prof",
        DROP CONSTRAINT "fk_barber_appointments_client",
        DROP CONSTRAINT "fk_barber_appointments_service";
      ALTER TABLE "barber_appointments"
        ALTER COLUMN "professional_id" DROP NOT NULL,
        ALTER COLUMN "client_id" DROP NOT NULL,
        ALTER COLUMN "service_id" DROP NOT NULL;
      ALTER TABLE "barber_appointments"
        ADD CONSTRAINT "fk_barber_appointments_prof"
          FOREIGN KEY ("organization_id", "professional_id")
          REFERENCES "barber_professionals"("organization_id", "id")
          ON DELETE SET NULL ("professional_id"),
        ADD CONSTRAINT "fk_barber_appointments_client"
          FOREIGN KEY ("organization_id", "client_id")
          REFERENCES "barber_clients"("organization_id", "id")
          ON DELETE SET NULL ("client_id"),
        ADD CONSTRAINT "fk_barber_appointments_service"
          FOREIGN KEY ("organization_id", "service_id")
          REFERENCES "barber_services"("organization_id", "id")
          ON DELETE SET NULL ("service_id");
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(`
      SELECT COUNT(*)::integer AS "detachedCount"
      FROM "barber_appointments"
      WHERE "professional_id" IS NULL
         OR "client_id" IS NULL
         OR "service_id" IS NULL
    `)) as Array<{ detachedCount: number }>;
    if (rows[0]?.detachedCount) {
      throw new Error(
        'Cannot revert appointment-history preservation while appointments contain detached catalog references.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE "barber_appointments"
        DROP CONSTRAINT "fk_barber_appointments_prof",
        DROP CONSTRAINT "fk_barber_appointments_client",
        DROP CONSTRAINT "fk_barber_appointments_service";
      ALTER TABLE "barber_appointments"
        ALTER COLUMN "professional_id" SET NOT NULL,
        ALTER COLUMN "client_id" SET NOT NULL,
        ALTER COLUMN "service_id" SET NOT NULL;
      ALTER TABLE "barber_appointments"
        ADD CONSTRAINT "fk_barber_appointments_prof"
          FOREIGN KEY ("organization_id", "professional_id")
          REFERENCES "barber_professionals"("organization_id", "id")
          ON DELETE CASCADE,
        ADD CONSTRAINT "fk_barber_appointments_client"
          FOREIGN KEY ("organization_id", "client_id")
          REFERENCES "barber_clients"("organization_id", "id")
          ON DELETE CASCADE,
        ADD CONSTRAINT "fk_barber_appointments_service"
          FOREIGN KEY ("organization_id", "service_id")
          REFERENCES "barber_services"("organization_id", "id")
          ON DELETE CASCADE;
    `);
  }
}
