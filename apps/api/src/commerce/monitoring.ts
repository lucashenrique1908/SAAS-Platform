import { availability } from './availability.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Get,
  Header,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { PlatformAdminGuard } from '../auth/guards/platform-admin.guard.js';
import { LocalPlatformAdminGuard } from './platform-access.js';
import { PlatformMfaGuard } from './platform-mfa.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { SignedWebhook } from '../auth/guards/csrf.guard.js';

export function signedCheck(
  payload: Buffer,
  timestamp: string,
  signature: string,
  key: string,
) {
  if (
    key.length < 32 ||
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return false;
  const expected = createHmac('sha256', key)
    .update(timestamp + '.')
    .update(payload)
    .digest('hex');
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
export function budgetSummary(consumed: string, limit?: string) {
  const max = Number(limit);
  return Number.isSafeInteger(max) && max > 0
    ? { limit: max, exhausted: BigInt(consumed) >= BigInt(max) }
    : null;
}
@Controller('maintenance')
export class MonitoringController {
  constructor(private readonly data: DataSource) {}
  @Public()
  @SignedWebhook()
  @Post('checks')
  async ingest(@Req() req: RawBodyRequest<Request>) {
    if (
      !req.rawBody ||
      !signedCheck(
        req.rawBody,
        req.get('x-check-time') ?? '',
        req.get('x-check-signature') ?? '',
        process.env.MAINTENANCE_CHECK_KEY ?? '',
      )
    )
      throw new UnauthorizedException();
    const { run, period, quality, scan } = req.body as Record<string, unknown>;
    if (
      typeof run !== 'string' ||
      !/^\d{1,20}-\d{1,5}$/.test(run) ||
      !['weekly', 'monthly'].includes(String(period)) ||
      ![quality, scan].every(
        (s) =>
          typeof s === 'string' &&
          ['success', 'failure', 'cancelled', 'skipped'].includes(s),
      )
    )
      throw new UnauthorizedException();
    await this.data.query(
      'INSERT INTO maintenance_checks(run_id,period,quality,secrets_scan) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [run, period, quality, scan],
    );
    return { received: true };
  }
  @Get('overview')
  @UseGuards(PlatformAdminGuard, LocalPlatformAdminGuard, PlatformMfaGuard)
  @Header('Cache-Control', 'private, no-store')
  async overview() {
    const checks = await this.data.query<unknown[]>(
      'SELECT period,quality,secrets_scan,received_at FROM maintenance_checks ORDER BY received_at DESC LIMIT 20',
    );
    const providers = await this.data.query<
      unknown[]
    >(`SELECT provider,count(*)::int AS requests,count(*) FILTER(WHERE state IN ('failed','bounced','undelivered','complained'))::int AS failures,max(received_at) AS observed
 FROM provider_latest WHERE received_at>=now()-interval '24 hours' GROUP BY provider
 UNION ALL SELECT 'OpenAI',count(*)::int,count(*) FILTER(WHERE result='failed')::int,max(started_at) FROM support_ai_usage WHERE started_at>=now()-interval '24 hours' HAVING count(*)>0
 UNION ALL SELECT 'Stripe Connect',count(*)::int,count(*) FILTER(WHERE disputed OR reconciliation='review')::int,max(updated_at) FROM connect_orders WHERE updated_at>=now()-interval '24 hours' HAVING count(*)>0`);
    const [usage] = await this.data.query<
      { micros: string; observed: string; unresolved: number }[]
    >(`SELECT now() AS observed,coalesce(sum(greatest(reserved_micros,estimated_micros)),0)::text AS micros,
 (SELECT count(*)::int FROM connect_orders WHERE reconciliation='review' OR (status='reserved' AND created_at<now()-interval '1 hour')) AS unresolved
 FROM support_ai_usage WHERE started_at>=now()-interval '24 hours'`);
    return {
      availability: await availability(),
      checks,
      providers,
      ...usage,
      budget: budgetSummary(usage.micros, process.env.SUPPORT_AI_DAILY_MICROS),
    };
  }
}
