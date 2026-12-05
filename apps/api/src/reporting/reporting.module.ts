import {
  Controller,
  Get,
  Header,
  Module,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { FinanceModule } from '../finance/finance.module.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { ReportingQuery } from './reporting.dto.js';
import {
  BarberReportingSource,
  ReportingService,
} from './reporting.service.js';

@Controller('organizations/:slug/reports')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner', 'admin')
class ReportingController {
  constructor(private readonly reporting: ReportingService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  report(@Req() req: AuthenticatedRequest, @Query() input: ReportingQuery) {
    return this.reporting.report(req.organization!.id, input);
  }
}

@Module({
  imports: [
    FinanceModule,
    TypeOrmModule.forFeature([Organization, OrganizationMembership]),
  ],
  controllers: [ReportingController],
  providers: [OrganizationAccessGuard, ReportingService, BarberReportingSource],
})
export class ReportingModule {}
