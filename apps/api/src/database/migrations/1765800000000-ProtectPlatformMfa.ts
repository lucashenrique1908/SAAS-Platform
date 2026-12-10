import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProtectPlatformMfa1765800000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE platform_mfa (
        user_id uuid PRIMARY KEY REFERENCES platform_administrators(user_id) ON DELETE CASCADE,
        secret text,
        last_step bigint,
        pending_secret text,
        pending_until timestamptz,
        pending_session uuid REFERENCES auth_sessions(id) ON DELETE SET NULL,
        recovery_digests text[] NOT NULL DEFAULT '{}',
        failed_attempts integer NOT NULL DEFAULT 0,
        blocked_until timestamptz
      );
      ALTER TABLE auth_sessions ADD COLUMN platform_mfa_at timestamptz;
    `);
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM platform_mfa)
        THEN RAISE EXCEPTION 'Administrative second factors must be retained'; END IF;
      END $$;
      ALTER TABLE auth_sessions DROP COLUMN platform_mfa_at;
      DROP TABLE platform_mfa;
    `);
  }
}
