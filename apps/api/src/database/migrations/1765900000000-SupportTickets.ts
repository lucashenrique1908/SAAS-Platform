import type { MigrationInterface, QueryRunner } from 'typeorm';
export class SupportTickets1765900000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE support_ai_usage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 plan text NOT NULL, model text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(),
 result text NOT NULL DEFAULT 'reserved', elapsed_ms integer, input_tokens integer, output_tokens integer,
 reserved_micros bigint NOT NULL, estimated_micros bigint
 );
 CREATE INDEX support_ai_time ON support_ai_usage(started_at,user_id);
 CREATE TABLE support_tickets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 category varchar(24) NOT NULL,
 subject varchar(140) NOT NULL,
 description varchar(3000) NOT NULL,
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','pending','resolved')),
 priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal','urgent')),
 opened_at timestamptz NOT NULL DEFAULT now(),
 first_response_at timestamptz,
 resolved_at timestamptz
 );
 CREATE INDEX support_owner ON support_tickets(user_id,opened_at DESC);
 CREATE INDEX support_queue ON support_tickets(status,opened_at);
 CREATE TABLE support_replies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
 author_id uuid REFERENCES users(id) ON DELETE SET NULL,
 message varchar(3000) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE INDEX support_history ON support_replies(ticket_id,created_at)`);
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'DROP TABLE support_replies, support_tickets, support_ai_usage',
    );
  }
}
