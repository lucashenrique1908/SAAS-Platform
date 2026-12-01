import { Throttle } from '@nestjs/throttler';
import {
  Body,
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { BarberAccessGuard } from './barber-access.guard.js';
import { BarberEmailProvider } from './barber-email-provider.js';
import { NOTIFICATION_TYPES } from './barber-notification-settings.dto.js';
import {
  NotificationBrandingDto,
  NotificationTemplateDto,
} from './barber-notification-templates.dto.js';
import {
  BarberNotificationTemplatesService,
  SAMPLE_VALUES,
} from './barber-notification-templates.service.js';
import { randomUUID } from 'node:crypto';

const STATUSES = [
  'QUEUED',
  'PENDING',
  'SCHEDULED',
  'PROCESSING',
  'SENT',
  'DELIVERED',
  'FAILED',
  'SKIPPED',
  'CANCELLED',
];

const HISTORY_STATUS = `CASE WHEN n.status='QUEUED' THEN
  CASE WHEN n.due_at > now() THEN 'SCHEDULED' ELSE 'PENDING' END
  ELSE n.status END`;

class HistoryFilter {
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsUUID() professionalId?: string;
  @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @IsOptional() @IsISO8601({ strict: true }) to?: string;
  @IsOptional() @IsIn(NOTIFICATION_TYPES) type?: string;
  @IsOptional() @IsIn(STATUSES) status?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}

interface HistoryRow {
  id: string;
  eventType: string;
  status: string;
  reason: string | null;
  clientId: string | null;
  professionalId: string | null;
  attempts: number;
  createdAt: Date;
  parentId: string | null;
  dueAt: Date;
  updatedAt: Date;
}

export function notificationCsvCell(value: string | number | null) {
  const text = String(value ?? '');
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

@Controller('organizations/:slug/barber/notifications')
@UseGuards(OrganizationAccessGuard, BarberAccessGuard)
export class BarberNotificationManagementController {
  private readonly logger = new Logger(
    BarberNotificationManagementController.name,
  );
  constructor(
    private readonly templates: BarberNotificationTemplatesService,
    private readonly data: DataSource,
    private readonly provider: BarberEmailProvider,
  ) {}

  @Get('branding')
  @RequireOrganizationRoles('owner', 'admin')
  branding(@Req() req: AuthenticatedRequest) {
    return this.templates.branding(req.organization!.id);
  }

  @Put('branding')
  @RequireOrganizationRoles('owner', 'admin')
  saveBranding(
    @Req() req: AuthenticatedRequest,
    @Body() input: NotificationBrandingDto,
  ) {
    return this.templates.saveBranding(req.organization!.id, input);
  }

  @Get('templates/:type')
  @RequireOrganizationRoles('owner', 'admin')
  template(@Req() req: AuthenticatedRequest, @Param('type') type: string) {
    return this.templates.get(
      req.organization!.id,
      type.toUpperCase().replaceAll('-', '_'),
    );
  }

  @Put('templates/:type')
  @RequireOrganizationRoles('owner', 'admin')
  saveTemplate(
    @Req() req: AuthenticatedRequest,
    @Param('type') type: string,
    @Body() input: NotificationTemplateDto,
  ) {
    return this.templates.save(
      req.organization!.id,
      type.toUpperCase().replaceAll('-', '_'),
      input,
    );
  }

  @Delete('templates/:type')
  @RequireOrganizationRoles('owner', 'admin')
  resetTemplate(@Req() req: AuthenticatedRequest, @Param('type') type: string) {
    return this.templates.reset(
      req.organization!.id,
      type.toUpperCase().replaceAll('-', '_'),
    );
  }

  @Post('templates/:type/preview')
  @RequireOrganizationRoles('owner', 'admin')
  async preview(
    @Req() req: AuthenticatedRequest,
    @Param('type') type: string,
    @Body() input: NotificationTemplateDto,
  ) {
    const { subject, text, html } = await this.templates.render(
      req.organization!.id,
      type.toUpperCase().replaceAll('-', '_'),
      SAMPLE_VALUES,
      input,
    );
    return { subject, text, html };
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('templates/:type/test')
  @RequireOrganizationRoles('owner', 'admin')
  async sendTest(
    @Req() req: AuthenticatedRequest,
    @Param('type') type: string,
    @Body() input: NotificationTemplateDto,
  ) {
    const email = await this.templates.render(
      req.organization!.id,
      type.toUpperCase().replaceAll('-', '_'),
      SAMPLE_VALUES,
      input,
    );
    const result = await this.provider.send(
      {
        to: req.authUser!.email,
        ...email,
        subject: `[Teste] ${email.subject.slice(0, 170)}`,
      },
      `barber-test-${randomUUID()}`,
    );
    if (!('providerId' in result))
      throw new ConflictException('Test email was not accepted.');
    this.logger.log(
      `Barber test email accepted for organization ${req.organization!.id}.`,
    );
    return { accepted: true };
  }

  @Get('history')
  async history(
    @Req() req: AuthenticatedRequest,
    @Query() filter: HistoryFilter,
  ) {
    const rows = await this.historyRows(
      req,
      filter,
      26,
      (filter.page - 1) * 25,
    );
    return {
      rows: rows.slice(0, 25),
      page: filter.page,
      hasMore: rows.length > 25,
    };
  }

  @Get('monitoring')
  @RequireOrganizationRoles('owner', 'admin')
  async monitoring(@Req() req: AuthenticatedRequest) {
    const counts = await this.data.query<{ status: string; count: number }[]>(
      `SELECT ${HISTORY_STATUS} AS status, count(*)::int AS count
       FROM barber_notifications n WHERE organization_id=$1 GROUP BY 1`,
      [req.organization!.id],
    );
    return Object.fromEntries(
      counts.map((row) => [row.status, row.count]),
    ) as Record<string, number>;
  }

  @Get('history/:id')
  async detail(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const [notification] = await this.historyRows(req, { page: 1 }, 1, 0, id);
    if (!notification) throw new NotFoundException('Notification not found.');
    const attempts = await this.data.query<
      { attempt: number; result: string; recordedAt: Date }[]
    >(
      'SELECT attempt,result,recorded_at AS "recordedAt" FROM barber_notification_attempts WHERE notification_id=$1 ORDER BY attempt',
      [id],
    );
    return { notification, attempts };
  }

  @Get('history-csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="barber-notifications.csv"',
  )
  @Header('Cache-Control', 'no-store')
  async csv(@Req() req: AuthenticatedRequest, @Query() filter: HistoryFilter) {
    const rows = await this.historyRows(req, filter, 5000, 0);
    return (
      'id,tipo,estado,motivo,cliente,profissional,tentativas,criada\r\n' +
      rows
        .map((row) =>
          [
            row.id,
            row.eventType,
            row.status,
            row.reason,
            row.clientId,
            row.professionalId,
            row.attempts,
            row.createdAt.toISOString(),
          ]
            .map(notificationCsvCell)
            .join(','),
        )
        .join('\r\n')
    );
  }

  @Post('history/:id/resend')
  @RequireOrganizationRoles('owner', 'admin')
  async resend(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const rows = await this.data.query<{ id: string }[]>(
      `
      WITH inserted AS (
        INSERT INTO barber_notifications
          (organization_id,appointment_id,client_id,professional_id,event_type,event_key,due_at,appointment_start,previous_start,parent_id)
        SELECT n.organization_id,n.appointment_id,n.client_id,n.professional_id,n.event_type,
          'resend:' || n.id,now(),n.appointment_start,n.previous_start,n.id
        FROM barber_notifications n
        JOIN barber_notification_settings s ON s.organization_id=n.organization_id
        WHERE n.organization_id=$1 AND n.id=$2 AND n.status='FAILED' AND s.enabled
          AND coalesce(n.reason,'') NOT IN ('email.bounced','email.complained') AND n.event_type NOT LIKE '%REMINDER' AND n.event_type <> 'PROFESSIONAL_DAILY_SUMMARY'
        ON CONFLICT(event_key) DO NOTHING RETURNING id
      ) SELECT id FROM inserted
    `,
      [req.organization!.id, id],
    );
    if (!rows[0])
      throw new ConflictException('Notification is not eligible for resend.');
    return rows[0];
  }

  private historyRows(
    req: AuthenticatedRequest,
    filter: HistoryFilter,
    limit: number,
    offset: number,
    id?: string,
  ) {
    if (
      filter.from &&
      filter.to &&
      Date.parse(filter.from) >= Date.parse(filter.to)
    ) {
      throw new BadRequestException('History start must precede its end.');
    }
    return this.data.query<HistoryRow[]>(
      `
      SELECT n.id, n.event_type AS "eventType", ${HISTORY_STATUS} AS status,n.reason,
        CASE WHEN $2::uuid IS NULL THEN n.client_id END AS "clientId",
        n.professional_id AS "professionalId",n.attempts,n.created_at AS "createdAt",
        n.parent_id AS "parentId",n.due_at AS "dueAt",n.updated_at AS "updatedAt"
      FROM barber_notifications n
      WHERE n.organization_id=$1 AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM barber_professionals p
        LEFT JOIN barber_professional_managers pm ON pm.organization_id=p.organization_id AND pm.professional_id=p.id AND pm.user_id=$2
        WHERE p.organization_id=n.organization_id AND p.id=n.professional_id AND (p.user_id=$2 OR pm.user_id=$2)
      ))
      AND ($3::uuid IS NULL OR n.client_id=$3) AND ($4::uuid IS NULL OR n.professional_id=$4)
      AND ($5::timestamptz IS NULL OR n.created_at >= $5) AND ($6::timestamptz IS NULL OR n.created_at < $6)
      AND ($7::text IS NULL OR n.event_type=$7) AND ($8::text IS NULL OR ${HISTORY_STATUS}=$8 OR n.status=$8)
      AND ($11::uuid IS NULL OR n.id=$11)
      ORDER BY n.created_at DESC,n.id DESC LIMIT $9 OFFSET $10
    `,
      [
        req.organization!.id,
        req.organizationMembership!.role === 'member' ? req.authUser!.id : null,
        filter.clientId ?? null,
        filter.professionalId ?? null,
        filter.from ?? null,
        filter.to ?? null,
        filter.type ?? null,
        filter.status ?? null,
        limit,
        offset,
        id ?? null,
      ],
    );
  }
}
