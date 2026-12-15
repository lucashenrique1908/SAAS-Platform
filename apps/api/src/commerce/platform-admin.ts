import { effectivePlanCode, workspacePlan } from './entitlements.js';
import { isCommercialDemo } from './demo-billing.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import * as argon2 from 'argon2';
import { DataSource } from 'typeorm';
import { PlatformAdminGuard } from '../auth/guards/platform-admin.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';

import {
  applyStripeEvent,
  requireStripe,
  stripeConfig,
  type Period,
} from './stripe-billing.js';

import { LocalPlatformAdminGuard } from './platform-access.js';
import { PlatformMfaGuard } from './platform-mfa.js';

export const commercialLimitKeys = [
  'workspaces',
  'members',
  'resumes',
  'personalProjects',
  'applications',
  'freelanceProjects',
  'freelanceClients',
  'roadmaps',
  'professionals',
  'services',
  'customers',
  'monthlyBookings',
  'projectCredentials',
] as const;

class AdminAction {
  @IsString()
  @MaxLength(1024)
  password!: string;

  @Matches(/\S/)
  @MaxLength(250)
  reason!: string;
}

class ChangeBenefit extends AdminAction {
  @IsBoolean()
  enabled!: boolean;
}

class ChangeLimit extends AdminAction {
  @IsInt()
  @Min(0)
  @Max(100000)
  value!: number;
}

class PrivateReceipt extends AdminAction {
  @IsUUID()
  grantId!: string;

  @Matches(/^[a-zA-Z0-9._-]{1,100}$/)
  reference!: string;

  @IsInt()
  @Min(1)
  @Max(99999999)
  amountCents!: number;
}

class ChangePrice extends AdminAction {
  @IsIn(['month', 'year'])
  period!: Period;

  @IsInt()
  @Min(0)
  @Max(99999999)
  amountCents!: number;
}

const benefitKeys = [
  'reporting',
  'public-booking',
  'client-portal',
  'advanced-teams',
  'barber-notifications',
  'advanced-customization',
] as const;

class SavePrivatePlan extends AdminAction {
  @Matches(/^[a-z][a-z0-9-]{0,39}$/)
  code!: string;

  @Matches(/\S/)
  @MaxLength(100)
  label!: string;

  @IsString()
  @MaxLength(500)
  description!: string;

  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsUUID()
  clientId?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsArray()
  @IsIn(benefitKeys, { each: true })
  @IsOptional()
  benefits?: string[];
}

class GrantPlan extends AdminAction {
  @Matches(/^[a-z][a-z0-9-]{0,39}$/)
  plan!: string;

  @IsInt()
  @Min(1)
  @Max(730)
  @IsOptional()
  days?: number;
}

class AccountState extends AdminAction {
  @IsBoolean()
  active!: boolean;
}

class MethodCandidates {
  @Matches(/^[A-Z]{2}$/) country!: string;
  @IsArray()
  @ArrayUnique()
  @IsIn(['card', 'apple_pay', 'google_pay', 'mb_way', 'multibanco'], {
    each: true,
  })
  methods!: string[];
}
@Controller('super-admin')
@UseGuards(PlatformAdminGuard, LocalPlatformAdminGuard, PlatformMfaGuard)
export class PlatformAdminController {
  constructor(private readonly data: DataSource) {}
  @Get('payment-methods')
  methods() {
    return this.data.query(
      'SELECT country,methods,changed_at FROM payment_method_candidates ORDER BY country',
    );
  }
  @Post('payment-methods')
  async configure(
    @Req() req: AuthenticatedRequest,
    @Body() input: MethodCandidates,
  ) {
    if (
      input.country !== 'PT' &&
      input.methods.some((m) => ['mb_way', 'multibanco'].includes(m))
    )
      throw new BadRequestException();
    await this.data.query(
      'INSERT INTO payment_method_candidates(country,methods,changed_by) VALUES($1,$2,$3) ON CONFLICT(country) DO UPDATE SET methods=excluded.methods,changed_by=excluded.changed_by,changed_at=now()',
      [input.country, input.methods, req.authUser!.id],
    );
    return { configured: true, activated: false };
  }

