import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperLearningPreferences1765600000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE developer_learning_preferences (
        profile_id uuid PRIMARY KEY REFERENCES developer_profiles(id) ON DELETE CASCADE,
        recommendations boolean NOT NULL DEFAULT true
      );
      CREATE TABLE developer_roadmap_history (
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        roadmap_id uuid NOT NULL REFERENCES developer_roadmaps(id) ON DELETE CASCADE,
        item_id varchar(80) NOT NULL, title varchar(160) NOT NULL, completed boolean NOT NULL,
        recorded_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX ix_developer_roadmap_history ON developer_roadmap_history(roadmap_id,sequence DESC);
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_learning_preferences,developer_roadmap_history,developer_roadmaps IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_learning_preferences WHERE NOT recommendations)
          OR EXISTS(SELECT 1 FROM developer_roadmap_history)
          OR EXISTS(SELECT 1 FROM developer_roadmaps r CROSS JOIN LATERAL jsonb_array_elements(r.items) i
                    WHERE i ? 'dueOn' OR i ? 'competency' OR i ? 'kind')
        THEN RAISE EXCEPTION 'Developer learning history and preferences must be retained'; END IF;
      END $$;
      DROP TABLE developer_roadmap_history,developer_learning_preferences;
    `);
  }
}
