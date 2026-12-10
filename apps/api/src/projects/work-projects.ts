import {
  assertWorkspaceBenefit,
  assertWorkspaceQuota,
} from '../commerce/entitlements.js';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { recordInternalNotification } from '../notifications/internal-notifications.js';
import type {
  WorkClientDto,
  WorkCommentDto,
  WorkIterationDto,
  WorkProjectDto,
  WorkTaskDto,
  WorkTeamDto,
} from './work-projects.dto.js';

export type WorkScope = {
  organization: string;
  user: string;
  manager: boolean;
};
const activeProjectStatuses = new Set([
  'planned',
  'active',
  'review',
  'suspended',
]);
type Project = { id: string; status: string };
const projectFields = `p.id, p.name, p.description, p.objective, p.status, p.progress,
  p.starts_on::text AS "startsOn", p.due_on::text AS "dueOn"`;
export const projectAccess = `($3::boolean OR EXISTS (
  SELECT 1 FROM developer_work_members m
  WHERE m.organization_id=p.organization_id AND m.project_id=p.id AND m.user_id=$2
))`;
const deliveryFields = 'id,title,due_on::text AS "dueOn",published';

export class WorkProjects {
  constructor(protected readonly data: DataSource) {}

  clients(scope: WorkScope) {
    return this.data.query(
      `SELECT c.id,c.name,c.company,c.email,c.phone,c.notes,c.archived,
       (SELECT count(*)::int FROM developer_work_projects p
        WHERE p.organization_id=c.organization_id AND p.client_id=c.id) AS "projectCount"
       FROM developer_clients c WHERE c.organization_id=$1 ORDER BY c.archived,c.name,c.id LIMIT 100`,
      [scope.organization],
    );
  }

  async clientProjects(scope: WorkScope, clientId: string) {
    const [client] = await this.data.query<unknown[]>(
      'SELECT 1 FROM developer_clients WHERE organization_id=$1 AND id=$2',
      [scope.organization, clientId],
    );
    if (!client) throw new NotFoundException('Client not found.');
    return this.data.query(
      `SELECT ${projectFields} FROM developer_work_projects p
      WHERE organization_id=$1 AND client_id=$2 ORDER BY p.due_on DESC NULLS LAST,p.id LIMIT 100`,
      [scope.organization, clientId],
    );
  }

  teams(scope: WorkScope) {
    return this.data.query(
      `SELECT t.id,t.name,t.archived,coalesce((SELECT jsonb_agg(m.user_id ORDER BY m.user_id)
      FROM developer_team_members m WHERE m.organization_id=t.organization_id AND m.team_id=t.id),'[]'::jsonb) AS members
      FROM developer_teams t WHERE t.organization_id=$1 ORDER BY t.archived,t.name,t.id LIMIT 100`,
      [scope.organization],
    );
  }

  async saveTeam(scope: WorkScope, input: WorkTeamDto, id?: string) {
    return this.data.transaction(async (manager) => {
      if (!input.archived)
        await assertWorkspaceBenefit(
          manager,
          scope.organization,
          'advanced-teams',
        );
      const users = await manager.query<{ id: string }[]>(
        `SELECT m.user_id AS id FROM organization_memberships m
        JOIN users u ON u.id=m.user_id AND u.is_active WHERE m.organization_id=$1 AND m.user_id=ANY($2::uuid[]) FOR KEY SHARE OF m`,
        [scope.organization, input.members],
      );
      if (users.length !== input.members.length)
        throw new BadRequestException(
          'Select active members of this workspace.',
        );
      const params = [scope.organization, input.name.trim(), input.archived];
      const [team] = id
        ? await manager.query<{ id: string }[]>(
            `WITH saved AS (
        UPDATE developer_teams SET name=$2,archived=$3 WHERE organization_id=$1 AND id=$4 RETURNING id
      ) SELECT id FROM saved`,
            [...params, id],
          )
        : await manager.query<{ id: string }[]>(
            'INSERT INTO developer_teams(organization_id,name,archived) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
            params,
          );
      if (!team) {
        if (id) throw new NotFoundException('Team not found.');
        throw new ConflictException('A team with this name already exists.');
      }
      await manager.query(
        'DELETE FROM developer_team_members WHERE organization_id=$1 AND team_id=$2',
        [scope.organization, team.id],
      );
      await manager.query(
        `INSERT INTO developer_team_members(organization_id,team_id,user_id)
        SELECT $1,$2,id FROM unnest($3::uuid[]) AS candidates(id)`,
        [scope.organization, team.id, input.members],
      );
      return team;
    });
  }

