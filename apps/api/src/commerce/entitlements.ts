import { isCommercialDemo } from './demo-billing.js';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

type Queries = Pick<EntityManager, 'query'>;
const workspaceQuotaTables = {
  professionals: 'barber_professionals',
  services: 'barber_services',
  customers: 'barber_clients',
  freelanceClients: 'developer_clients',
  freelanceProjects: 'developer_work_projects',
} as const;
const profileQuotaTables = {
  applications: 'developer_applications',
  roadmaps: 'developer_roadmaps',
  personalProjects: 'developer_projects',
} as const;
type WorkspaceQuota = keyof typeof workspaceQuotaTables;
type ProfileQuota = keyof typeof profileQuotaTables;
type Limit =
  | 'workspaces'
  | 'members'
  | 'resumes'
  | 'monthlyBookings'
  | 'projectCredentials'
  | WorkspaceQuota
  | ProfileQuota;
type Plan = {
  code: string;
  label: string;
  limits: Record<string, number>;
  capabilities: Record<string, boolean>;
};

export function effectivePlanCode(
  userRef: '$1' | 'u.id',
  demoRef: '$1' | '$2',
) {
  return `coalesce((
      SELECT g.plan_code FROM commercial_grants g
      JOIN commercial_plans p ON p.code=g.plan_code AND p.enabled
      WHERE g.user_id=${userRef} AND NOT EXISTS(SELECT 1 FROM commercial_plan_assignments a WHERE a.plan_code=p.code AND a.client_id<>g.user_id) AND g.revoked_at IS NULL AND g.starts_at<=statement_timestamp()
        AND (g.ends_at IS NULL OR g.ends_at>statement_timestamp())
      ORDER BY g.starts_at DESC,g.id DESC LIMIT 1
    ),(
      SELECT 'premium' FROM commercial_stripe_accounts s
      JOIN commercial_plans p ON p.code='premium' AND p.enabled
      WHERE s.user_id=${userRef} AND (
        (s.status='active' AND s.renews_until>statement_timestamp())
        OR (s.status='past_due' AND s.grace_since+interval '72 hours'>statement_timestamp())
      )
    ),(
      SELECT 'premium' FROM commercial_demo_billing d
      JOIN commercial_plans p ON p.code='premium' AND p.enabled
      WHERE ${demoRef}::boolean AND d.user_id=${userRef} AND (
        (d.status='active' AND d.renews_until>statement_timestamp())
        OR (d.status='past_due' AND d.grace_since+interval '72 hours'>statement_timestamp())
      )
    ),'free')`;
}

export async function accountPlan(
  queries: Queries,
  userId: string,
): Promise<Plan> {
  const [plan] = await queries.query<Plan[]>(
    `
    SELECT code,label,limits,capabilities FROM commercial_plans
    WHERE code=${effectivePlanCode('$1', '$2')}`,
    [userId, isCommercialDemo()],
  );
  return plan;
}

export async function workspacePlan(queries: Queries, organizationId: string) {
  const [sponsor] = await queries.query<{ userId: string }[]>(
    `
    SELECT m.user_id AS "userId" FROM organization_memberships m
    JOIN users u ON u.id=m.user_id AND u.is_active
    WHERE m.organization_id=$1 AND m.role='owner'
    ORDER BY m.created_at,m.user_id LIMIT 1
  `,
    [organizationId],
  );
  return accountPlan(
    queries,
    sponsor?.userId ?? '00000000-0000-0000-0000-000000000000',
  );
}

export function assertPlanLimit(plan: Plan, resource: Limit, usage: number) {
  const limit = plan.limits[resource];
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw new Error('Invalid commercial limit: ' + resource);
  if (usage >= limit)
    throw new ConflictException({
      code: 'PLAN_LIMIT_REACHED',
      message: 'Plan limit reached for ' + resource + '.',
      resource,
      usage,
      limit,
      plan: plan.code,
    });
}

export async function assertWorkspaceBenefit(
  queries: Queries,
  organizationId: string,
  key: string,
) {
  const plan = await workspacePlan(queries, organizationId);
  if (plan.capabilities[key] !== true)
    throw new ForbiddenException({
      code: 'PLAN_BENEFIT_REQUIRED',
      message: 'The workspace plan does not include this feature.',
      feature: key,
      plan: plan.code,
    });
}

export async function assertWorkspaceQuota(
  manager: EntityManager,
  organizationId: string,
  resource: WorkspaceQuota,
) {
  // Public booking already holds a shared organization lock. A separate
  // quota lock serializes writers without upgrading that shared lock.
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    'commercial-quota:' + organizationId + ':' + resource,
  ]);
  const plan = await workspacePlan(manager, organizationId);
  const [{ usage }] = await manager.query<{ usage: number }[]>(
    'SELECT count(*)::int AS usage FROM ' +
      workspaceQuotaTables[resource] +
      ' WHERE organization_id=$1' +
      (resource === 'freelanceProjects'
        ? " AND status IN ('planned','active','review','suspended')"
        : ''),
    [organizationId],
  );
  assertPlanLimit(plan, resource, usage);
}

export async function assertProfileQuota(
  manager: EntityManager,
  userId: string,
  profileId: string,
  resource: ProfileQuota,
) {
  await manager.query(
    'SELECT id FROM developer_profiles WHERE id=$1 FOR UPDATE',
    [profileId],
  );
  const plan = await accountPlan(manager, userId);
  const [{ usage }] = await manager.query<{ usage: number }[]>(
    'SELECT count(*)::int AS usage FROM ' +
      profileQuotaTables[resource] +
      ' WHERE profile_id=$1',
    [profileId],
  );
  assertPlanLimit(plan, resource, usage);
}

export async function assertMonthlyBookingQuota(
  manager: EntityManager,
  organizationId: string,
  timezone: string,
) {
  const plan = await workspacePlan(manager, organizationId);
  const [{ usage }] = await manager.query<{ usage: number }[]>(
    `SELECT count(*)::int AS usage FROM barber_appointments
       WHERE organization_id=$1
         AND created_at >= (date_trunc('month', statement_timestamp() AT TIME ZONE $2) AT TIME ZONE $2)`,
    [organizationId, timezone],
  );
  assertPlanLimit(plan, 'monthlyBookings', usage);
}
