import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendDeveloperTaskCollaboration1765640000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE developer_work_iterations (
        organization_id uuid NOT NULL,project_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),
        name varchar(120) NOT NULL,starts_on date NOT NULL,ends_on date NOT NULL,release_name varchar(120),
        PRIMARY KEY(organization_id,project_id,id),
        FOREIGN KEY(organization_id,project_id) REFERENCES developer_work_projects(organization_id,id) ON DELETE CASCADE,
        CHECK(starts_on<=ends_on)
      );
      ALTER TABLE developer_work_tasks ADD COLUMN parent_id uuid, ADD COLUMN blocked_by_id uuid,
        ADD COLUMN iteration_id uuid, ADD COLUMN starts_on date, ADD COLUMN completed_at timestamptz,
        ADD CONSTRAINT fk_developer_task_parent FOREIGN KEY(organization_id,project_id,parent_id)
          REFERENCES developer_work_tasks(organization_id,project_id,id) ON DELETE SET NULL(parent_id),
        ADD CONSTRAINT fk_developer_task_dependency FOREIGN KEY(organization_id,project_id,blocked_by_id)
          REFERENCES developer_work_tasks(organization_id,project_id,id) ON DELETE SET NULL(blocked_by_id),
        ADD CONSTRAINT fk_developer_task_iteration FOREIGN KEY(organization_id,project_id,iteration_id)
          REFERENCES developer_work_iterations(organization_id,project_id,id) ON DELETE SET NULL(iteration_id),
        ADD CHECK(id IS DISTINCT FROM parent_id AND id IS DISTINCT FROM blocked_by_id),
        ADD CHECK(starts_on IS NULL OR due_on IS NULL OR starts_on<=due_on);
      CREATE INDEX ix_developer_work_tasks_parent ON developer_work_tasks(organization_id,project_id,parent_id);
      CREATE INDEX ix_developer_work_tasks_blocker ON developer_work_tasks(organization_id,project_id,blocked_by_id);
      CREATE TABLE developer_work_comments (
        organization_id uuid NOT NULL,project_id uuid NOT NULL,task_id uuid NOT NULL,
        id uuid NOT NULL DEFAULT gen_random_uuid(),author_id uuid NOT NULL,
        body varchar(2000) NOT NULL,mentions jsonb NOT NULL DEFAULT '[]',created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(organization_id,project_id,task_id,id),
        FOREIGN KEY(organization_id,project_id,task_id) REFERENCES developer_work_tasks(organization_id,project_id,id) ON DELETE CASCADE
      );
    `);
  }
  async down(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE developer_work_tasks,developer_work_comments,developer_work_iterations IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM developer_work_iterations) OR EXISTS(SELECT 1 FROM developer_work_comments)
        OR EXISTS(SELECT 1 FROM developer_work_tasks WHERE parent_id IS NOT NULL OR blocked_by_id IS NOT NULL
          OR iteration_id IS NOT NULL OR starts_on IS NOT NULL OR completed_at IS NOT NULL)
        THEN RAISE EXCEPTION 'Developer collaboration history must be retained'; END IF;
      END $$;
      DROP TABLE developer_work_comments;
      ALTER TABLE developer_work_tasks DROP COLUMN parent_id,DROP COLUMN blocked_by_id,
        DROP COLUMN iteration_id,DROP COLUMN starts_on,DROP COLUMN completed_at;
      DROP TABLE developer_work_iterations;
    `);
  }
}