  async assignTeam(scope: WorkScope, project: string, id: string) {
    return this.data.transaction(async (manager) => {
      await assertWorkspaceBenefit(
        manager,
        scope.organization,
        'advanced-teams',
      );
      await this.project(manager, scope, project, true);
      const [team] = await manager.query<unknown[]>(
        'SELECT id FROM developer_teams WHERE organization_id=$1 AND id=$2 AND NOT archived FOR SHARE',
        [scope.organization, id],
      );
      if (!team) throw new NotFoundException('Active team not found.');
      const added = await manager.query<unknown[]>(
        `INSERT INTO developer_work_members(organization_id,project_id,user_id)
        SELECT m.organization_id,$3,m.user_id FROM developer_team_members m JOIN users u ON u.id=m.user_id AND u.is_active
        WHERE m.organization_id=$1 AND m.team_id=$2 ON CONFLICT DO NOTHING RETURNING user_id`,
        [scope.organization, id, project],
      );
      if (added.length)
        await this.note(manager, scope, project, 'team.assigned', {
          teamId: id,
          added: added.length,
        });
      return { added: added.length };
    });
  }

  async saveClient(scope: WorkScope, input: WorkClientDto, id?: string) {
    const values = [
      scope.organization,
      input.name.trim(),
      input.company ?? null,
      input.email ?? null,
      input.phone ?? null,
      input.notes ?? null,
      input.archived,
    ];
    return this.data.transaction(async (manager) => {
      if (!id)
        await assertWorkspaceQuota(
          manager,
          scope.organization,
          'freelanceClients',
        );
      const [saved] = id
        ? await manager.query<{ id: string }[]>(
            `WITH saved AS (
            UPDATE developer_clients SET name=$2, company=$3,email=$4,phone=$5,notes=$6,archived=$7
            WHERE organization_id=$1 AND id=$8 RETURNING id
          ) SELECT id FROM saved`,
            [...values, id],
          )
        : await manager.query<{ id: string }[]>(
            `INSERT INTO developer_clients
            (organization_id,name,company,email,phone,notes,archived)
            VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
            values,
          );
      if (!saved) throw new NotFoundException('Client not found.');
      return saved;
    });
  }

  projects(scope: WorkScope) {
    return this.data.query(
      `SELECT ${projectFields}, CASE WHEN $3::boolean THEN p.client_id END AS "clientId",
       CASE WHEN $3::boolean THEN p.budget_cents END AS "budgetCents"
       FROM developer_work_projects p WHERE p.organization_id=$1 AND ${projectAccess}
       ORDER BY p.due_on NULLS LAST,p.name,p.id LIMIT 100`,
      [scope.organization, scope.user, scope.manager],
    );
  }

  protected async project(
    manager: EntityManager,
    scope: WorkScope,
    id: string,
    write = false,
    allowArchived = false,
  ) {
    const [project] = await manager.query<Project[]>(
      `SELECT p.id,p.status FROM developer_work_projects p
       WHERE p.organization_id=$1 AND ${projectAccess} AND p.id=$4 ${write ? 'FOR UPDATE OF p' : ''}`,
      [scope.organization, scope.user, scope.manager, id],
    );
    if (!project) throw new NotFoundException('Project not found.');
    if (write && !allowArchived && project.status === 'archived')
      throw new BadRequestException('Archived project is read-only.');
    return project;
  }

  protected async note(
    manager: EntityManager,
    scope: WorkScope,
    projectId: string,
    event: string,
    details: object,
  ) {
    await manager.query(
      'INSERT INTO developer_work_history(organization_id,project_id,actor_id,event,details) VALUES ($1,$2,$3,$4,$5)',
      [
        scope.organization,
        projectId,
        scope.user,
        event,
        JSON.stringify(details),
      ],
    );
  }

  async saveProject(scope: WorkScope, input: WorkProjectDto, id?: string) {
    if (input.startsOn && input.dueOn && input.startsOn > input.dueOn) {
      throw new BadRequestException(
        'The deadline must be on or after the start date.',
      );
    }
    return this.data.transaction(async (manager) => {
      const countsTowardQuota = activeProjectStatuses.has(input.status);
      if (countsTowardQuota) {
        await manager.query(
          'SELECT id FROM organizations WHERE id=$1 FOR UPDATE',
          [scope.organization],
        );
      }
      const prior = id
        ? await this.project(manager, scope, id, true, true)
        : null;
      if (
        countsTowardQuota &&
        (!prior || !activeProjectStatuses.has(prior.status))
      ) {
        await assertWorkspaceQuota(
          manager,
          scope.organization,
          'freelanceProjects',
        );
      }
      if (input.clientId) {
        const [client] = await manager.query<unknown[]>(
          'SELECT id FROM developer_clients WHERE organization_id=$1 AND id=$2 FOR KEY SHARE',
          [scope.organization, input.clientId],
        );
        if (!client) throw new NotFoundException('Client not found.');
      }
      const values = [
        scope.organization,
        input.name.trim(),
        input.clientId ?? null,
        input.description ?? null,
        input.objective ?? null,
        input.startsOn ?? null,
        input.dueOn ?? null,
        input.status,
        input.progress,
        input.budgetCents ?? null,
      ];
      const [saved] = id
        ? await manager.query<Project[]>(
            `WITH saved AS (
            UPDATE developer_work_projects SET name=$2,client_id=$3,description=$4,objective=$5,
              starts_on=$6,due_on=$7,status=$8,progress=$9,budget_cents=$10
            WHERE organization_id=$1 AND id=$11 RETURNING id,status
          ) SELECT * FROM saved`,
            [...values, id],
          )
        : await manager.query<Project[]>(
            `INSERT INTO developer_work_projects
            (organization_id,name,client_id,description,objective,starts_on,due_on,status,progress,budget_cents)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,status`,
            values,
          );
      await this.note(
        manager,
        scope,
        saved.id,
        id ? 'project.updated' : 'project.created',
        {
          previousStatus: prior?.status,
          status: saved.status,
        },
      );
      if (saved.status === 'archived') {
        await manager.query(
          'DELETE FROM developer_work_portals WHERE organization_id=$1 AND project_id=$2',
          [scope.organization, saved.id],
        );
      }
      return saved;
    });
  }

  async detail(scope: WorkScope, id: string) {
    return this.data.transaction('REPEATABLE READ', async (manager) => {
      await this.project(manager, scope, id);
      const params = [scope.organization, id];
      const tasks = await manager.query(
        `SELECT id,title,description,status,priority,position,assignee_id AS "assigneeId",
          due_on::text AS "dueOn",starts_on::text AS "startsOn",completed_at AS "completedAt",
          parent_id AS "parentId",blocked_by_id AS "blockedById",iteration_id AS "iterationId",
          created_at AS "createdAt",updated_at AS "updatedAt"
         FROM developer_work_tasks WHERE organization_id=$1 AND project_id=$2 ORDER BY position,created_at,id LIMIT 200`,
        params,
      );
      const members = await manager.query(
        `SELECT m.user_id AS id,u.email FROM developer_work_members m JOIN users u ON u.id=m.user_id
         WHERE m.organization_id=$1 AND m.project_id=$2 ORDER BY u.email`,
        params,
      );
      const history = await manager.query(
        `SELECT sequence,event,details,actor_id AS "actorId",occurred_at AS "occurredAt" FROM developer_work_history
         WHERE organization_id=$1 AND project_id=$2 ORDER BY sequence DESC LIMIT 50`,
        params,
      );
      const deliveries = await manager.query(
        `SELECT ${deliveryFields} FROM developer_work_deliveries
         WHERE organization_id=$1 AND project_id=$2 ORDER BY due_on NULLS LAST,id LIMIT 100`,
        params,
      );
      const iterations = await manager.query(
        `SELECT id,name,starts_on::text AS "startsOn",ends_on::text AS "endsOn",release_name AS "releaseName"
        FROM developer_work_iterations WHERE organization_id=$1 AND project_id=$2 ORDER BY starts_on DESC,id LIMIT 100`,
        params,
      );
      return { tasks, members, history, deliveries, iterations };
    });
  }

  candidates(scope: WorkScope) {
    return this.data.query(
      `SELECT m.user_id AS id,u.email FROM organization_memberships m
      JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1 AND u.is_active ORDER BY u.email`,
      [scope.organization],
    );
  }

  async changeMember(
    scope: WorkScope,
    projectId: string,
    user: string,
    add: boolean,
  ) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, true);
      const params = [scope.organization, projectId, user];
      if (add) {
        const [membership] = await manager.query<unknown[]>(
          `SELECT m.id FROM organization_memberships m
          JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1 AND m.user_id=$2 AND u.is_active FOR KEY SHARE OF m`,
          [scope.organization, user],
        );
        if (!membership)
          throw new NotFoundException('Workspace member not found.');
        const changes = await manager.query<unknown[]>(
          `INSERT INTO developer_work_members (organization_id,project_id,user_id)
          VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING user_id`,
          params,
        );
        if (changes.length)
          await this.note(manager, scope, projectId, 'member.added', { user });
      } else {
        const changes = await manager.query<unknown[]>(
          `WITH removed AS (
          DELETE FROM developer_work_members WHERE organization_id=$1 AND project_id=$2 AND user_id=$3 RETURNING user_id
        ) SELECT user_id FROM removed`,
          params,
        );
        if (changes.length)
          await this.note(manager, scope, projectId, 'member.removed', {
            user,
          });
      }
      return { success: true };
    });
  }

  async saveTask(
    scope: WorkScope,
    projectId: string,
    input: WorkTaskDto,
    taskId?: string,
  ) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, true);
      if (input.startsOn && input.dueOn && input.startsOn > input.dueOn)
        throw new BadRequestException(
          'Task deadline must be on or after the start date.',
        );
      const keys = [scope.organization, projectId];
      if (input.parentId) {
        const [parent] = await manager.query<unknown[]>(
          `SELECT id FROM developer_work_tasks WHERE organization_id=$1 AND project_id=$2
          AND id=$3 AND parent_id IS NULL AND id IS DISTINCT FROM $4::uuid
          AND NOT EXISTS (SELECT 1 FROM developer_work_tasks child
             WHERE child.organization_id=$1 AND child.project_id=$2 AND child.parent_id=$4)`,
          [...keys, input.parentId, taskId ?? null],
        );
        if (!parent)
          throw new BadRequestException(
            'Select a top-level task in this project as parent.',
          );
      }
      if (input.blockedById) {
        const [dependency] = await manager.query<
          { status: string; cycle: boolean }[]
        >(
          `WITH RECURSIVE chain(id,blocked_by_id,status) AS (
          SELECT id,blocked_by_id,status FROM developer_work_tasks WHERE organization_id=$1 AND project_id=$2 AND id=$3
          UNION
          SELECT t.id,t.blocked_by_id,t.status FROM developer_work_tasks t JOIN chain c ON t.id=c.blocked_by_id
          WHERE t.organization_id=$1 AND t.project_id=$2
        ) SELECT c.status,EXISTS(SELECT 1 FROM chain WHERE id=$4) AS cycle FROM chain c WHERE c.id=$3`,
          [...keys, input.blockedById, taskId ?? null],
        );
        if (!dependency || dependency.cycle)
          throw new BadRequestException(
            'The task dependency is unavailable or circular.',
          );
        if (input.status === 'done' && dependency.status !== 'done')
          throw new ConflictException('Complete the blocking task first.');
      }
      if (input.iterationId) {
        const [iteration] = await manager.query<unknown[]>(
          'SELECT id FROM developer_work_iterations WHERE organization_id=$1 AND project_id=$2 AND id=$3',
          [...keys, input.iterationId],
        );
        if (!iteration) throw new NotFoundException('Sprint not found.');
      }
      if (input.assigneeId) {
        const [member] = await manager.query<unknown[]>(
          'SELECT user_id FROM developer_work_members WHERE organization_id=$1 AND project_id=$2 AND user_id=$3',
          [scope.organization, projectId, input.assigneeId],
        );
        if (!member) throw new NotFoundException('Project member not found.');
      }
      const values = [
        scope.organization,
        projectId,
        input.title.trim(),
        input.description ?? null,
        input.assigneeId ?? null,
        input.dueOn ?? null,
        input.status,
        input.priority,
        input.position,
        input.parentId ?? null,
        input.blockedById ?? null,
        input.iterationId ?? null,
        input.startsOn ?? null,
      ];
      const [task] = taskId
        ? await manager.query<{ id: string }[]>(
            `WITH saved AS (
            UPDATE developer_work_tasks SET title=$3,description=$4,assignee_id=$5,due_on=$6,
              status=$7,priority=$8,position=$9,updated_at=now(),
              parent_id=$10,blocked_by_id=$11,iteration_id=$12,starts_on=$13,
              completed_at=CASE WHEN $7='done' THEN coalesce(completed_at,now()) END
            WHERE organization_id=$1 AND project_id=$2 AND id=$14 RETURNING id
          ) SELECT id FROM saved`,
            [...values, taskId],
          )
        : await manager.query<{ id: string }[]>(
            `INSERT INTO developer_work_tasks
            (organization_id,project_id,title,description,assignee_id,due_on,status,priority,position,
             parent_id,blocked_by_id,iteration_id,starts_on,completed_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,CASE WHEN $7='done' THEN now() END) RETURNING id`,
            values,
          );
      if (!task) throw new NotFoundException('Task not found.');
      await this.note(
        manager,
        scope,
        projectId,
        taskId ? 'task.updated' : 'task.created',
        { taskId: task.id, status: input.status },
      );
      return task;
    });
  }

  async saveIteration(
    scope: WorkScope,
    projectId: string,
    input: WorkIterationDto,
    id?: string,
  ) {
    if (input.startsOn > input.endsOn)
      throw new BadRequestException(
        'Sprint end must be on or after its start.',
      );
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, true);
      const values = [
        scope.organization,
        projectId,
        input.name.trim(),
        input.startsOn,
        input.endsOn,
        input.releaseName?.trim() || null,
      ];
      const [saved] = id
        ? await manager.query<{ id: string }[]>(
            `WITH saved AS (
          UPDATE developer_work_iterations SET name=$3,starts_on=$4,ends_on=$5,release_name=$6
          WHERE organization_id=$1 AND project_id=$2 AND id=$7 RETURNING id
        ) SELECT id FROM saved`,
            [...values, id],
          )
        : await manager.query<{ id: string }[]>(
            `INSERT INTO developer_work_iterations
          (organization_id,project_id,name,starts_on,ends_on,release_name) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
            values,
          );
      if (!saved) throw new NotFoundException('Sprint not found.');
      await this.note(manager, scope, projectId, 'iteration.saved', {
        iterationId: saved.id,
      });
      return saved;
    });
  }

