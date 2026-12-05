import {
  WorkspaceCapability,
  WorkspaceCapabilityGuard,
} from '../organizations/workspace-capability.guard.js';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import {
  FinanceCategoryDto,
  FinanceEntryDto,
  FinanceQuery,
  FinanceVoidDto,
} from './finance.dto.js';
import { FinanceService } from './finance.service.js';

@Controller('organizations/:slug/finance')
@UseGuards(OrganizationAccessGuard, WorkspaceCapabilityGuard)
@WorkspaceCapability('finance')
@RequireOrganizationRoles('owner', 'admin')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  report(@Req() req: AuthenticatedRequest, @Query() query: FinanceQuery) {
    return this.finance.report(req.organization!.id, query);
  }

  @Get('categories')
  categories(@Req() req: AuthenticatedRequest) {
    return this.finance.categories(req.organization!.id);
  }

  @Post('categories')
  addCategory(
    @Req() req: AuthenticatedRequest,
    @Body() input: FinanceCategoryDto,
  ) {
    return this.finance.addCategory(req.organization!.id, input.name);
  }

  @Post('entries')
  entry(@Req() req: AuthenticatedRequest, @Body() input: FinanceEntryDto) {
    return this.finance.record(req.organization!.id, req.authUser!.id, input);
  }

  @Post('entries/:id/void')
  voidEntry(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: FinanceVoidDto,
  ) {
    return this.finance.voidEntry(
      req.organization!.id,
      req.authUser!.id,
      id,
      input,
    );
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="finance.csv"')
  @Header('Cache-Control', 'private, no-store')
  export(@Req() req: AuthenticatedRequest, @Query() query: FinanceQuery) {
    return this.finance.csv(req.organization!.id, query);
  }
}
