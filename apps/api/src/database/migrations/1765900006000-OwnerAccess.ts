import type { MigrationInterface, QueryRunner } from 'typeorm';
export class OwnerAccess1765900006000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE support_tickets ALTER COLUMN description TYPE varchar(4300);
 ALTER TABLE platform_mfa DROP CONSTRAINT platform_mfa_user_id_fkey,
 ADD CONSTRAINT platform_mfa_user_id_fkey FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE;
 CREATE TABLE access_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id uuid REFERENCES users(id) ON DELETE SET NULL, action varchar(160) NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX access_audit_time ON access_audit(occurred_at);
 CREATE INDEX admin_audit_time ON platform_admin_audit(created_at);
 CREATE VIEW audit_retention_review AS
 SELECT 'access' AS category,id,occurred_at AS recorded_at FROM access_audit WHERE occurred_at<now()-interval '12 months'
 UNION ALL SELECT 'admin',id,created_at FROM platform_admin_audit WHERE created_at<now()-interval '12 months';
 CREATE TABLE privacy_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('delete','correct','access','portability','withdraw','close_organization')),
 organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL, requested_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz);
 CREATE TABLE consent_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 purpose text NOT NULL,version text NOT NULL,accepted boolean NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX consent_lookup ON consent_events(user_id,purpose,id DESC)`);
  }
  async down(r: QueryRunner) {
    await r.query(`ALTER TABLE support_tickets ALTER COLUMN description TYPE varchar(3000);
 ALTER TABLE platform_mfa DROP CONSTRAINT platform_mfa_user_id_fkey,
 ADD CONSTRAINT platform_mfa_user_id_fkey FOREIGN KEY(user_id) REFERENCES platform_administrators(user_id) ON DELETE CASCADE;
 DROP VIEW audit_retention_review;DROP INDEX admin_audit_time;DROP TABLE access_audit,privacy_requests,consent_events`);
  }
}
