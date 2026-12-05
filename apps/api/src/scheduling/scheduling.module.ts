import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsInt, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { WorkspaceCapabilities } from '../organizations/workspace-capabilities.js';
import { saveScheduleReservation } from './schedule-reservations.js';
import { localDateTimeToInstant } from './schedule-time.js';

class ScheduleRange {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  until!: string;
}

class ScheduleMeeting {
  @IsString()
  @Matches(/\S/)
  @MaxLength(140)
  title!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  time!: string;

  @IsInt()
  @Min(5)
  @Max(480)
  duration!: number;
}

const meetingSource = 'workspace-meeting';

@Controller('organizations/:slug/schedule')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner', 'admin')
class WorkspaceScheduleController {
  constructor(
    private readonly data: DataSource,
    private readonly capabilities: WorkspaceCapabilities,
  ) {}

  async timezone(organization: string) {
    const [row] = await this.data.query<{ timezone: string }[]>(
      'SELECT timezone FROM finance_reporting_zones WHERE organization_id=$1',
      [organization],
    );
    return row?.timezone ?? 'Europe/Lisbon';
  }

  @Get()
  async list(@Req() req: AuthenticatedRequest, @Query() range: ScheduleRange) {
    const organization = req.organization!.id;
    await this.capabilities.assertReadable(organization, 'schedule');
    const timezone = await this.timezone(organization);
    const start = localDateTimeToInstant(range.from, '00:00', timezone);
    const end = localDateTimeToInstant(range.until, '00:00', timezone);
    if (end <= start || end.getTime() - start.getTime() > 32 * 86_400_000)
      throw new BadRequestException(
        'Select a period of up to 31 calendar days.',
      );
    const events = await this.data.query(
      `WITH non_workspace_events AS (
        SELECT a.id, a.module_key AS source, a.starts_at, a.ends_at,
          CASE WHEN a.status='PENDING' AND a.booking_pending_until<=statement_timestamp()
            THEN 'EXPIRED' ELSE a.status END AS status,
          NULL::varchar AS title
        FROM public_booking_appointment_states a
        JOIN organization_modules m ON m.organization_id=a.organization_id AND m.key=a.module_key AND m.enabled
        WHERE a.organization_id=$1 AND a.starts_at<$3 AND a.ends_at>$2
      ), workspace_events AS (
        SELECT id,'workspace-meeting' AS source,starts_at,ends_at,
          CASE WHEN cancelled_at IS NULL THEN 'CONFIRMED' ELSE 'CANCELLED' END AS status,title
        FROM workspace_meetings WHERE organization_id=$1 AND starts_at<$3 AND ends_at>$2
        UNION ALL
        SELECT r.source_id AS id, r.source, r.starts_at, r.ends_at, 'CONFIRMED' AS status, NULL::varchar AS title
        FROM schedule_reservations r
        WHERE r.organization_id=$1 AND r.starts_at<$3 AND r.ends_at>$2
          AND r.source='developer-interview' AND EXISTS (
            SELECT 1 FROM organization_modules m WHERE m.organization_id=$1 AND m.key='developer' AND m.enabled
          )
      )
      SELECT id,source,title,status,starts_at AS "startsAt",ends_at AS "endsAt"
      FROM (SELECT * FROM non_workspace_events UNION ALL SELECT * FROM workspace_events) events
      ORDER BY starts_at,id LIMIT 251`,
      [organization, start, end],
    );
    return {
      timezone,
      events: events.slice(0, 250),
      truncated: events.length > 250,
    };
  }

  private async writable(manager: EntityManager, organization: string) {
    await manager.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE', [
      organization,
    ]);
    await this.capabilities.assertReadable(
      organization,
      'schedule',
      manager,
      true,
    );
  }

  @Post('meetings')
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() input: ScheduleMeeting,
  ) {
    const organizationId = req.organization!.id;
    const user = req.authUser!.id;
    const startsAt = localDateTimeToInstant(
      input.date,
      input.time,
      await this.timezone(organizationId),
    );
    const endsAt = new Date(startsAt.getTime() + input.duration * 60_000);
    const id = randomUUID();
    await this.data.transaction(async (manager) => {
      await this.writable(manager, organizationId);
      await manager.query(
        'INSERT INTO workspace_meetings (id,organization_id,organizer_id,title,starts_at,ends_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [id, organizationId, user, input.title.trim(), startsAt, endsAt],
      );
      await saveScheduleReservation(
        manager,
        { organizationId, source: meetingSource, sourceId: id },
        { resourceId: user, startsAt, endsAt },
      );
    });
    return { id };
  }

  @Delete('meetings/:id')
  async cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const organizationId = req.organization!.id;
    return this.data.transaction(async (manager) => {
      await this.writable(manager, organizationId);
      const [row] = await manager.query<unknown[]>(
        `WITH saved AS (
          UPDATE workspace_meetings SET cancelled_at=now()
          WHERE organization_id=$1 AND id=$2 AND cancelled_at IS NULL RETURNING id
        ) SELECT id FROM saved`,
        [organizationId, id],
      );
      if (!row) throw new NotFoundException('Meeting not found.');
      await saveScheduleReservation(
        manager,
        { organizationId, source: meetingSource, sourceId: id },
        null,
      );
      return { success: true };
    });
  }
}

@Module({
  imports: [
    OrganizationsModule,
    TypeOrmModule.forFeature([Organization, OrganizationMembership]),
  ],
  controllers: [WorkspaceScheduleController],
  providers: [OrganizationAccessGuard],
})
export class SchedulingModule {}
