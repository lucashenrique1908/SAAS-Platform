import type { MigrationInterface, QueryRunner } from 'typeorm';
export class ConnectOrders1765900009000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE connect_orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 appointment_id uuid NOT NULL, account_id text NOT NULL, gross integer NOT NULL CHECK(gross>0),
 commission integer NOT NULL CHECK(commission>=0 AND commission<=gross),
 session_id text UNIQUE, intent_id text UNIQUE, status text NOT NULL DEFAULT 'reserved',
 refunded integer NOT NULL DEFAULT 0 CHECK(refunded BETWEEN 0 AND gross), disputed boolean NOT NULL DEFAULT false,
 processor_fee integer, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,appointment_id));
 CREATE TABLE connect_order_events(event_id text PRIMARY KEY,order_id uuid NOT NULL REFERENCES connect_orders ON DELETE CASCADE,
 kind text NOT NULL,received_at timestamptz DEFAULT now())`);
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE connect_order_events,connect_orders');
  }
}
