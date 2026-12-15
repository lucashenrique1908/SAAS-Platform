import type { MigrationInterface, QueryRunner } from 'typeorm';
export class AccountMail1765900001000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE account_mail (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('renewal','support')),
 reference text NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 due_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'QUEUED',
 reason text, lease_token uuid, lease_until timestamptz,
 provider_id text, UNIQUE(user_id,kind,reference)
 );
 CREATE INDEX account_mail_pending ON account_mail(status,due_at);
 CREATE TABLE account_mail_attempts(
 notification_id uuid REFERENCES account_mail(id) ON DELETE CASCADE,
 attempt integer NOT NULL, result text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(notification_id,attempt));
 CREATE FUNCTION notify_account_reply() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN
 INSERT INTO account_mail(user_id,kind,reference)
 SELECT user_id,'support',NEW.id::text FROM support_tickets WHERE id=NEW.ticket_id;
 RETURN NEW;
 END $$;
 CREATE TRIGGER notify_reply AFTER INSERT ON support_replies FOR EACH ROW EXECUTE FUNCTION notify_account_reply();`);
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'DROP TRIGGER notify_reply ON support_replies; DROP FUNCTION notify_account_reply(); DROP TABLE account_mail_attempts, account_mail',
    );
  }
}
