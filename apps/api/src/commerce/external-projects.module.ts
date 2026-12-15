import { assertPlanLimit, workspacePlan } from './entitlements.js';
import { consume } from '../auth/guards/shared-limits.guard.js';
import {
  ConnectController,
  ProfessionalConnectController,
  ConnectEventsController,
} from './connect.controller.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpException,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { Public } from '../auth/decorators/public.decorator.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { SignedWebhook } from '../auth/guards/csrf.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';

const scopes = ['events:read', 'events:write'] as const;
type Scope = (typeof scopes)[number];

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

class ExternalProjectInput {
  @Matches(/\S/)
  @MaxLength(120)
  name!: string;

  @IsIn(['education', 'retail', 'services', 'booking', 'custom'])
  kind!: string;
}

class CredentialInput {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(scopes, { each: true })
  scopes!: Scope[];

  @IsInt()
  @Min(1)
  @Max(365)
  days!: number;

  @IsOptional()
  @IsUUID()
  replaces?: string;
}

class ExternalEventInput {
  @Matches(/^[a-zA-Z0-9._:-]{1,120}$/)
  externalId!: string;

  @IsIn([
    'student.enrolled',
    'lesson.completed',
    'student.payment-recorded',
    'student.status',
    'subscription.status',
    'payment.status',
  ])
  kind!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000000000)
  amountCents?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  sequence?: number;

  @IsOptional()
  @IsIn(['active', 'inactive', 'canceled', 'pending', 'paid', 'refused'])
  status?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  renewalOn?: string;
}

