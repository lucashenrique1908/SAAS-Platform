import {
  WorkspaceCapability,
  WorkspaceCapabilityGuard,
} from '../organizations/workspace-capability.guard.js';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  RequireModulePermissions,
  RequireOrganizationRoles,
} from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { BarberAccessGuard } from './barber-access.guard.js';
import { BarberPaymentsService } from './barber-payments.service.js';
import {
  CreatePaymentMethodDto,
  UpdatePaymentMethodDto,
  PaymentHistoryDto,
  CreatePaymentDto,
  CreateRefundDto,
} from './barber-payments.dto.js';

@Controller('organizations/:slug/barber')
@UseGuards(OrganizationAccessGuard, BarberAccessGuard, WorkspaceCapabilityGuard)
@WorkspaceCapability('finance')
export class BarberPaymentsController {
  constructor(private readonly payments: BarberPaymentsService) {}

  @Get('payment-methods')
  methods(@Req() req: AuthenticatedRequest) {
    return this.payments.methods(
      req.organization!.id,
      req.organizationMembership!.role === 'member',
    );
  }

  @Post('payment-methods')
  @RequireOrganizationRoles('owner', 'admin')
  createMethod(
    @Req() req: AuthenticatedRequest,
    @Body() input: CreatePaymentMethodDto,
  ) {
    return this.payments.createMethod(req.organization!.id, input);
  }

  @Patch('payment-methods/:methodId')
  @RequireOrganizationRoles('owner', 'admin')
  updateMethod(
    @Req() req: AuthenticatedRequest,
    @Param('methodId', ParseUUIDPipe) id: string,
    @Body() input: UpdatePaymentMethodDto,
  ) {
    return this.payments.updateMethod(req.organization!.id, id, input);
  }

  @Get('appointments/:appointmentId/payments')
  @RequireModulePermissions('barber:read')
  history(
    @Req() req: AuthenticatedRequest,
    @Param('appointmentId', ParseUUIDPipe) id: string,
    @Query() query: PaymentHistoryDto,
  ) {
    return this.payments.history(req, id, query.page);
  }

  @Post('appointments/:appointmentId/payments')
  @RequireModulePermissions('barber:write')
  record(
    @Req() req: AuthenticatedRequest,
    @Param('appointmentId', ParseUUIDPipe) id: string,
    @Body() input: CreatePaymentDto,
  ) {
    return this.payments.record(req, id, input);
  }

  @Post('appointments/:appointmentId/payments/:paymentId/refunds')
  @RequireOrganizationRoles('owner', 'admin')
  refund(
    @Req() req: AuthenticatedRequest,
    @Param('appointmentId', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() input: CreateRefundDto,
  ) {
    return this.payments.record(req, id, input, paymentId);
  }
}
