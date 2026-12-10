import { Controller, Get, Header, Module, Req } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Public } from '../auth/decorators/public.decorator.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { accountPlan } from './entitlements.js';
import { StripeBillingController } from './stripe-billing.js';
import { PlatformAdminController } from './platform-admin.js';
import { LocalPlatformAdminGuard } from './platform-access.js';
import { PlatformMfaController, PlatformMfaGuard } from './platform-mfa.js';

@Controller('commerce')
class CommerceController {
  constructor(private readonly data: DataSource) {}

  @Public()
  @Get('plans')
  @Header('Cache-Control', 'no-store')
  plans() {
    return this.data.query(`
      SELECT code,label,monthly_cents AS "monthlyCents",annual_cents AS "annualCents",
        limits,capabilities FROM commercial_plans
      WHERE is_public AND enabled ORDER BY monthly_cents NULLS LAST,code
    `);
  }

  @Get('me/billing-history')
  @Header('Cache-Control', 'private, no-store')
  billingHistory(@Req() request: AuthenticatedRequest) {
    return this.data.query(
      `SELECT source_id AS reference,origin,kind,status,'EUR' AS currency,
          billed_cents AS "billedCents",paid_cents AS "paidCents",outstanding_cents AS "outstandingCents",
          occurred_at AS "occurredAt",paid_at AS "paidAt"
        FROM commercial_billing_records WHERE user_id=$1
        ORDER BY occurred_at DESC,source_id LIMIT 100`,
      [request.authUser!.id],
    );
  }

  @Get('me')
  @Header('Cache-Control', 'private, no-store')
  async current(@Req() request: AuthenticatedRequest) {
    const userId = request.authUser!.id;
    const [plan, [usage]] = await Promise.all([
      accountPlan(this.data, userId),
      this.data.query<{ workspaces: number; resumes: number }[]>(
        `SELECT
           (SELECT count(*)::int FROM organization_memberships WHERE user_id=$1 AND role='owner') AS workspaces,
           (SELECT count(*)::int FROM developer_resumes WHERE user_id=$1) AS resumes`,
        [userId],
      ),
    ]);
    return { ...plan, usage };
  }
}

@Module({
  controllers: [
    CommerceController,
    PlatformAdminController,
    PlatformMfaController,
    StripeBillingController,
  ],
  providers: [LocalPlatformAdminGuard, PlatformMfaGuard],
})
export class CommerceModule {}
