import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PreserveOrganizationPaymentHistory1764600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE barber_payment_movements
        DROP CONSTRAINT barber_payment_movements_organization_id_fkey,
        ADD CONSTRAINT fk_barber_movements_retained_organization
          FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT
    `);
  }

  async down(): Promise<void> {
    throw new Error(
      'Reverting this protection would allow organization deletion to remove payment history.',
    );
  }
}
