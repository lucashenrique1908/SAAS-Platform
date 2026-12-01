import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { BarberAccessGuard } from './barber-access.guard.js';
import {
  NotificationPreferencesDto,
  NotificationSettingsDto,
} from './barber-notification-settings.dto.js';
import { BarberNotificationSettingsService } from './barber-notification-settings.service.js';

@Controller('organizations/:slug/barber/notifications')
@UseGuards(OrganizationAccessGuard, BarberAccessGuard)
export class BarberNotificationSettingsController {
  constructor(private readonly settings: BarberNotificationSettingsService) {}

  @Get('client-email-policy')
  async clientEmailPolicy(@Req() req: AuthenticatedRequest) {
    const { requireClientEmail } = await this.settings.get(
      req.organization!.id,
    );
    return { requireClientEmail };
  }

  @Get('settings')
  @RequireOrganizationRoles('owner', 'admin')
  get(@Req() req: AuthenticatedRequest) {
    return this.settings.get(req.organization!.id);
  }

  @Put('settings')
  @RequireOrganizationRoles('owner', 'admin')
  update(
    @Req() req: AuthenticatedRequest,
    @Body() input: NotificationSettingsDto,
  ) {
    return this.settings.update(req.organization!.id, input);
  }

  @Get('preferences/:professionalId')
  preferences(
    @Req() req: AuthenticatedRequest,
    @Param('professionalId', ParseUUIDPipe) id: string,
  ) {
    return this.settings.preferences(
      req.organization!.id,
      id,
      this.ownerRestriction(req),
    );
  }

  @Put('preferences/:professionalId')
  updatePreferences(
    @Req() req: AuthenticatedRequest,
    @Param('professionalId', ParseUUIDPipe) id: string,
    @Body() input: NotificationPreferencesDto,
  ) {
    return this.settings.updatePreferences(
      req.organization!.id,
      id,
      input,
      this.ownerRestriction(req),
    );
  }

  private ownerRestriction(req: AuthenticatedRequest) {
    return req.organizationMembership!.role === 'member'
      ? req.authUser!.id
      : undefined;
  }
}
