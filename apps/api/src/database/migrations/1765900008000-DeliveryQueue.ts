import type { MigrationInterface, QueryRunner } from 'typeorm';
export class DeliveryQueue1765900008000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE channel_preferences(
 organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 channel text NOT NULL CHECK(channel IN ('sms','whatsapp')),
 sender text NOT NULL CHECK(sender IN ('platform','company')), enabled boolean NOT NULL,
 PRIMARY KEY(organization_id,channel));
 CREATE TABLE channel_delivery(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, channel text NOT NULL,
 sender text NOT NULL, topic text NOT NULL, reference uuid NOT NULL,
 state text NOT NULL DEFAULT 'queued', attempts int NOT NULL DEFAULT 0, due timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organization_id,user_id,channel,topic,reference));
 CREATE INDEX delivery_due ON channel_delivery(due) WHERE state='queued';
 CREATE TABLE delivery_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 delivery_id uuid REFERENCES channel_delivery ON DELETE CASCADE, state text NOT NULL, occurred_at timestamptz DEFAULT now())`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'DROP TABLE delivery_events,channel_delivery,channel_preferences',
    );
  }
}
