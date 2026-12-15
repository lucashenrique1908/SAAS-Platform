import type { MigrationInterface, QueryRunner } from 'typeorm';
export class GuideHistory1765900012000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      `CREATE TABLE guide_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,source_id uuid NOT NULL,purpose text NOT NULL,answer text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());CREATE INDEX guide_owner ON guide_history(user_id,created_at DESC)`,
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE guide_history');
  }
}