  async taskComments(
    scope: WorkScope,
    projectId: string,
    task: string,
    input?: WorkCommentDto,
  ) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, Boolean(input));
      const values = [scope.organization, projectId, task];
      const [exists] = await manager.query<unknown[]>(
        'SELECT 1 FROM developer_work_tasks WHERE organization_id=$1 AND project_id=$2 AND id=$3',
        values,
      );
      if (!exists) throw new NotFoundException('Task not found.');
      if (!input)
        return manager.query(
          `SELECT c.id,c.body,c.mentions,c.created_at AS "createdAt",u.email AS author
        FROM developer_work_comments c LEFT JOIN users u ON u.id=c.author_id WHERE c.organization_id=$1 AND c.project_id=$2 AND c.task_id=$3
        ORDER BY c.created_at DESC,c.id LIMIT 100`,
          values,
        );
      const [count] = await manager.query<{ count: number }[]>(
        'SELECT count(*)::int AS count FROM developer_work_members WHERE organization_id=$1 AND project_id=$2 AND user_id=ANY($3::uuid[])',
        [scope.organization, projectId, input.mentions],
      );
      if (count.count !== input.mentions.length)
        throw new BadRequestException('Mention only members of this project.');
      const [comment] = await manager.query<{ id: string }[]>(
        `INSERT INTO developer_work_comments(organization_id,project_id,task_id,author_id,body,mentions)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
        [
          ...values,
          scope.user,
          input.body.trim(),
          JSON.stringify(input.mentions),
        ],
      );
      const recipients = input.mentions.filter((id) => id !== scope.user);
      if (recipients.length) {
        await recordInternalNotification(manager, {
          organizationId: scope.organization,
          recipients,
          kind: 'task-mention',
          eventKey: 'work-comment:' + comment.id,
        });
      }
      await this.note(manager, scope, projectId, 'task.commented', {
        taskId: task,
      });
      return { success: true };
    });
  }
}
