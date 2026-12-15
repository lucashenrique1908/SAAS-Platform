import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { assertWorkspaceBenefit } from '../commerce/entitlements.js';
import { checkedPdf } from '../documents/quarantine.js';
import { localScanner } from '../documents/clamd.js';
import {
  assertCapabilityAccess,
  capabilityMode,
} from '../organizations/workspace-capabilities.js';
import { FinanceService } from '../finance/finance.service.js';
import type { FinanceSettlementDto } from '../finance/finance.dto.js';
import type {
  WorkDeliveryDto,
  WorkFinanceFiltersDto,
} from '../projects/work-projects.dto.js';
import {
  projectAccess,
  WorkProjects,
  type WorkScope,
} from '../projects/work-projects.js';

const tokenDigest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const portalAccess = `SELECT p.organization_id,p.id AS project_id,coalesce(c.mode,'active')='active' AS writable
  FROM developer_work_portals t JOIN developer_work_projects p
    ON p.organization_id=t.organization_id AND p.id=t.project_id
  JOIN organizations o ON o.id=p.organization_id AND o.is_active
  JOIN organization_modules m ON m.organization_id=o.id AND m.key='developer' AND m.enabled
  LEFT JOIN workspace_capabilities c ON c.organization_id=o.id AND c.key='projects'
    AND c.mode<>'active'
  WHERE coalesce(c.mode,'active')<>'blocked'
    AND t.token_hash=$1 AND t.expires_at>now() AND p.status<>'archived'`;
function portalDigest(token: string) {
  if (!/^[\w-]{43}$/.test(token))
    throw new NotFoundException('Portal not found.');
  return tokenDigest(token);
}

export function developerWorkScope(request: AuthenticatedRequest): WorkScope {
  return {
    organization: request.organization!.id,
    user: request.authUser!.id,
    manager: request.organizationMembership!.role !== 'member',
  };
}

@Injectable()
export class DeveloperOperationsService extends WorkProjects {
  constructor(
    data: DataSource,
    private readonly ledger: FinanceService,
  ) {
    super(data);
  }

  async overview(scope: WorkScope) {
    const [summary] = await this.data.query<Record<string, number>[]>(
      `
      WITH visible_projects AS (
        SELECT p.id,p.status,p.due_on FROM developer_work_projects p
        WHERE p.organization_id=$1 AND ${projectAccess}
          AND NOT EXISTS (SELECT 1 FROM workspace_capabilities c
            WHERE c.organization_id=$1 AND c.key='projects' AND c.mode='blocked')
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
    const showFinance =
      (await capabilityMode(this.data, scope.organization, 'finance')) !==
        'blocked' &&
      (await capabilityMode(this.data, scope.organization, 'projects')) !==
        'blocked';
    const finance = showFinance
      ? await this.data.query(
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
        )
      : null;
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

  async attachFinance(scope: WorkScope, projectId: string, entryId: string) {
    return this.data.transaction(async (manager) => {
      await assertCapabilityAccess(
        manager,
        scope.organization,
        'finance',
        true,
      );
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
    scope: WorkScope,
    projectId: string,
    pendingId: string,
    input: FinanceSettlementDto,
  ) {
    return this.data.transaction(async (manager) => {
      await assertCapabilityAccess(
        manager,
        scope.organization,
        'finance',
        true,
      );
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
    scope: WorkScope,
    projectId: string,
    filters: WorkFinanceFiltersDto,
  ) {
    await assertCapabilityAccess(this.data, scope.organization, 'finance');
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

  async setPortal(scope: WorkScope, projectId: string, enabled: boolean) {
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
      await assertWorkspaceBenefit(
        manager,
        scope.organization,
        'client-portal',
      );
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
         AND NOT EXISTS (SELECT 1 FROM workspace_capabilities c
           WHERE c.organization_id=$1 AND c.key='finance' AND c.mode='blocked')
         AND m.source='MANUAL' AND m.kind='INCOME' AND m.status IN ('PENDING','SETTLED')
       ORDER BY m.effective_at DESC,m.id LIMIT 100`,
      params,
    );
    return { messages, approvals, documents, shared };
  }

  teamActivity(scope: WorkScope, id: string) {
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

  async teamMessage(scope: WorkScope, id: string, body: string) {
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
       INSERT INTO developer_portal_messages(organization_id,project_id,body) SELECT organization_id,project_id,$2 FROM a WHERE writable RETURNING id`,
      [portalDigest(token), body.trim()],
    );
    if (!saved) throw new NotFoundException('Portal not found.');
    return { success: true };
  }

  async clientApproval(token: string, delivery: string, decision: string) {
    const [saved] = await this.data.query<unknown[]>(
      `WITH a AS (${portalAccess}) INSERT INTO developer_portal_approvals(organization_id,project_id,delivery_id,decision)
       SELECT d.organization_id,d.project_id,d.id,$3 FROM a JOIN developer_work_deliveries d USING (organization_id,project_id)
       WHERE d.id=$2 AND d.published AND a.writable RETURNING sequence`,
      [portalDigest(token), delivery, decision],
    );
    if (!saved) throw new NotFoundException('Delivery not found.');
    return { success: true };
  }

  async uploadPortalDocument(
    scope: WorkScope,
    id: string,
    name: string,
    content: Buffer,
  ) {
    const inspected = await checkedPdf(
      localScanner,
      { name, mime: 'application/pdf', data: content },
      5 * 1024 * 1024,
    );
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
          inspected,
        ],
      );
      if (!document)
        throw new ConflictException('A project can hold up to ten documents.');
      return document;
    });
  }

  setPortalShare(
    scope: WorkScope,
    id: string,
    resource: 'document' | 'finance',
    target: string,
    published: boolean,
  ) {
    return this.data.transaction(async (manager) => {
      if (resource === 'finance')
        await assertCapabilityAccess(
          manager,
          scope.organization,
          'finance',
          true,
        );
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

  async teamDocument(scope: WorkScope, projectId: string, id: string) {
    const [file] = await this.data.query<{ content: Buffer }[]>(
      'SELECT content FROM developer_portal_documents WHERE organization_id=$1 AND project_id=$2 AND id=$3',
      [scope.organization, projectId, id],
    );
    if (!file) throw new NotFoundException('Document not found.');
    return file.content;
  }

  async saveDelivery(
    scope: WorkScope,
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
