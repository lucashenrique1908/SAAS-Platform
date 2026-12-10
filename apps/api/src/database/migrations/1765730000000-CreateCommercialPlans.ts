import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCommercialPlans1765730000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE commercial_plans (
        code varchar(40) PRIMARY KEY,
        label varchar(100) NOT NULL,
        is_public boolean NOT NULL DEFAULT false,
        enabled boolean NOT NULL DEFAULT true,
        monthly_cents integer CHECK (monthly_cents >= 0),
        annual_cents integer CHECK (annual_cents >= 0),
        limits jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(limits)='object'),
        capabilities jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(capabilities)='object')
      );
      INSERT INTO commercial_plans (code,label,is_public,monthly_cents,annual_cents,limits,capabilities)
      VALUES
        ('free','Free',true,0,0,
          '{"workspaces":1,"members":2,"resumes":1,"personalProjects":3,"applications":10,"freelanceProjects":1,"freelanceClients":5,"roadmaps":1,"professionals":1,"services":5,"customers":50,"monthlyBookings":30}',
          '{"reporting":false,"public-booking":false,"client-portal":false,"advanced-teams":false,"barber-notifications":false,"advanced-customization":false}'),
        ('premium','Premium',true,599,5990,
          '{"workspaces":5,"members":10,"resumes":3,"personalProjects":30,"applications":200,"freelanceProjects":20,"freelanceClients":100,"roadmaps":20,"professionals":10,"services":50,"customers":1000,"monthlyBookings":500}',
          '{"reporting":true,"public-booking":true,"client-portal":true,"advanced-teams":true,"barber-notifications":true,"advanced-customization":true}');
      CREATE TABLE commercial_grants (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan_code varchar(40) NOT NULL REFERENCES commercial_plans(code),
        starts_at timestamptz NOT NULL DEFAULT now(),
        ends_at timestamptz,
        revoked_at timestamptz,
        created_by uuid REFERENCES users(id) ON DELETE SET NULL,
        reason varchar(250) NOT NULL,
        CHECK (ends_at IS NULL OR ends_at > starts_at)
      );
      CREATE INDEX commercial_grants_user_idx
        ON commercial_grants(user_id,starts_at DESC,id DESC) WHERE revoked_at IS NULL;
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM commercial_grants) THEN
          RAISE EXCEPTION 'Commercial grants must be retained';
        END IF;
      END $$;
      DROP TABLE commercial_grants,commercial_plans
    `);
  }
}
