import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCommercialAdministration1765740000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE platform_administrators (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        granted_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE platform_admin_audit (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
        operation varchar(60) NOT NULL,
        subject varchar(80) NOT NULL,
        reason varchar(250) NOT NULL,
        details jsonb NOT NULL DEFAULT '{}',
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM platform_administrators) OR EXISTS (SELECT 1 FROM platform_admin_audit) THEN
          RAISE EXCEPTION 'Platform access and audit history must be retained';
        END IF;
      END $$;
      DROP TABLE platform_admin_audit,platform_administrators
    `);
  }
}
