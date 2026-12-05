import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { FinanceService } from '../finance/finance.service.js';
import type { FinanceSettlementDto } from '../finance/finance.dto.js';
import type {
  WorkClientDto,
  WorkDeliveryDto,
  WorkFinanceFiltersDto,
  WorkProjectDto,
  WorkTaskDto,
  WorkIterationDto,
  WorkCommentDto,
  WorkTeamDto,
} from './dto/developer-operations.dto.js';

type Scope = { organization: string; user: string; manager: boolean };
type Project = { id: string; status: string };
const projectFields = `p.id, p.name, p.description, p.objective, p.status, p.progress,
  p.starts_on::text AS "startsOn", p.due_on::text AS "dueOn"`;
const access = `($3::boolean OR EXISTS (
  SELECT 1 FROM developer_work_members m
  WHERE m.organization_id=p.organization_id AND m.project_id=p.id AND m.user_id=$2
))`;
const deliveryFields = 'id,title,due_on::text AS "dueOn",published';
const tokenDigest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const portalAccess = `SELECT p.organization_id,p.id AS project_id
  FROM developer_work_portals t JOIN developer_work_projects p
    ON p.organization_id=t.organization_id AND p.id=t.project_id
  JOIN organizations o ON o.id=p.organization_id AND o.is_active
  JOIN organization_modules m ON m.organization_id=o.id AND m.key='developer' AND m.enabled
  WHERE t.token_hash=$1 AND t.expires_at>now() AND p.status<>'archived'`;
function portalDigest(token: string) {
  if (!/^[\w-]{43}$/.test(token))
    throw new NotFoundException('Portal not found.');
  return tokenDigest(token);
}

export function developerWorkScope(request: AuthenticatedRequest): Scope {
  return {
    organization: request.organization!.id,
    user: request.authUser!.id,
    manager: request.organizationMembership!.role !== 'member',
  };
}

@Injectable()
export class DeveloperOperationsService {
  constructor(
    private readonly data: DataSource,
    private readonly ledger: FinanceService,
  ) {}

  clients(scope: Scope) {
    return this.data.query(
      `SELECT c.id,c.name,c.company,c.email,c.phone,c.notes,c.archived,
       (SELECT count(*)::int FROM developer_work_projects p
        WHERE p.organization_id=c.organization_id AND p.client_id=c.id) AS "projectCount"
       FROM developer_clients c WHERE c.organization_id=$1 ORDER BY c.archived,c.name,c.id LIMIT 100`,
      [scope.organization],
    );
  }

