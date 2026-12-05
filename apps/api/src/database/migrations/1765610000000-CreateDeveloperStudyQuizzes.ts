import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperStudyQuizzes1765610000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE developer_study_quizzes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES developer_profiles(id) ON DELETE CASCADE,
        title varchar(160) NOT NULL, questions jsonb NOT NULL,
        CHECK(jsonb_typeof(questions)='array' AND jsonb_array_length(questions) BETWEEN 1 AND 20)
      );
      CREATE INDEX ix_developer_study_quizzes_profile ON developer_study_quizzes(profile_id,id);
      CREATE TABLE developer_study_attempts (
        sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        quiz_id uuid NOT NULL REFERENCES developer_study_quizzes(id) ON DELETE CASCADE,
        correct smallint NOT NULL, total smallint NOT NULL, taken_at timestamptz NOT NULL DEFAULT now(),
        CHECK(total BETWEEN 1 AND 20 AND correct BETWEEN 0 AND total)
      );
      CREATE INDEX ix_developer_study_attempts_quiz ON developer_study_attempts(quiz_id,sequence DESC);
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_study_quizzes IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_study_quizzes)
        THEN RAISE EXCEPTION 'Study quiz data must be retained'; END IF;
      END $$;
      DROP TABLE developer_study_attempts,developer_study_quizzes;
    `);
  }
}
