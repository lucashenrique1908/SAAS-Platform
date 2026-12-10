import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeveloperProfileSharing1765500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE developer_profiles ADD COLUMN share_id uuid,
        ADD CONSTRAINT ck_developer_profile_share_visibility
          CHECK (NOT is_public OR share_id IS NULL);
      CREATE UNIQUE INDEX uq_developer_profiles_share_id
        ON developer_profiles (share_id) WHERE share_id IS NOT NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE developer_profiles
        DROP CONSTRAINT ck_developer_profile_share_visibility,
        DROP COLUMN share_id;
    `);
  }
}