  async clientProjects(scope: Scope, clientId: string) {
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

  teams(scope: Scope) {
    return this.data.query(
      `SELECT t.id,t.name,t.archived,coalesce((SELECT jsonb_agg(m.user_id ORDER BY m.user_id)
      FROM developer_team_members m WHERE m.organization_id=t.organization_id AND m.team_id=t.id),'[]'::jsonb) AS members
      FROM developer_teams t WHERE t.organization_id=$1 ORDER BY t.archived,t.name,t.id LIMIT 100`,
      [scope.organization],
    );
  }

  async saveTeam(scope: Scope, input: WorkTeamDto, id?: string) {
    return this.data.transaction(async (manager) => {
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

  async assignTeam(scope: Scope, project: string, id: string) {
    return this.data.transaction(async (manager) => {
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

  async saveClient(scope: Scope, input: WorkClientDto, id?: string) {
    const values = [
      scope.organization,
      input.name.trim(),
      input.company ?? null,
      input.email ?? null,
      input.phone ?? null,
      input.notes ?? null,
      input.archived,
    ];
    const [saved] = id
      ? await this.data.query<{ id: string }[]>(
          `WITH saved AS (
          UPDATE developer_clients SET name=$2, company=$3,email=$4,phone=$5,notes=$6,archived=$7
          WHERE organization_id=$1 AND id=$8 RETURNING id
        ) SELECT id FROM saved`,
          [...values, id],
        )
      : await this.data.query<{ id: string }[]>(
          `INSERT INTO developer_clients
          (organization_id,name,company,email,phone,notes,archived)
          VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          values,
        );
    if (!saved) throw new NotFoundException('Client not found.');
    return saved;
  }

  projects(scope: Scope) {
    return this.data.query(
      `SELECT ${projectFields}, CASE WHEN $3::boolean THEN p.client_id END AS "clientId",
       CASE WHEN $3::boolean THEN p.budget_cents END AS "budgetCents"
       FROM developer_work_projects p WHERE p.organization_id=$1 AND ${access}
       ORDER BY p.due_on NULLS LAST,p.name,p.id LIMIT 100`,
      [scope.organization, scope.user, scope.manager],
    );
  }

  async overview(scope: Scope) {
    const [summary] = await this.data.query<Record<string, number>[]>(
      `
      WITH visible_projects AS (
        SELECT p.id,p.status,p.due_on FROM developer_work_projects p
        WHERE p.organization_id=$1 AND ${access}
      ), profile AS (
        SELECT id FROM developer_profiles WHERE organization_id=$1 AND user_id=$2
      )
      SELECT
        (SELECT count(*)::int FROM visible_projects WHERE status IN ('planned','active','review')) AS "openProjects",
        (SELECT count(*)::int FROM developer_work_tasks t JOIN visible_projects p ON p.id=t.project_id
          WHERE t.organization_id=$1 AND t.status<>'done' AND p.status<>'archived') AS "openTasks",
        (SELECT count(*)::int FROM visible_projects WHERE status IN ('planned','active','review')
          AND due_on BETWEEN CURRENT_DATE AND CURRENT_DATE + 14) AS "upcomingProjects",
        (SELECT count(*)::int FROM developer_resumes r JOIN profile p ON p.id=r.profile_id
          WHERE r.user_id=$2) AS "savedResumes",
        (SELECT count(*)::int FROM developer_applications a JOIN profile p ON p.id=a.profile_id
          WHERE a.status IN ('applied','under_review','interview','offer')) AS "openApplications",
        (SELECT count(*)::int FROM developer_recruitment_applications a
          WHERE a.applicant_workspace=$1 AND a.applicant_id=$2 AND a.stage IN ('received','screening','interview')) AS "internalApplications",
        (SELECT count(*)::int FROM developer_roadmaps r JOIN profile p ON p.id=r.profile_id) AS "learningPlans"
    `,
      [scope.organization, scope.user, scope.manager],
    );
    if (!scope.manager) return { ...summary, finance: null, recruitment: null };
    const finance = await this.data.query(
      `
      SELECT m.currency,
        coalesce(sum(m.amount_cents) FILTER (WHERE m.kind='INCOME' AND m.status='SETTLED'),0)::text AS received,
        coalesce(sum(m.amount_cents) FILTER (WHERE m.kind='INCOME' AND m.status='PENDING'),0)::text AS pending
      FROM finance_balance_movements m
      LEFT JOIN finance_settlements s ON s.organization_id=m.organization_id AND s.payment_id=m.id
      JOIN developer_work_finance f ON f.organization_id=m.organization_id AND f.entry_id=coalesce(s.pending_id,m.id)
      WHERE f.organization_id=$1 AND m.source='MANUAL'
      GROUP BY m.currency ORDER BY m.currency`,
      [scope.organization],
    );
    const [recruitment] = await this.data.query<unknown[]>(
      `
      SELECT (SELECT count(*)::int FROM developer_vacancies v WHERE v.organization_id=o.id AND v.state='published'
        AND (v.closes_on IS NULL OR v.closes_on>=CURRENT_DATE)) AS "openVacancies",
        (SELECT count(*)::int FROM developer_recruitment_applications a WHERE a.organization_id=o.id
        AND a.stage IN ('received','screening','interview')) AS "activeCandidates"
      FROM organizations o WHERE o.id=$1 AND o.workspace_kind='business'`,
      [scope.organization],
    );
    return { ...summary, finance, recruitment: recruitment ?? null };
  }

  private async project(
    manager: EntityManager,
    scope: Scope,
    id: string,
    write = false,
    allowArchived = false,
  ) {
    const [project] = await manager.query<Project[]>(
      `SELECT p.id,p.status FROM developer_work_projects p
       WHERE p.organization_id=$1 AND ${access} AND p.id=$4 ${write ? 'FOR UPDATE OF p' : ''}`,
      [scope.organization, scope.user, scope.manager, id],
    );
    if (!project) throw new NotFoundException('Project not found.');
    if (write && !allowArchived && project.status === 'archived')
      throw new BadRequestException('Archived project is read-only.');
    return project;
  }

  private async note(
    manager: EntityManager,
    scope: Scope,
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

  async saveProject(scope: Scope, input: WorkProjectDto, id?: string) {
    if (input.startsOn && input.dueOn && input.startsOn > input.dueOn) {
      throw new BadRequestException(
        'The deadline must be on or after the start date.',
      );
    }
    return this.data.transaction(async (manager) => {
      const prior = id
        ? await this.project(manager, scope, id, true, true)
        : null;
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

  async detail(scope: Scope, id: string) {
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

  candidates(scope: Scope) {
    return this.data.query(
      `SELECT m.user_id AS id,u.email FROM organization_memberships m
      JOIN users u ON u.id=m.user_id WHERE m.organization_id=$1 AND u.is_active ORDER BY u.email`,
      [scope.organization],
    );
  }

  async changeMember(
    scope: Scope,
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
    scope: Scope,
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
    scope: Scope,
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
    scope: Scope,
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
      await manager.query(
        `INSERT INTO developer_work_comments(organization_id,project_id,task_id,author_id,body,mentions)
        VALUES($1,$2,$3,$4,$5,$6)`,
        [
          ...values,
          scope.user,
          input.body.trim(),
          JSON.stringify(input.mentions),
        ],
      );
      await this.note(manager, scope, projectId, 'task.commented', {
        taskId: task,
      });
      return { success: true };
    });
  }

  async attachFinance(scope: Scope, projectId: string, entryId: string) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, true);
      const [entry] = await manager.query<unknown[]>(
        `SELECT id FROM finance_entries
        WHERE organization_id=$1 AND id=$2 AND module_key='developer' AND voids_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM finance_settlements s WHERE s.organization_id=$1 AND s.payment_id=$2)`,
        [scope.organization, entryId],
      );
      if (!entry)
        throw new NotFoundException('Developer finance entry not found.');
      const [saved] = await manager.query<unknown[]>(
        `INSERT INTO developer_work_finance
        (organization_id,project_id,entry_id,linked_by) VALUES ($1,$2,$3,$4)
        ON CONFLICT DO NOTHING RETURNING entry_id`,
        [scope.organization, projectId, entryId, scope.user],
      );
      if (saved) {
        await this.note(manager, scope, projectId, 'finance.linked', {});
      } else {
        const [existing] = await manager.query<unknown[]>(
          'SELECT entry_id FROM developer_work_finance WHERE organization_id=$1 AND entry_id=$2 AND project_id=$3',
          [scope.organization, entryId, projectId],
        );
        if (!existing)
          throw new ConflictException(
            'Entry already belongs to another project.',
          );
      }
      return { success: true };
    });
  }

  async settleIncome(
    scope: Scope,
    projectId: string,
    pendingId: string,
    input: FinanceSettlementDto,
  ) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, true);
      const [link] = await manager.query<unknown[]>(
        'SELECT 1 FROM developer_work_finance WHERE organization_id=$1 AND project_id=$2 AND entry_id=$3',
        [scope.organization, projectId, pendingId],
      );
      if (!link) throw new NotFoundException('Project balance not found.');
      return this.ledger.settleIncome(
        manager,
        scope.organization,
        scope.user,
        pendingId,
        input,
      );
    });
  }

  async finance(
    scope: Scope,
    projectId: string,
    filters: WorkFinanceFiltersDto,
  ) {
    if (filters.from && filters.to && filters.from > filters.to)
      throw new BadRequestException(
        'The end date must be on or after the start date.',
      );
    return this.data.transaction('REPEATABLE READ', async (manager) => {
      await this.project(manager, scope, projectId);
      const params = [
        scope.organization,
        projectId,
        filters.from ?? null,
        filters.to ?? null,
        filters.status ?? null,
      ];
      const from = `FROM finance_balance_movements m
        LEFT JOIN finance_settlements s ON s.organization_id=m.organization_id AND s.payment_id=coalesce(m.original_id,m.id)
        JOIN developer_work_finance l ON l.organization_id=m.organization_id AND m.source='MANUAL'
         AND l.entry_id=coalesce(s.pending_id,m.original_id,m.id)
        CROSS JOIN LATERAL (
          SELECT coalesce((SELECT timezone FROM finance_reporting_zones WHERE organization_id=$1),'Europe/Lisbon') AS zone
        ) tz
        WHERE l.organization_id=$1 AND l.project_id=$2
          AND ($3::date IS NULL OR m.effective_at >= ($3::date::timestamp AT TIME ZONE tz.zone))
          AND ($4::date IS NULL OR m.effective_at < (($4::date+1)::timestamp AT TIME ZONE tz.zone))
          AND ($5::text IS NULL OR m.status=$5)`;
      const entries = await manager.query(
        `SELECT m.id,m.kind,m.status,m.amount_cents AS "amountCents",
        m.currency,m.effective_at AS "effectiveAt",m.category_name AS category,
        l.portal_shared AS "portalShared",l.entry_id AS "rootId"
        ${from} ORDER BY m.effective_at DESC,m.id LIMIT 100`,
        params,
      );
      const totals = await manager.query(
        `SELECT m.currency,
        coalesce(sum(m.amount_cents) FILTER (WHERE m.kind='INCOME' AND m.status='SETTLED'),0)::text AS received,
        coalesce(sum(m.amount_cents) FILTER (WHERE m.kind='INCOME' AND m.status='PENDING'),0)::text AS pending,
        coalesce(sum(m.amount_cents) FILTER (WHERE m.kind='EXPENSE' AND m.status='SETTLED'),0)::text AS expenses
        ${from} GROUP BY m.currency ORDER BY m.currency`,
        params,
      );
      const available = await manager.query(
        `SELECT e.id,e.kind,e.status,e.amount_cents AS "amountCents",e.currency,
                e.category_name AS category,e.effective_at AS "effectiveAt"
         FROM finance_entries e
         WHERE e.organization_id=$1 AND e.module_key='developer' AND e.voids_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM finance_entries v WHERE v.organization_id=e.organization_id AND v.voids_id=e.id)
           AND NOT EXISTS (SELECT 1 FROM developer_work_finance f WHERE f.organization_id=e.organization_id AND f.entry_id=e.id)
           AND NOT EXISTS (SELECT 1 FROM finance_settlements s WHERE s.organization_id=e.organization_id AND s.payment_id=e.id)
         ORDER BY e.effective_at DESC,e.id LIMIT 100`,
        [scope.organization],
      );
      return { entries, totals, available };
    });
  }

  async setPortal(scope: Scope, projectId: string, enabled: boolean) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, true, !enabled);
      if (!enabled) {
        await manager.query(
          'DELETE FROM developer_work_portals WHERE organization_id=$1 AND project_id=$2',
          [scope.organization, projectId],
        );
        await this.note(manager, scope, projectId, 'portal.revoked', {});
        return { token: null };
      }
      const token = randomBytes(32).toString('base64url');
      await manager.query(
        `INSERT INTO developer_work_portals(organization_id,project_id,token_hash,expires_at)
        VALUES ($1,$2,$3,now()+interval '30 days') ON CONFLICT (organization_id,project_id)
        DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at`,
        [scope.organization, projectId, tokenDigest(token)],
      );
      await this.note(manager, scope, projectId, 'portal.issued', {});
      return { token };
    });
  }

  async portal(token: string) {
    const [result] = await this.data.query<unknown[]>(
      `WITH a AS (${portalAccess}) SELECT p.name,p.status,p.progress,
      p.starts_on::text AS "startsOn",p.due_on::text AS "dueOn",
      coalesce((SELECT jsonb_agg(d ORDER BY d."dueOn" NULLS LAST,d.id) FROM (
        SELECT id,title,due_on::text AS "dueOn" FROM developer_work_deliveries
        WHERE organization_id=p.organization_id AND project_id=p.id AND published
        ORDER BY due_on NULLS LAST,id LIMIT 100
      ) d),'[]'::jsonb) AS deliveries
      FROM a JOIN developer_work_projects p
        ON p.organization_id=a.organization_id AND p.id=a.project_id`,
      [portalDigest(token)],
    );
    if (!result) throw new NotFoundException('Portal not found.');
    return result;
  }

  private async activity(
    manager: EntityManager,
    organization: string,
    projectId: string,
    client: boolean,
  ) {
    const params = [organization, projectId];
    const messages = await manager.query(
      `SELECT id,body,created_at AS "createdAt",CASE WHEN author_id IS NULL THEN 'client' ELSE 'team' END AS author
       FROM developer_portal_messages WHERE organization_id=$1 AND project_id=$2
       ORDER BY created_at DESC,id LIMIT 100`,
      params,
    );
    const approvals = await manager.query(
      `SELECT a.sequence::text,a.delivery_id AS "deliveryId",d.title,a.decision,a.created_at AS "createdAt"
       FROM developer_portal_approvals a JOIN developer_work_deliveries d
       USING (organization_id,project_id) WHERE a.organization_id=$1 AND a.project_id=$2 AND d.id=a.delivery_id
       AND (NOT $3::boolean OR d.published) ORDER BY a.sequence DESC LIMIT 100`,
      [...params, client],
    );
    const documents = await manager.query(
      `SELECT id,name,published FROM developer_portal_documents WHERE organization_id=$1 AND project_id=$2
       AND (NOT $3::boolean OR published) ORDER BY name,id`,
      [...params, client],
    );
    const shared = await manager.query(
      `SELECT m.id,m.currency,m.amount_cents AS "amountCents",m.status
       FROM finance_balance_movements m
       LEFT JOIN finance_settlements s ON s.organization_id=m.organization_id AND s.payment_id=m.id
       JOIN developer_work_finance f ON f.organization_id=m.organization_id AND f.entry_id=coalesce(s.pending_id,m.id)
       WHERE f.organization_id=$1 AND f.project_id=$2 AND f.portal_shared
         AND m.source='MANUAL' AND m.kind='INCOME' AND m.status IN ('PENDING','SETTLED')
       ORDER BY m.effective_at DESC,m.id LIMIT 100`,
      params,
    );
    return { messages, approvals, documents, shared };
  }

  teamActivity(scope: Scope, id: string) {
    return this.data.transaction('REPEATABLE READ', async (manager) => {
      await this.project(manager, scope, id);
      return this.activity(manager, scope.organization, id, false);
    });
  }

  clientActivity(token: string) {
    return this.data.transaction('REPEATABLE READ', async (manager) => {
      const [grant] = await manager.query<
        { organization_id: string; project_id: string }[]
      >(portalAccess, [portalDigest(token)]);
      if (!grant) throw new NotFoundException('Portal not found.');
      return this.activity(
        manager,
        grant.organization_id,
        grant.project_id,
        true,
      );
    });
  }

  async teamMessage(scope: Scope, id: string, body: string) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, id, true);
      await manager.query(
        'INSERT INTO developer_portal_messages(organization_id,project_id,author_id,body) VALUES($1,$2,$3,$4)',
        [scope.organization, id, scope.user, body.trim()],
      );
      return { success: true };
    });
  }

  async clientMessage(token: string, body: string) {
    const [saved] = await this.data.query<unknown[]>(
      `WITH a AS (${portalAccess})
       INSERT INTO developer_portal_messages(organization_id,project_id,body) SELECT organization_id,project_id,$2 FROM a RETURNING id`,
      [portalDigest(token), body.trim()],
    );
    if (!saved) throw new NotFoundException('Portal not found.');
    return { success: true };
  }

  async clientApproval(token: string, delivery: string, decision: string) {
    const [saved] = await this.data.query<unknown[]>(
      `WITH a AS (${portalAccess}) INSERT INTO developer_portal_approvals(organization_id,project_id,delivery_id,decision)
       SELECT d.organization_id,d.project_id,d.id,$3 FROM a JOIN developer_work_deliveries d USING (organization_id,project_id)
       WHERE d.id=$2 AND d.published RETURNING sequence`,
      [portalDigest(token), delivery, decision],
    );
    if (!saved) throw new NotFoundException('Delivery not found.');
    return { success: true };
  }

  async uploadPortalDocument(
    scope: Scope,
    id: string,
    name: string,
    content: Buffer,
  ) {
    if (!content.subarray(0, 5).equals(Buffer.from('%PDF-')))
      throw new BadRequestException('Select a PDF document.');
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, id, true);
      const [document] = await manager.query<{ id: string }[]>(
        `INSERT INTO developer_portal_documents(organization_id,project_id,name,content)
         SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM developer_portal_documents WHERE organization_id=$1 AND project_id=$2)<10
         RETURNING id`,
        [
          scope.organization,
          id,
          name.slice(0, 160).trim() || 'document.pdf',
          content,
        ],
      );
      if (!document)
        throw new ConflictException('A project can hold up to ten documents.');
      return document;
    });
  }

  setPortalShare(
    scope: Scope,
    id: string,
    resource: 'document' | 'finance',
    target: string,
    published: boolean,
  ) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, id, true);
      const update =
        resource === 'document'
          ? 'UPDATE developer_portal_documents SET published=$4 WHERE organization_id=$1 AND project_id=$2 AND id=$3 RETURNING id'
          : `UPDATE developer_work_finance f SET portal_shared=$4 WHERE organization_id=$1 AND project_id=$2 AND entry_id=$3
           AND EXISTS (SELECT 1 FROM finance_entries e WHERE e.organization_id=f.organization_id AND e.id=f.entry_id AND e.kind='INCOME')
           RETURNING entry_id`;
      const [saved] = await manager.query<unknown[]>(
        `WITH saved AS (${update}) SELECT * FROM saved`,
        [scope.organization, id, target, published],
      );
      if (!saved) throw new NotFoundException('Shareable item not found.');
      await this.note(manager, scope, id, 'portal.visibility.changed', {
        resource,
        target,
        published,
      });
      return { success: true };
    });
  }

  async clientDocument(token: string, id: string) {
    const [file] = await this.data.query<{ content: Buffer }[]>(
      `WITH a AS (${portalAccess}) SELECT d.content FROM a JOIN developer_portal_documents d USING (organization_id,project_id)
       WHERE d.id=$2 AND d.published`,
      [portalDigest(token), id],
    );
    if (!file) throw new NotFoundException('Document not found.');
    return file.content;
  }

  async teamDocument(scope: Scope, projectId: string, id: string) {
    const [file] = await this.data.query<{ content: Buffer }[]>(
      'SELECT content FROM developer_portal_documents WHERE organization_id=$1 AND project_id=$2 AND id=$3',
      [scope.organization, projectId, id],
    );
    if (!file) throw new NotFoundException('Document not found.');
    return file.content;
  }

  async saveDelivery(
    scope: Scope,
    projectId: string,
    input: WorkDeliveryDto,
    deliveryId?: string,
  ) {
    return this.data.transaction(async (manager) => {
      await this.project(manager, scope, projectId, true);
      const values = [
        scope.organization,
        projectId,
        input.title.trim(),
        input.dueOn ?? null,
        input.published,
      ];
      const [delivery] = deliveryId
        ? await manager.query<{ id: string }[]>(
            `WITH saved AS (
            UPDATE developer_work_deliveries SET title=$3,due_on=$4,published=$5
            WHERE organization_id=$1 AND project_id=$2 AND id=$6 RETURNING id
          ) SELECT id FROM saved`,
            [...values, deliveryId],
          )
        : await manager.query<{ id: string }[]>(
            `INSERT INTO developer_work_deliveries
            (organization_id,project_id,title,due_on,published)
            VALUES ($1,$2,$3,$4,$5) RETURNING id`,
            values,
          );
      if (!delivery) throw new NotFoundException('Delivery not found.');
      await this.note(manager, scope, projectId, 'delivery.saved', {
        deliveryId: delivery.id,
        published: input.published,
      });
      return delivery;
    });
  }
}
