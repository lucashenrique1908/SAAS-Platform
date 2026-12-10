import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDemoBillingStates1765810000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE commercial_demo_billing (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        scenario varchar(32) NOT NULL,
        status varchar(32) NOT NULL,
        period varchar(5) NOT NULL CHECK(period IN ('month','year')),
        renews_until timestamptz NOT NULL,
        grace_since timestamptz,
        cancel_scheduled boolean NOT NULL DEFAULT false
      );
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP TABLE commercial_demo_billing');
  }
}
