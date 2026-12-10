import {
  Controller,
  Get,
  Header,
  Module,
  Query,
  Req,
  UseGuards,
  type DynamicModule,
  type Type,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { WorkspaceCapabilities } from '../organizations/workspace-capabilities.js';
import { FinanceModule } from '../finance/finance.module.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { ReportingQuery } from './reporting.dto.js';
import { REPORTING_SOURCES, type ReportingSource } from './reporting-source.js';
import { ReportingService } from './reporting.service.js';

@Controller('organizations/:slug/reports')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner', 'admin')
class ReportingController {
  constructor(
    private readonly reporting: ReportingService,
    private readonly capabilities: WorkspaceCapabilities,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async report(
    @Req() req: AuthenticatedRequest,
    @Query() input: ReportingQuery,
  ) {
    await this.capabilities.assertReadable(req.organization!.id, 'reporting');
    await this.capabilities.assertReadable(req.organization!.id, 'finance');
    return this.reporting.report(req.organization!.id, input);
  }
}

@Module({
  imports: [
    OrganizationsModule,
    FinanceModule,
    TypeOrmModule.forFeature([Organization, OrganizationMembership]),
  ],
  controllers: [ReportingController],
  providers: [OrganizationAccessGuard, ReportingService],
})
export class ReportingModule {
  static register(sources: Type<ReportingSource>[]): DynamicModule {
    return {
      module: ReportingModule,
      providers: [
        ...sources,
        {
          provide: REPORTING_SOURCES,
          inject: sources,
          useFactory: (...adapters: ReportingSource[]) => adapters,
        },
      ],
    };
  }
}