  @Get()
  async dashboard(@Query('weeks') weeks?: string) {
    const period = weeks === '4' || weeks === '24' ? Number(weeks) : 12;
    const [growth, distribution] = await Promise.all([
      this.data.query(
        `WITH periods AS (
          SELECT generate_series(date_trunc('week',statement_timestamp(),'UTC')-($1::int-1)*interval '1 week',
             date_trunc('week',statement_timestamp(),'UTC'),interval '1 week') AS starts
        ), users_by_week AS (
          SELECT date_trunc('week',created_at,'UTC') AS starts,count(*)::int AS users FROM users
          WHERE created_at>=(SELECT min(starts) FROM periods) GROUP BY 1
        ), companies_by_week AS (
          SELECT date_trunc('week',created_at,'UTC') AS starts,count(*)::int AS companies FROM organizations
          WHERE workspace_kind='business' AND created_at>=(SELECT min(starts) FROM periods) GROUP BY 1
        ) SELECT starts,coalesce(u.users,0) AS users,coalesce(c.companies,0) AS companies
          FROM periods LEFT JOIN users_by_week u USING(starts) LEFT JOIN companies_by_week c USING(starts)
          ORDER BY starts`,
        [period],
      ),
      this.data.query(
        `WITH effective AS (
          SELECT u.is_active,u.email_verified_at,${effectivePlanCode('u.id', '$1')} AS plan,
            s.status AS stripe_status, s.renews_until AS stripe_renewal, s.grace_since AS stripe_grace,
            d.status AS demo_status,d.renews_until AS demo_renewal,d.grace_since AS demo_grace
          FROM users u LEFT JOIN commercial_stripe_accounts s ON s.user_id=u.id
          LEFT JOIN commercial_demo_billing d ON $1::boolean AND d.user_id=u.id
          WHERE u.platform_role='none'
        )
        SELECT 'plan' AS dimension,plan AS label,count(*)::int AS total FROM effective GROUP BY plan
        UNION ALL
        SELECT 'module',m.key,count(*)::int FROM organization_modules m JOIN organizations o ON o.id=m.organization_id
          WHERE m.enabled AND o.is_active GROUP BY m.key
        UNION ALL
        SELECT 'state',state,count(*)::int FROM (
          SELECT CASE WHEN NOT is_active THEN 'suspended' WHEN email_verified_at IS NULL THEN 'unverified'
            WHEN coalesce(stripe_status,demo_status)='past_due' AND plan='premium'
              AND coalesce(stripe_grace,demo_grace)+interval '72 hours'>statement_timestamp() THEN 'grace'
            WHEN plan='free' THEN 'free'
            WHEN coalesce(stripe_status,demo_status)='active' AND coalesce(stripe_renewal,demo_renewal)>statement_timestamp() AND plan='premium' THEN 'active'
            ELSE 'granted' END AS state FROM effective
        ) states GROUP BY state ORDER BY 1,2`,
        [isCommercialDemo()],
      ),
    ]);
    const [totals] = await this.data.query(`
      SELECT (SELECT count(*)::int FROM users) AS users,
        (SELECT count(*)::int FROM users WHERE is_active) AS "activeUsers",
        (SELECT count(*)::int FROM organizations) AS workspaces,
        (SELECT count(*)::int FROM organizations WHERE is_active) AS "activeWorkspaces"
    `);
    const plans = await this.data.query(
      'SELECT p.code,p.label,p.limits,p.monthly_cents AS "monthlyCents",annual_cents AS "annualCents",is_public AS "isPublic",enabled,description,a.client_id AS "clientId",a.external_project_id AS "projectId",capabilities FROM commercial_plans p LEFT JOIN commercial_plan_assignments a ON a.plan_code=p.code ORDER BY p.code',
    );
    return { totals, plans, growth, distribution, period };
  }

