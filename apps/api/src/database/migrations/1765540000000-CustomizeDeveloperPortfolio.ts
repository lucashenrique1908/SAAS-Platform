import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CustomizeDeveloperPortfolio1765540000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE developer_profiles
        ADD COLUMN career_goal varchar(500),
        ADD COLUMN portfolio_contact_email varchar(320),
        ADD COLUMN portfolio_accent varchar(7),
        ADD COLUMN portfolio_sections jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD CONSTRAINT ck_developer_profile_portfolio_accent
          CHECK (portfolio_accent ~ '^#[0-9A-Fa-f]{6}$'),
        ADD CONSTRAINT ck_developer_profile_portfolio_sections
          CHECK (jsonb_typeof(portfolio_sections) = 'array');
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE developer_profiles
        DROP COLUMN career_goal,
        DROP COLUMN portfolio_contact_email,
        DROP COLUMN portfolio_accent,
        DROP COLUMN portfolio_sections;
    `);
  }
}
