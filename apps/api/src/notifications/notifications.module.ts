import {
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsBoolean } from 'class-validator';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { WorkspaceCapabilities } from '../organizations/workspace-capabilities.js';

class NotificationPreferences {
  @IsBoolean()
  mentionsEnabled!: boolean;
}

@Controller('organizations/:slug/notifications')
@UseGuards(OrganizationAccessGuard)
class NotificationsController {
  constructor(
    private readonly data: DataSource,
    private readonly capabilities: WorkspaceCapabilities,
  ) {}

  @Get()
  async list(@Req() req: AuthenticatedRequest) {
    const organization = req.organization!.id;
    const user = req.authUser!.id;
    await this.capabilities.assertReadable(organization, 'notifications');
    const [preferences] = await this.data.query<{ mentionsEnabled: boolean }[]>(
      `SELECT mentions_enabled AS "mentionsEnabled" FROM workspace_notification_preferences
      WHERE organization_id=$1 AND recipient_id=$2`,
      [organization, user],
    );
    const items = await this.data.query(
      `SELECT id,kind,read_at AS "readAt",created_at AS "createdAt" FROM workspace_notifications
      WHERE organization_id=$1 AND recipient_id=$2 ORDER BY created_at DESC,id LIMIT 100`,
      [organization, user],
    );
    return { items, mentionsEnabled: preferences?.mentionsEnabled ?? true };
  }

  @Put('preferences')
  async preferences(
    @Req() req: AuthenticatedRequest,
    @Body() input: NotificationPreferences,
  ) {
    const organization = req.organization!.id;
    await this.capabilities.assertReadable(
      organization,
      'notifications',
      this.data,
      true,
    );
    await this.data.query(
      `INSERT INTO workspace_notification_preferences(organization_id,recipient_id,mentions_enabled)
      VALUES ($1,$2,$3) ON CONFLICT (organization_id,recipient_id) DO UPDATE SET mentions_enabled=excluded.mentions_enabled`,
      [organization, req.authUser!.id, input.mentionsEnabled],
    );
    return { mentionsEnabled: input.mentionsEnabled };
  }

  @Put(':id/read')
  async read(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const organization = req.organization!.id;
    await this.capabilities.assertReadable(
      organization,
      'notifications',
      this.data,
      true,
    );
    const [saved] = await this.data.query<unknown[]>(
      `WITH updated AS (
        UPDATE workspace_notifications SET read_at=coalesce(read_at,now())
        WHERE organization_id=$1 AND recipient_id=$2 AND id=$3 RETURNING id
      ) SELECT id FROM updated`,
      [organization, req.authUser!.id, id],
    );
    if (!saved) throw new NotFoundException('Notification not found.');
    return { success: true };
  }
}

@Module({
  imports: [
    OrganizationsModule,
    TypeOrmModule.forFeature([Organization, OrganizationMembership]),
  ],
  controllers: [NotificationsController],
  providers: [OrganizationAccessGuard],
})
export class NotificationsModule {}