@Controller('organizations/:slug/external-projects')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner')
class ExternalProjectManagementController {
  constructor(private readonly data: DataSource) {}

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return this.data.query(
      `
      SELECT p.id,p.name,p.kind,p.active,
        event_totals."eventCount",
        CASE WHEN p.kind='education' THEN jsonb_build_object(
          'enrolledStudents',education_stats."totalStudents",
          'receivedCents',(event_totals."receivedCents"::bigint+education_stats.received)::text,
          'receivedThisMonthCents',(event_totals."receivedThisMonthCents"::bigint+education_stats.monthly)::text,
          'lastEventAt',event_totals."lastEventAt",
          'activeStudents',education_stats."activeStudents",
          'activeSubscriptions',education_stats."activeSubscriptions",
          'canceledSubscriptions',education_stats."canceledSubscriptions",
          'upcomingRenewals',education_stats."upcomingRenewals",
          'pendingCents',education_stats."pendingCents",
          'paymentHistory',education_stats."paymentHistory"
        ) END AS education,
        coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'scopes',c.scopes,'expiresAt',c.expires_at))
          FROM external_project_credentials c WHERE c.project_id=p.id AND c.revoked_at IS NULL
          AND c.expires_at>statement_timestamp()),'[]'::jsonb) AS credentials
      FROM external_projects p
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS "eventCount",
          coalesce(sum((e.payload->>'amountCents')::bigint)
            FILTER (WHERE e.kind='student.payment-recorded'),0)::text AS "receivedCents",
          coalesce(sum((e.payload->>'amountCents')::bigint)
            FILTER (WHERE e.kind='student.payment-recorded'
              AND e.created_at>=date_trunc('month',statement_timestamp(),'UTC')),0)::text AS "receivedThisMonthCents",
          max(e.created_at) AS "lastEventAt"
        FROM external_project_events e WHERE e.project_id=p.id
      ) event_totals
      LEFT JOIN LATERAL (
        WITH status_events AS (
          SELECT id,kind,payload,created_at,
            CASE WHEN kind='student.enrolled' THEN 'student.status' ELSE kind END AS category,
            coalesce(nullif(payload->>'reference',''),external_id) AS reference
          FROM external_project_events WHERE project_id=p.id
            AND kind IN ('student.status','student.enrolled','subscription.status','payment.status')
        ), current_state AS (
          SELECT DISTINCT ON (category,reference) *
          FROM status_events ORDER BY category,reference,(payload->>'sequence')::int DESC NULLS LAST,id DESC
        )
        SELECT count(*) FILTER(WHERE category='student.status')::int AS "totalStudents",
          coalesce(sum((payload->>'amountCents')::bigint) FILTER(WHERE category='payment.status' AND payload->>'status'='paid'),0) AS received,
          coalesce(sum((payload->>'amountCents')::bigint) FILTER(WHERE category='payment.status' AND payload->>'status'='paid'
             AND created_at>=date_trunc('month',statement_timestamp(),'UTC')),0) AS monthly,
          count(*) FILTER(WHERE category='student.status' AND coalesce(payload->>'status','active')='active')::int AS "activeStudents",
          count(*) FILTER(WHERE category='subscription.status' AND payload->>'status'='active')::int AS "activeSubscriptions",
          count(*) FILTER(WHERE category='subscription.status' AND payload->>'status'='canceled')::int AS "canceledSubscriptions",
          count(*) FILTER(WHERE category='subscription.status' AND payload->>'status'='active'
            AND (payload->>'renewalOn')::date BETWEEN (statement_timestamp() AT TIME ZONE 'UTC')::date
            AND (statement_timestamp() AT TIME ZONE 'UTC')::date+30)::int AS "upcomingRenewals",
          coalesce(sum((payload->>'amountCents')::bigint) FILTER(WHERE category='payment.status' AND payload->>'status'='pending'),0)::text AS "pendingCents",
          coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY h."receivedAt" DESC,h.id::bigint DESC) FROM (
            SELECT id::text,coalesce(payload->>'reference',external_id) AS reference,
              coalesce(payload->>'status','paid') AS status,payload->>'amountCents' AS "amountCents",created_at AS "receivedAt"
            FROM external_project_events WHERE project_id=p.id AND kind IN ('payment.status','student.payment-recorded')
            ORDER BY created_at DESC,external_project_events.id DESC LIMIT 20
          ) h),'[]'::jsonb) AS "paymentHistory"
        FROM current_state
      ) education_stats ON p.kind='education'
      WHERE p.organization_id=$1 ORDER BY p.created_at DESC,p.id LIMIT 100
    `,
      [req.organization!.id],
    );
  }

  @Post()
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() input: ExternalProjectInput,
  ) {
    const [project] = await this.data.query<unknown[]>(
      `
      INSERT INTO external_projects(organization_id,name,kind) VALUES($1,$2,$3)
      ON CONFLICT(organization_id,name) DO NOTHING RETURNING id,name,kind
    `,
      [req.organization!.id, input.name.trim(), input.kind],
    );
    if (!project)
      throw new ConflictException('Project name is already in use.');
    return project;
  }

  @Post(':id/credentials')
  @Header('Cache-Control', 'private, no-store')
  async issue(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CredentialInput,
  ) {
    const secret = randomBytes(32).toString('base64url');
    return this.data.transaction(async (manager) => {
      const [project] = await manager.query<unknown[]>(
        'SELECT id FROM external_projects WHERE organization_id=$1 AND id=$2 AND active FOR UPDATE',
        [req.organization!.id, id],
      );
      if (!project) throw new NotFoundException('Project not found.');
      if (input.replaces) {
        const [revoked] = await manager.query<unknown[]>(
          `WITH updated AS (
            UPDATE external_project_credentials SET revoked_at=statement_timestamp()
            WHERE project_id=$1 AND id=$2 AND revoked_at IS NULL RETURNING id
          ) SELECT id FROM updated`,
          [id, input.replaces],
        );
        if (!revoked) throw new NotFoundException('Credential not found.');
      }
      const [usage] = await manager.query<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM external_project_credentials
          WHERE project_id=$1 AND revoked_at IS NULL AND expires_at>statement_timestamp()`,
        [id],
      );
      const plan = await workspacePlan(manager, req.organization!.id);
      assertPlanLimit(plan, 'projectCredentials', usage.count);
      const [credential] = await manager.query<
        { id: string; expiresAt: Date }[]
      >(
        `INSERT INTO external_project_credentials(project_id,digest,scopes,expires_at)
          VALUES($1,$2,$3,statement_timestamp()+make_interval(days=>$4))
          RETURNING id,expires_at AS "expiresAt"`,
        [id, digest(secret), input.scopes, input.days],
      );
      await manager.query(
        `INSERT INTO organization_activity(organization_id,actor_user_id,type,details)
          VALUES($1,$2,$3,$4)`,
        [
          req.organization!.id,
          req.authUser!.id,
          input.replaces
            ? 'integration.credential.rotate'
            : 'integration.credential.issue',
          {
            projectId: id,
            credentialId: credential.id,
            replaces: input.replaces,
          },
        ],
      );
      return { ...credential, secret };
    });
  }

  @Post(':id/credentials/:credential/revoke')
  async revoke(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('credential', ParseUUIDPipe) credential: string,
  ) {
    const [row] = await this.data.query<unknown[]>(
      `
      WITH credential AS (
        SELECT c.id,c.revoked_at FROM external_project_credentials c JOIN external_projects p ON p.id=c.project_id
        WHERE p.organization_id=$1 AND p.id=$2 AND c.id=$3 FOR UPDATE OF c
      ), revoked AS (
        UPDATE external_project_credentials c SET revoked_at=statement_timestamp()
        FROM credential old WHERE c.id=old.id AND old.revoked_at IS NULL RETURNING c.id
      ), audit AS (
        INSERT INTO organization_activity(organization_id,actor_user_id,type,details)
        SELECT $1,$4,'integration.credential.revoke',jsonb_build_object('projectId',$2::uuid,'credentialId',id)
        FROM revoked
      ) SELECT id FROM credential
    `,
      [req.organization!.id, id, credential, req.authUser!.id],
    );
    if (!row) throw new NotFoundException('Credential not found.');
    return { success: true };
  }
}

@Public()
@Controller('api/v1/integrations')
@Throttle({ default: { limit: 30, ttl: 60000 } })
class ExternalEventsController {
  private readonly logger = new Logger(ExternalEventsController.name);
  constructor(private readonly data: DataSource) {}

  private async authorize(
    manager: EntityManager,
    authorization: string | undefined,
    scope: Scope,
    identify: (id: string) => void,
  ) {
    const token = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(authorization ?? '')?.[1];
    if (!token)
      throw new UnauthorizedException('Integration credential required.');
    const [credential] = await manager.query<
      { id: string; projectId: string; scopes: Scope[] }[]
    >(
      `
      SELECT c.id,c.project_id AS "projectId",c.scopes FROM external_project_credentials c
      JOIN external_projects p ON p.id=c.project_id AND p.active
      JOIN organizations o ON o.id=p.organization_id AND o.is_active
      WHERE c.digest=$1 AND c.revoked_at IS NULL AND c.expires_at>statement_timestamp()
      FOR UPDATE OF c
    `,
      [digest(token)],
    );
    if (!credential)
      throw new UnauthorizedException('Integration credential unavailable.');
    identify(credential.projectId);
    if (!credential.scopes.includes(scope))
      throw new ForbiddenException('Scope required.');
    await consume(manager, 'integration', 'credential:' + credential.id);
    await manager.query(
      'UPDATE external_project_credentials SET last_used_at=now() WHERE id=$1',
      [credential.id],
    );
    return credential.projectId;
  }

  private async runForProject<T>(
    authorization: string | undefined,
    scope: Scope,
    operation: (manager: EntityManager, projectId: string) => Promise<T>,
  ) {
    let projectId: string | undefined;
    try {
      return await this.data.transaction(async (manager) => {
        const id = await this.authorize(
          manager,
          authorization,
          scope,
          (ref) => {
            projectId = ref;
          },
        );
        return operation(manager, id);
      });
    } catch (error) {
      if (!projectId) throw error;
      const correlationId = randomUUID();
      const status = error instanceof HttpException ? error.getStatus() : 500;
      const category =
        status === 403
          ? 'scope'
          : status === 409
            ? 'conflict'
            : status === 400
              ? 'validation'
              : 'internal';
      try {
        await this.data.query(
          'INSERT INTO external_project_errors(project_id,correlation_id,category,status) VALUES($1,$2,$3,$4)',
          [projectId, correlationId, category, status],
        );
      } catch {
        this.logger.warn('Integration error metadata could not be recorded.');
      }
      const message =
        error instanceof HttpException
          ? error.message
          : 'Integration request failed.';
      throw new HttpException(
        { statusCode: status, message, correlationId },
        status,
      );
    }
  }

  @Get('events')
  @Header('Cache-Control', 'private, no-store')
  list(
    @Headers('authorization') authorization: string | undefined,
    @Query('before') before: unknown,
  ) {
    if (
      before !== undefined &&
      (typeof before !== 'string' ||
        !/^[1-9]\d{0,18}$/.test(before) ||
        BigInt(before) > 9223372036854775807n)
    ) {
      throw new BadRequestException('Invalid event cursor.');
    }
    return this.runForProject(
      authorization,
      'events:read',
      async (manager, projectId) => {
        return manager.query(
          `
        SELECT id::text,external_id AS "externalId",kind,payload,created_at AS "createdAt"
        FROM external_project_events e WHERE e.project_id=$1 AND ($2::bigint IS NULL OR e.id<$2::bigint) ORDER BY e.id DESC LIMIT 50
      `,
          [projectId, before ?? null],
        );
      },
    );
  }

  @Post('events')
  @SignedWebhook()
  ingest(
    @Headers('authorization') authorization: string | undefined,
    @Body() input: ExternalEventInput,
  ) {
    return this.runForProject(
      authorization,
      'events:write',
      async (manager, projectId) => {
        const { externalId, kind, reference, amountCents } = input;
        const { sequence, status, renewalOn } = input;
        const states: Record<string, readonly string[]> = {
          'student.status': ['active', 'inactive'],
          'subscription.status': ['active', 'canceled'],
          'payment.status': ['pending', 'paid', 'refused'],
        };
        const allowed = Object.hasOwn(states, kind) ? states[kind] : undefined;
        if (
          allowed &&
          (!status ||
            !allowed.includes(status) ||
            !reference?.trim() ||
            !sequence ||
            (kind === 'payment.status' &&
              (amountCents == null || amountCents <= 0)) ||
            (kind !== 'payment.status' && amountCents != null) ||
            (kind !== 'subscription.status' && renewalOn != null))
        ) {
          throw new BadRequestException('Invalid education status event.');
        }
        if (
          !allowed &&
          (sequence != null || status != null || renewalOn != null)
        )
          throw new BadRequestException(
            'Status fields require a status event.',
          );
        if (allowed) {
          await manager.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [JSON.stringify([projectId, kind, reference, sequence])],
          );
          const [other] = await manager.query<unknown[]>(
            `SELECT id FROM external_project_events WHERE project_id=$1 AND kind=$2
            AND payload->>'reference'=$3 AND (payload->>'sequence')::int=$4 AND external_id<>$5 LIMIT 1`,
            [projectId, kind, reference, sequence, externalId],
          );
          if (other)
            throw new ConflictException(
              'This status sequence was already used.',
            );
        }
        const payload = { reference, amountCents, sequence, status, renewalOn };

        const [event] = await manager.query<{ id: string }[]>(
          `
        INSERT INTO external_project_events(project_id,external_id,kind,payload)
        VALUES($1,$2,$3,$4) ON CONFLICT(project_id,external_id) DO NOTHING RETURNING id::text
      `,
          [projectId, externalId, kind, payload],
        );
        if (event) return { ...event, duplicate: false };
        const [prior] = await manager.query<{ id: string; matches: boolean }[]>(
          `
        SELECT id::text,kind=$3 AND payload=$4::jsonb AS matches
        FROM external_project_events WHERE project_id=$1 AND external_id=$2
      `,
          [projectId, externalId, kind, payload],
        );
        if (!prior?.matches)
          throw new ConflictException(
            'External event identifier already used.',
          );
        return { id: prior.id, duplicate: true };
      },
    );
  }
}

import { SimulationController } from './settlement.js';
import { ChannelController } from './channels.js';

@Module({
  imports: [TypeOrmModule.forFeature([Organization, OrganizationMembership])],
  controllers: [
    ExternalProjectManagementController,
    ExternalEventsController,
    ConnectController,
    ProfessionalConnectController,
    SimulationController,
    ChannelController,
    ConnectEventsController,
  ],
  providers: [OrganizationAccessGuard],
})
export class ExternalProjectsModule {}