  @Post('private-plans')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async savePrivatePlan(
    @Req() req: AuthenticatedRequest,
    @Body() input: SavePrivatePlan,
  ) {
    if (
      ['free', 'premium'].includes(input.code) ||
      (input.projectId && !input.clientId)
    )
      throw new BadRequestException('Invalid private plan association.');
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    return this.data.transaction(async (manager) => {
      if (input.projectId) {
        const [project] = await manager.query<unknown[]>(
          `SELECT p.id FROM external_projects p
            JOIN organization_memberships m ON m.organization_id=p.organization_id
            WHERE p.id=$1 AND m.user_id=$2 AND m.role='owner'`,
          [input.projectId, input.clientId],
        );
        if (!project)
          throw new BadRequestException(
            'The project does not belong to the selected client.',
          );
      }
      if (input.clientId) {
        const [client] = await manager.query<unknown[]>(
          "SELECT id FROM users WHERE id=$1 AND is_active AND platform_role='none'",
          [input.clientId],
        );
        if (!client) throw new BadRequestException('Client unavailable.');
      }
      const capabilities = Object.fromEntries(
        benefitKeys.map((key) => [key, input.benefits?.includes(key) ?? false]),
      );
      const [saved] = await manager.query<unknown[]>(
        `INSERT INTO commercial_plans(code,label,description,enabled,limits,capabilities)
          SELECT $1,$2,$3,$4,limits,$5 FROM commercial_plans WHERE code='free'
          ON CONFLICT(code) DO UPDATE SET label=excluded.label,description=excluded.description,
          enabled=excluded.enabled,capabilities=excluded.capabilities
          WHERE NOT commercial_plans.is_public RETURNING code`,
        [
          input.code,
          input.label.trim(),
          input.description.trim(),
          input.enabled,
          capabilities,
        ],
      );
      if (!saved) throw new BadRequestException('Private plan unavailable.');
      if (input.clientId) {
        await manager.query(
          `INSERT INTO commercial_plan_assignments(plan_code,client_id,external_project_id) VALUES($1,$2,$3)
             ON CONFLICT(plan_code) DO UPDATE SET client_id=excluded.client_id,external_project_id=excluded.external_project_id`,
          [input.code, input.clientId, input.projectId ?? null],
        );
      } else {
        await manager.query(
          'DELETE FROM commercial_plan_assignments WHERE plan_code=$1',
          [input.code],
        );
      }

      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
          VALUES($1,'plan.private.save',$2,$3,$4)`,
        [
          actor,
          input.code,
          input.reason.trim(),
          {
            label: input.label.trim(),
            enabled: input.enabled,
            clientId: input.clientId,
            projectId: input.projectId,
            capabilities,
          },
        ],
      );
      return { success: true };
    });
  }

  @Get('plans/:code/prices')
  prices(@Param('code') code: string) {
    return this.data.query(
      `SELECT id,period,amount_cents AS "amountCents",effective_at AS "effectiveAt",
         stripe_price_id IS NOT NULL AS "stripeLinked"
       FROM commercial_price_versions WHERE plan_code=$1 ORDER BY id DESC LIMIT 50`,
      [code],
    );
  }

  @Patch('plans/:code/prices')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async changePrice(
    @Req() req: AuthenticatedRequest,
    @Param('code') code: string,
    @Body() input: ChangePrice,
  ) {
    if (code === 'free' || (code === 'premium' && input.amountCents < 50))
      throw new BadRequestException('Invalid price for this plan.');
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    return this.data.transaction(async (manager) => {
      const [plan] = await manager.query<
        { monthly_cents: number | null; annual_cents: number | null }[]
      >(
        'SELECT monthly_cents,annual_cents FROM commercial_plans WHERE code=$1 FOR UPDATE',
        [code],
      );
      if (!plan) throw new NotFoundException('Plan not found.');
      const [previous] = await manager.query<
        { id: string; stripe_price_id: string | null }[]
      >(
        'SELECT id,stripe_price_id FROM commercial_price_versions WHERE plan_code=$1 AND period=$2 ORDER BY id DESC LIMIT 1',
        [code, input.period],
      );
      const column =
        input.period === 'month' ? 'monthly_cents' : 'annual_cents';
      if (
        plan[column] === input.amountCents &&
        (code !== 'premium' || previous?.stripe_price_id || !stripeConfig())
      )
        return { success: true };
      let stripePriceId: string | null = null;
      if (code === 'premium' && stripeConfig()) {
        const { stripe, prices } = requireStripe();
        const basis = await stripe.prices.retrieve(
          previous?.stripe_price_id ?? prices[input.period],
        );
        if (
          basis.livemode ||
          basis.currency !== 'eur' ||
          basis.recurring?.interval !== input.period ||
          basis.recurring.interval_count !== 1
        )
          throw new BadRequestException(
            'The Stripe base price does not match the plan.',
          );
        if (
          previous &&
          !previous.stripe_price_id &&
          basis.unit_amount === plan[column]
        ) {
          await manager.query(
            'UPDATE commercial_price_versions SET stripe_price_id=$2 WHERE id=$1',
            [previous.id, basis.id],
          );
        }
        stripePriceId = (
          await stripe.prices.create(
            {
              currency: 'eur',
              product:
                typeof basis.product === 'string'
                  ? basis.product
                  : basis.product.id,
              unit_amount: input.amountCents,
              recurring: { interval: input.period },
              tax_behavior: basis.tax_behavior ?? undefined,
            },
            {
              idempotencyKey:
                'saas-price-' +
                input.period +
                '-' +
                previous?.id +
                '-' +
                input.amountCents,
            },
          )
        ).id;
      }
      await manager.query(
        'UPDATE commercial_plans SET ' + column + '=$2 WHERE code=$1',
        [code, input.amountCents],
      );
      await manager.query(
        'INSERT INTO commercial_price_versions(plan_code,period,amount_cents,stripe_price_id) VALUES($1,$2,$3,$4)',
        [code, input.period, input.amountCents, stripePriceId],
      );
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES($1,'plan.price',$2,$3,$4)`,
        [
          actor,
          code,
          input.reason.trim(),
          {
            period: input.period,
            before: plan[column],
            after: input.amountCents,
            stripeLinked: Boolean(stripePriceId),
          },
        ],
      );
      return { success: true };
    });
  }

  @Get('accounts')
  accounts(
    @Query('search') search: unknown,
    @Query('plan') plan?: string,
    @Query('state') state?: string,
    @Query('situation') situation?: string,
  ) {
    const filter =
      typeof search === 'string' ? search.trim().slice(0, 120) : '';
    return this.data.query(
      `
      SELECT u.id,u.email,u.is_active AS active,u.created_at AS "createdAt",
        commercial.plan, commercial.state,
        coalesce((SELECT jsonb_agg(to_jsonb(g)) FROM (
          SELECT id,plan_code AS "planCode",ends_at AS "endsAt"
          FROM commercial_grants WHERE user_id=u.id AND revoked_at IS NULL
            AND (ends_at IS NULL OR ends_at>statement_timestamp())
          ORDER BY starts_at DESC,id DESC LIMIT 20
        ) g),'[]'::jsonb) AS grants
      FROM users u
      LEFT JOIN commercial_stripe_accounts s ON s.user_id=u.id
      LEFT JOIN commercial_demo_billing d ON $2::boolean AND d.user_id=u.id
      CROSS JOIN LATERAL (SELECT ${effectivePlanCode('u.id', '$2')} AS plan) resolved
      CROSS JOIN LATERAL (SELECT resolved.plan,CASE
        WHEN resolved.plan='free' THEN 'free'
        WHEN resolved.plan='premium' AND coalesce(s.status,d.status)='past_due' THEN 'grace'
        WHEN resolved.plan='premium' AND coalesce(s.status,d.status)='active' THEN 'active'
        ELSE 'granted' END AS state) commercial
      WHERE u.platform_role='none' AND strpos(lower(u.email),lower($1))>0
        AND ($3::text IS NULL OR commercial.plan=$3)
        AND ($4::text IS NULL OR commercial.state=$4)
        AND ($5::text IS NULL OR $5=CASE WHEN NOT u.is_active THEN 'suspended'
          WHEN u.email_verified_at IS NULL THEN 'unverified' ELSE 'active' END)
      ORDER BY u.created_at DESC,u.id LIMIT 50
    `,
      [
        filter,
        isCommercialDemo(),
        plan ?? null,
        state ?? null,
        situation ?? null,
      ],
    );
  }

  @Get('accounts/:id')
  async account(@Param('id', ParseUUIDPipe) id: string) {
    const [account] = await this.data.query<unknown[]>(
      "SELECT id,email,is_active AS active FROM users WHERE id=$1 AND platform_role='none'",
      [id],
    );
    if (!account) throw new NotFoundException('Account not found.');
    const [memberships, grants, history] = await Promise.all([
      this.data.query(
        `SELECT o.name,o.slug,m.role,o.is_active AS active FROM organization_memberships m
          JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=$1 ORDER BY o.name,o.id`,
        [id],
      ),
      this.data.query(
        `SELECT id,plan_code AS "planCode",starts_at AS "startsAt",ends_at AS "endsAt",revoked_at AS "revokedAt",reason
          FROM commercial_grants WHERE user_id=$1 ORDER BY starts_at DESC,id DESC LIMIT 100`,
        [id],
      ),
      this.data.query(
        `SELECT id,operation,reason,created_at AS "createdAt" FROM platform_admin_audit
          WHERE subject=$1 AND (operation IN ('account.state','plan.grant','plan.revoke'))
          ORDER BY id DESC LIMIT 50`,
        [id],
      ),
    ]);
    return { account, memberships, grants, history };
  }

  @Get('subscriptions')
  async subscriptions(
    @Query('search') search?: string,
    @Query('source') source?: string,
    @Query('state') state?: string,
    @Query('page') requestedPage?: string,
  ) {
    const page = Math.min(
      10000,
      Math.max(
        1,
        /^\d{1,5}$/.test(requestedPage ?? '') ? Number(requestedPage) : 1,
      ),
    );
    const filters = [
      isCommercialDemo(),
      typeof search === 'string' ? search.trim().slice(0, 120) : '',
      source ?? null,
      state ?? null,
      page,
    ];
    const rows = await this.data.query<unknown[]>(
      `WITH subscriptions AS (
        SELECT 'stripe:'||s.user_id AS id,u.email,'premium' AS plan,'stripe' AS source,s.status,
          s.interval AS period,s.recurring_cents AS "amountCents",s.renews_until AS "renewsUntil",
          s.cancel_scheduled AS "cancelScheduled",s.grace_since+interval '72 hours' AS "graceUntil",
          s.customer_id AS "stripeCustomer",s.subscription_id AS "stripeSubscription",s.updated_at AS "changedAt",u.id AS "accountId"
          FROM commercial_stripe_accounts s JOIN users u ON u.id=s.user_id
        UNION ALL
        SELECT 'grant:'||g.id,u.email,g.plan_code,CASE WHEN p.is_public THEN 'manual' ELSE 'private' END,
          CASE WHEN g.revoked_at IS NOT NULL THEN 'revoked' WHEN NOT p.enabled THEN 'suspended'
               WHEN g.starts_at>statement_timestamp() THEN 'scheduled' WHEN g.ends_at<=statement_timestamp() THEN 'expired' ELSE 'active' END,
          NULL,NULL,NULL,false,NULL,NULL,NULL,g.starts_at,u.id
          FROM commercial_grants g JOIN users u ON u.id=g.user_id JOIN commercial_plans p ON p.code=g.plan_code
        UNION ALL
        SELECT 'demo:'||d.user_id,u.email,
          CASE WHEN (d.status='active' AND d.renews_until>statement_timestamp()) OR
            (d.status='past_due' AND d.grace_since+interval '72 hours'>statement_timestamp()) THEN 'premium' ELSE 'free' END,
          'simulation',d.status,d.period,NULL,d.renews_until,d.cancel_scheduled,
          d.grace_since+interval '72 hours',NULL,NULL,d.renews_until,u.id
          FROM commercial_demo_billing d JOIN users u ON u.id=d.user_id WHERE $1::boolean
      ) SELECT * FROM subscriptions WHERE strpos(lower(email),lower($2))>0
        AND ($3::text IS NULL OR source=$3) AND ($4::text IS NULL OR status=$4)
        ORDER BY "changedAt" DESC,id LIMIT 26 OFFSET (($5::int-1)*25)`,
      filters,
    );
    return { page, rows: rows.slice(0, 25), hasMore: rows.length > 25 };
  }

  @Get('subscriptions/:accountId')
  async subscriptionHistory(
    @Param('accountId', ParseUUIDPipe) accountId: string,
  ) {
    const [account] = await this.data.query<
      { id: string; email: string; planCode: string; planLabel: string }[]
    >(
      `SELECT u.id,u.email,p.code AS "planCode",p.label AS "planLabel"
       FROM users u JOIN commercial_plans p ON p.code=${effectivePlanCode('u.id', '$2')}
       WHERE u.id=$1 AND u.platform_role='none'`,
      [accountId, isCommercialDemo()],
    );
    if (!account) throw new NotFoundException('Account not found.');
    const [stripe, simulation, billing, grants, audit] = await Promise.all([
      this.data.query(
        `SELECT 'premium' AS plan,status,interval AS period,recurring_cents AS "amountCents",renews_until AS "renewsUntil",
          cancel_scheduled AS "cancelScheduled",grace_since AS "graceSince",updated_at AS "changedAt",
          grace_since+interval '72 hours' AS "graceUntil",customer_id AS "stripeCustomer",
          subscription_id AS "stripeSubscription"
        FROM commercial_stripe_accounts WHERE user_id=$1`,
        [accountId],
      ),
      this.data.query(
        `SELECT status,period,renews_until AS "renewsUntil",cancel_scheduled AS "cancelScheduled",
          grace_since AS "graceSince",grace_since+interval '72 hours' AS "graceUntil"
        FROM commercial_demo_billing WHERE user_id=$1 AND $2::boolean`,
        [accountId, isCommercialDemo()],
      ),
      this.data.query(
        `SELECT source_id AS reference,origin,kind,status,billed_cents AS "billedCents",
          paid_cents AS "paidCents",outstanding_cents AS "outstandingCents",
          occurred_at AS "occurredAt",paid_at AS "paidAt"
        FROM commercial_billing_records WHERE user_id=$1
        ORDER BY occurred_at DESC,source_id LIMIT 100`,
        [accountId],
      ),
      this.data.query(
        `SELECT id,plan_code AS plan,starts_at AS "startsAt",ends_at AS "endsAt",
          revoked_at AS "revokedAt",reason FROM commercial_grants WHERE user_id=$1
        ORDER BY starts_at DESC,id DESC LIMIT 100`,
        [accountId],
      ),
      this.data.query(
        `SELECT id,operation,reason,created_at AS "createdAt" FROM platform_admin_audit
        WHERE subject=$1 AND operation IN ('plan.grant','plan.revoke') ORDER BY id DESC LIMIT 100`,
        [accountId],
      ),
    ]);
    return { account, stripe, simulation, billing, grants, audit };
  }

  @Get('companies')
  companies(@Query('search') search: unknown) {
    const filter =
      typeof search === 'string' ? search.trim().slice(0, 120) : '';
    return this.data.query(
      `SELECT o.id, o.name, o.slug, o.is_active AS active, owner.email AS "ownerEmail",
           (SELECT count(*)::int FROM organization_memberships m WHERE m.organization_id=o.id) AS members,
           ARRAY(SELECT om.key FROM organization_modules om WHERE om.organization_id=o.id AND om.enabled ORDER BY om.key) AS modules
         FROM organizations o
         LEFT JOIN LATERAL (
           SELECT u.email FROM organization_memberships m
           JOIN users u ON u.id=m.user_id AND u.is_active
           WHERE m.organization_id=o.id AND m.role='owner'
           ORDER BY m.created_at,m.user_id LIMIT 1
         ) owner ON true
         WHERE o.workspace_kind='business' AND strpos(lower(o.name),lower($1))>0
         ORDER BY o.name,o.id LIMIT 50`,
      [filter],
    );
  }

  @Get('companies/:id')
  async company(@Param('id', ParseUUIDPipe) id: string) {
    const [company] = await this.data.query<{ id: string }[]>(
      'SELECT id,name,is_active AS active,administratively_suspended AS \"administrativelySuspended\",deactivated_at AS "deactivatedAt" FROM organizations WHERE id=$1 AND workspace_kind=\'business\'',
      [id],
    );
    if (!company) throw new NotFoundException('Company not found.');
    const [plan, [usage], history] = await Promise.all([
      workspacePlan(this.data, id),
      this.data.query(
        `SELECT
          (SELECT count(*)::int FROM organization_memberships WHERE organization_id=$1) AS members,
          (SELECT count(*)::int FROM barber_professionals WHERE organization_id=$1) AS professionals,
          (SELECT count(*)::int FROM barber_services WHERE organization_id=$1) AS services,
          (SELECT count(*)::int FROM barber_clients WHERE organization_id=$1) AS customers,
          (SELECT count(*)::int FROM developer_clients WHERE organization_id=$1) AS "freelanceClients",
          (SELECT count(*)::int FROM developer_work_projects WHERE organization_id=$1 AND status IN ('planned','active','review','suspended')) AS "freelanceProjects"`,
        [id],
      ),
      this.data.query(
        `SELECT id,operation,reason,created_at AS "createdAt" FROM platform_admin_audit
           WHERE subject=$1 AND operation='company.state' ORDER BY id DESC LIMIT 50`,
        [id],
      ),
    ]);
    return { company, plan, usage, history };
  }

  @Post('companies/:id/state')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async companyState(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AccountState,
  ) {
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    await this.data.transaction(async (manager) => {
      const [old] = await manager.query<
        { is_active: boolean; administratively_suspended: boolean }[]
      >(
        "SELECT is_active,administratively_suspended FROM organizations WHERE id=$1 AND workspace_kind='business' FOR UPDATE",
        [id],
      );
      if (!old) throw new NotFoundException('Company not found.');
      if (
        old.is_active === input.active &&
        old.administratively_suspended === !input.active
      )
        return;
      await manager.query(
        `UPDATE organizations SET is_active=$2,administratively_suspended=NOT $2,deactivated_at=CASE WHEN $2 THEN NULL ELSE statement_timestamp() END WHERE id=$1`,
        [id, input.active],
      );
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
          VALUES($1,'company.state',$2,$3,$4)`,
        [
          actor,
          id,
          input.reason.trim(),
          { before: old.is_active, after: input.active },
        ],
      );
    });
    return { success: true };
  }

  @Get('external-projects')
  externalProjects(
    @Query('search') search?: string,
    @Query('client') client?: string,
    @Query('company') company?: string,
    @Query('kind') kind?: string,
    @Query('state') state?: string,
  ) {
    const term = (value: unknown) =>
      typeof value === 'string' ? value.trim().slice(0, 120) : '';
    return this.data.query(
      `SELECT p.id,p.name,p.kind,p.active,o.name AS company,o.is_active AS "companyActive",
        owner.email AS "ownerEmail",client.email AS "clientEmail",a.plan_code AS "planCode",
        (SELECT count(*)::int FROM external_project_events e WHERE e.project_id=p.id) AS "eventCount"
      FROM external_projects p JOIN organizations o ON o.id=p.organization_id
      LEFT JOIN LATERAL (
        SELECT u.email FROM organization_memberships m JOIN users u ON u.id=m.user_id AND u.is_active
        WHERE m.organization_id=o.id AND m.role='owner' ORDER BY m.created_at,m.user_id LIMIT 1
      ) owner ON true
      LEFT JOIN commercial_plan_assignments a ON a.external_project_id=p.id
      LEFT JOIN users client ON client.id=a.client_id
      WHERE strpos(lower(p.name),lower($1))>0 AND strpos(lower(coalesce(client.email,owner.email,'')),lower($2))>0
        AND strpos(lower(o.name),lower($3))>0 AND ($4='' OR p.kind=$4)
        AND ($5='' OR $5=CASE WHEN p.active AND o.is_active THEN 'active' ELSE 'suspended' END)
      ORDER BY p.created_at DESC,p.id,a.plan_code LIMIT 100`,
      [term(search), term(client), term(company), term(kind), term(state)],
    );
  }

  @Get('external-projects/:id')
  async externalProject(@Param('id', ParseUUIDPipe) id: string) {
    const [project] = await this.data.query<unknown[]>(
      'SELECT id,name,active FROM external_projects WHERE id=$1',
      [id],
    );
    if (!project) throw new NotFoundException('Project not found.');
    const [credentials, events, history] = await Promise.all([
      this.data.query(
        `SELECT id,scopes,created_at AS "createdAt",expires_at AS "expiresAt",
        revoked_at AS "revokedAt",last_used_at AS "lastUsedAt" FROM external_project_credentials
        WHERE project_id=$1 ORDER BY created_at DESC,id LIMIT 100`,
        [id],
      ),
      this.data.query(
        `SELECT id,kind,created_at AS "createdAt" FROM external_project_events
        WHERE project_id=$1 ORDER BY id DESC LIMIT 50`,
        [id],
      ),
      this.data.query(
        `SELECT id,operation,reason,created_at AS "createdAt" FROM platform_admin_audit
        WHERE subject=$1 AND operation IN ('integration.state','integration.credential.revoke') ORDER BY id DESC LIMIT 50`,
        [id],
      ),
    ]);
    return { project, credentials, events, history };
  }

  @Get('external-projects/:id/errors')
  async integrationErrors(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('category') category?: string,
    @Query('before') before?: string,
  ) {
    if (
      before !== undefined &&
      (typeof before !== 'string' || !/^\d{1,18}$/.test(before))
    )
      throw new BadRequestException('Invalid cursor.');
    if (
      category !== undefined &&
      !['scope', 'conflict', 'validation', 'internal'].includes(category)
    )
      throw new BadRequestException('Invalid category.');
    const rows = await this.data.query<{ id: string }[]>(
      `SELECT id,correlation_id AS "correlationId",category,status,created_at AS "createdAt"
      FROM external_project_errors WHERE project_id=$1 AND ($2::text IS NULL OR category=$2)
        AND ($3::bigint IS NULL OR id<$3) ORDER BY id DESC LIMIT 51`,
      [id, category ?? null, before ?? null],
    );
    return {
      rows: rows.slice(0, 50),
      next: rows.length > 50 ? rows[49].id : null,
    };
  }

  @Post('external-projects/:id/state')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async projectState(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AccountState,
  ) {
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    await this.data.transaction(async (manager) => {
      const [old] = await manager.query<{ active: boolean }[]>(
        'SELECT active FROM external_projects WHERE id=$1 FOR UPDATE',
        [id],
      );
      if (!old) throw new NotFoundException('Project not found.');
      if (old.active === input.active) return;
      await manager.query(
        'UPDATE external_projects SET active=$2 WHERE id=$1',
        [id, input.active],
      );
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES($1,'integration.state',$2,$3,$4)`,
        [
          actor,
          id,
          input.reason.trim(),
          { before: old.active, after: input.active },
        ],
      );
    });
    return { success: true };
  }

  @Post('external-projects/:id/credentials/:credential/revoke')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async revokeProjectCredential(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('credential', ParseUUIDPipe) credential: string,
    @Body() input: AdminAction,
  ) {
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    await this.data.transaction(async (manager) => {
      const [changed] = await manager.query<unknown[]>(
        `WITH updated AS (
        UPDATE external_project_credentials SET revoked_at=statement_timestamp()
        WHERE id=$1 AND project_id=$2 AND revoked_at IS NULL RETURNING id)
        SELECT id FROM updated`,
        [credential, id],
      );
      if (!changed) throw new NotFoundException('Active credential not found.');
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES($1,'integration.credential.revoke',$2,$3,$4)`,
        [actor, id, input.reason.trim(), { credential }],
      );
    });
    return { success: true };
  }

  @Patch('plans/:code/benefits/:key')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async benefit(
    @Req() req: AuthenticatedRequest,
    @Param('code') code: string,
    @Param('key') key: string,
    @Body() input: ChangeBenefit,
  ) {
    if (
      !['free', 'premium'].includes(code) ||
      !benefitKeys.some((name) => name === key)
    )
      throw new NotFoundException('Public plan or benefit not found.');
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    await this.data.transaction(async (manager) => {
      const [plan] = await manager.query<{ before: boolean | null }[]>(
        'SELECT (capabilities->>$2)::boolean AS before FROM commercial_plans WHERE code=$1 AND is_public FOR UPDATE',
        [code, key],
      );
      if (!plan) throw new NotFoundException('Public plan not found.');
      await manager.query(
        'UPDATE commercial_plans SET capabilities=jsonb_set(capabilities,ARRAY[$2::text],to_jsonb($3::boolean)) WHERE code=$1',
        [code, key, input.enabled],
      );
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES($1,'plan.benefit',$2,$3,$4)`,
        [
          actor,
          code,
          input.reason.trim(),
          { key, before: plan.before, after: input.enabled },
        ],
      );
    });
    return { success: true };
  }

  @Get('billing')
  async billing(@Query('from') from?: string, @Query('to') to?: string) {
    for (const date of [from, to]) {
      if (
        date !== undefined &&
        (typeof date !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date)
      )
        throw new BadRequestException('Invalid date filter.');
    }
    if (from && to && from > to)
      throw new BadRequestException('Invalid date range.');
    const filter = `(($1::date IS NULL OR coalesce(paid_at,occurred_at) >= ($1::date::timestamp AT TIME ZONE 'UTC'))
      AND ($2::date IS NULL OR coalesce(paid_at,occurred_at) < (($2::date+1)::timestamp AT TIME ZONE 'UTC')))`;
    const [totals, rows] = await Promise.all([
      this.data.query(
        `SELECT
          coalesce(sum(paid_cents) FILTER(WHERE kind='invoice'),0)::text AS "subscriptionCents",
          coalesce(sum(paid_cents) FILTER(WHERE kind='receipt'),0)::text AS "privateCents",
          coalesce(sum(paid_cents) FILTER(WHERE kind='refund'),0)::text AS "refundCents",
          coalesce(sum(outstanding_cents) FILTER(WHERE status='open'),0)::text AS "pendingCents",
          coalesce(sum(outstanding_cents) FILTER(WHERE status='refused'),0)::text AS "refusedCents",
          (SELECT coalesce(round(sum(CASE interval WHEN 'year' THEN recurring_cents/12.0 ELSE recurring_cents END)),0)::text
            FROM commercial_stripe_accounts WHERE status='active' AND renews_until>statement_timestamp()) AS "monthlyRecurringCents",
          count(*)::int AS "recordCount"
          FROM commercial_billing_records WHERE ${filter}`,
        [from ?? null, to ?? null],
      ),
      this.data.query(
        `SELECT source_id AS id, origin,kind,status,billed_cents AS "billedCents",paid_cents AS "paidCents",
          outstanding_cents AS "outstandingCents",occurred_at AS "occurredAt",paid_at AS "paidAt"
          FROM commercial_billing_records WHERE ${filter} ORDER BY occurred_at DESC,source_id LIMIT 500`,
        [from ?? null, to ?? null],
      ),
    ]);
    return { totals: totals[0], rows };
  }

  @Post('billing/private-receipts')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async privateReceipt(
    @Req() req: AuthenticatedRequest,
    @Body() input: PrivateReceipt,
  ) {
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    return this.data.transaction(async (manager) => {
      const id = 'private:' + input.reference;
      const [receipt] = await manager.query<unknown[]>(
        `INSERT INTO commercial_billing_records(source_id,user_id,origin,kind,status,billed_cents,paid_cents,outstanding_cents,occurred_at,paid_at)
          SELECT $1,g.user_id,'private-plan','receipt','paid',$2,$2,0,statement_timestamp(),statement_timestamp()
          FROM commercial_grants g JOIN commercial_plans p ON p.code=g.plan_code AND NOT p.is_public WHERE g.id=$3
          ON CONFLICT(source_id) DO NOTHING RETURNING source_id`,
        [id, input.amountCents, input.grantId],
      );
      if (!receipt)
        throw new ConflictException(
          'Private grant not found or reference already recorded.',
        );
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
          VALUES($1,'billing.private.receipt',$2,$3,$4)`,
        [
          actor,
          input.grantId,
          input.reason.trim(),
          { reference: input.reference, amountCents: input.amountCents },
        ],
      );
      return { success: true };
    });
  }

  @Post('billing/stripe-events/:eventId/reprocess')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async reprocessStripeEvent(
    @Req() req: AuthenticatedRequest,
    @Param('eventId') eventId: string,
    @Body() input: AdminAction,
  ) {
    if (!/^evt_[a-zA-Z0-9]{1,90}$/.test(eventId))
      throw new BadRequestException('Invalid event identifier.');
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    const config = requireStripe();
    const event = await config.stripe.events.retrieve(eventId);
    const result = await applyStripeEvent(this.data, config, event);
    await this.data.query(
      `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
         VALUES($1,'billing.stripe.reprocess',$2,$3,$4)`,
      [
        actor,
        eventId.slice(0, 80),
        input.reason.trim(),
        { event: eventId, type: event.type },
      ],
    );
    return result;
  }

  @Get('audit')
  audit(@Query('before') before: unknown) {
    const cursor =
      typeof before === 'string' && /^[1-9]\d{0,17}$/.test(before)
        ? before
        : null;
    return this.data.query(
      `SELECT a.id, a.operation, a.subject, a.created_at AS "createdAt",
               u.email AS "actorEmail"
       FROM platform_admin_audit a LEFT JOIN users u ON u.id=a.actor_id
       WHERE ($1::bigint IS NULL OR a.id<$1::bigint)
       ORDER BY a.id DESC LIMIT 50`,
      [cursor],
    );
  }

  private async reauthenticate(userId: string, password: string) {
    const [account] = await this.data.query<{ hash: string }[]>(
      `SELECT password_hash AS hash FROM users u JOIN platform_administrators a ON a.user_id=u.id
        WHERE u.id=$1 AND u.is_active AND u.platform_role='platform_admin'`,
      [userId],
    );
    if (!account || !(await argon2.verify(account.hash, password)))
      throw new ForbiddenException('Reauthentication required.');
  }

  @Patch('plans/:code/limits/:key')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async limit(
    @Req() req: AuthenticatedRequest,
    @Param('code') code: string,
    @Param('key') key: string,
    @Body() input: ChangeLimit,
  ) {
    if (!commercialLimitKeys.some((item) => item === key))
      throw new NotFoundException('Limit not found.');
    if (key === 'projectCredentials' && input.value > 20)
      throw new BadRequestException('Technical credential limit is twenty.');
    if (key === 'resumes' && input.value > 3)
      throw new ForbiddenException('Technical CV limit is three.');
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    await this.data.transaction(async (manager) => {
      const [old] = await manager.query<{ value: number }[]>(
        'SELECT limits->>$2 AS value FROM commercial_plans WHERE code=$1 FOR UPDATE',
        [code, key],
      );
      if (!old) throw new NotFoundException('Plan not found.');
      await manager.query(
        'UPDATE commercial_plans SET limits=jsonb_set(limits,ARRAY[$2::text],to_jsonb($3::int)) WHERE code=$1',
        [code, key, input.value],
      );
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES ($1,'plan.limit', $2,$3,$4)`,
        [
          actor,
          code,
          input.reason.trim(),
          { key, value: input.value, old: old.value },
        ],
      );
    });
    return { success: true };
  }

  @Post('accounts/:user/grants')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async grant(
    @Req() req: AuthenticatedRequest,
    @Param('user', ParseUUIDPipe) user: string,
    @Body() input: GrantPlan,
  ) {
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    return this.data.transaction(async (manager) => {
      const [grant] = await manager.query<{ id: string }[]>(
        `INSERT INTO commercial_grants(user_id,plan_code,created_by,reason,ends_at)
        SELECT u.id,p.code,$3,$4,statement_timestamp()+make_interval(days=>$5)
        FROM users u CROSS JOIN commercial_plans p
        WHERE u.id=$1 AND p.code=$2 AND u.is_active AND p.enabled
          AND NOT EXISTS(SELECT 1 FROM commercial_plan_assignments a WHERE a.plan_code=p.code AND a.client_id<>u.id) RETURNING id`,
        [user, input.plan, actor, input.reason.trim(), input.days ?? null],
      );
      if (!grant) throw new NotFoundException('Account or plan not found.');
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES ($1,'plan.grant',$2,$3,$4)`,
        [
          actor,
          user,
          input.reason.trim(),
          { plan: input.plan, grant: grant.id },
        ],
      );
      return grant;
    });
  }

  @Post('accounts/:user/grants/:grant/revoke')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async revokeGrant(
    @Req() req: AuthenticatedRequest,
    @Param('user', ParseUUIDPipe) user: string,
    @Param('grant', ParseUUIDPipe) grant: string,
    @Body() input: AdminAction,
  ) {
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    await this.data.transaction(async (manager) => {
      const [updated] = await manager.query<{ id: string; plan: string }[]>(
        `WITH revoked AS (
           UPDATE commercial_grants SET revoked_at=statement_timestamp()
           WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL
           RETURNING id, plan_code AS plan
         ) SELECT * FROM revoked`,
        [grant, user],
      );
      if (!updated) throw new NotFoundException('Active grant not found.');
      await manager.query(
        `INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
          VALUES ($1,'plan.revoke',$2,$3,$4)`,
        [actor, user, input.reason.trim(), { grant, plan: updated.plan }],
      );
    });
    return { success: true };
  }

  @Post('accounts/:user/state')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async changeAccountState(
    @Req() req: AuthenticatedRequest,
    @Param('user', ParseUUIDPipe) user: string,
    @Body() input: AccountState,
  ) {
    const actor = req.authUser!.id;
    await this.reauthenticate(actor, input.password);
    await this.data.transaction(async (manager) => {
      const [account] = await manager.query<unknown[]>(
        `
        WITH updated AS (
          UPDATE users SET is_active=$2,updated_at=now() WHERE id=$1 AND platform_role='none'
          RETURNING id
        ) SELECT id FROM updated`,
        [user, input.active],
      );
      if (!account) throw new NotFoundException('Managed account not found.');
      if (!input.active)
        await manager.query(
          'UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
          [user],
        );
      await manager.query(
        `
        INSERT INTO platform_admin_audit(actor_id,operation,subject,reason,details)
        VALUES($1,'account.state',$2,$3,$4)`,
        [actor, user, input.reason.trim(), { active: input.active }],
      );
    });
    return { success: true };
  }
}
