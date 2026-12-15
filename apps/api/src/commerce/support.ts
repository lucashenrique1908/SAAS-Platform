import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  IsIn,
  IsString,
  Length,
  Matches,
  IsBoolean,
  IsOptional,
  MaxLength,
} from 'class-validator';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { PlatformAdminGuard } from '../auth/guards/platform-admin.guard.js';
import { LocalPlatformAdminGuard } from './platform-access.js';
import { PlatformMfaGuard } from './platform-mfa.js';

class TicketInput {
  @IsOptional() @IsBoolean() shareHistory?: boolean;
  @IsOptional() @IsString() @MaxLength(1200) history?: string;
  @IsIn(['billing', 'technical', 'privacy', 'other']) category!: string;
  @IsString() @Length(3, 140) @Matches(/\S/) subject!: string;
  @IsString() @Length(5, 3000) @Matches(/\S/) description!: string;
}
class ReplyInput {
  @IsString() @Length(1, 3000) @Matches(/\S/) message!: string;
  @IsIn(['pending', 'resolved']) status!: string;
}

@Controller('commerce/support')
export class SupportController {
  constructor(private readonly data: DataSource) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async create(@Req() req: AuthenticatedRequest, @Body() input: TicketInput) {
    return this.data.transaction(async (manager) => {
      const share =
        input.shareHistory === true && Boolean(input.history?.trim());
      if (share)
        await manager.query(
          "INSERT INTO consent_events(user_id,purpose,accepted,version) VALUES($1,'support_history',true,'1')",
          [req.authUser!.id],
        );
      const [ticket] = await manager.query<{ id: string }[]>(
        `INSERT INTO support_tickets(user_id,category,subject,description)
 VALUES($1,$2,$3,$4) RETURNING id`,
        [
          req.authUser!.id,
          input.category,
          input.subject,
          input.description +
            (share
              ? '\n\nContexto fornecido pelo utilizador\n' + input.history
              : ''),
        ],
      );
      return ticket;
    });
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  mine(@Req() req: AuthenticatedRequest) {
    return this.data.query(
      `SELECT t.id,subject,category,status,opened_at,first_response_at,resolved_at,
 (SELECT json_agg(json_build_object('message',message,'date',created_at) ORDER BY created_at)
 FROM support_replies WHERE ticket_id=t.id) AS replies
 FROM support_tickets t WHERE user_id=$1 ORDER BY opened_at DESC LIMIT 50`,
      [req.authUser!.id],
    );
  }
  @Get('queue')
  @UseGuards(PlatformAdminGuard, LocalPlatformAdminGuard, PlatformMfaGuard)
  @Header('Cache-Control', 'private, no-store')
  queue() {
    return this.data
      .query(`SELECT id,subject,description,category,status,priority,opened_at,first_response_at,resolved_at,
 (SELECT json_agg(json_build_object('message',message,'date',created_at) ORDER BY created_at)
 FROM support_replies WHERE ticket_id=support_tickets.id) AS replies,
 CASE WHEN first_response_at IS NULL THEN opened_at+interval '24 hours' END AS due_at
 FROM support_tickets ORDER BY (status='resolved'),due_at NULLS LAST,opened_at DESC LIMIT 100`);
  }
  @Get('incidents')
  @UseGuards(PlatformAdminGuard, LocalPlatformAdminGuard, PlatformMfaGuard)
  @Header('Cache-Control', 'private, no-store')
  incidents() {
    return this.data
      .query(`SELECT kind,date_trunc('hour',at_time) AS hour,count(*)::int AS occurrences FROM (
    SELECT 'mail.failure' AS kind, updated_at AS at_time FROM account_mail WHERE status='FAILED'
    UNION ALL SELECT 'ai.failure',started_at FROM support_ai_usage WHERE result='failed'
    UNION ALL SELECT provider||'.'||state,received_at FROM provider_latest WHERE state IN ('failed','undelivered','bounced','complained')
    UNION ALL SELECT 'connect.review',updated_at FROM connect_orders WHERE reconciliation='review'
    UNION ALL SELECT 'connect.'||kind,received_at FROM connect_order_events WHERE kind IN ('charge.dispute.created','payment_intent.payment_failed','refund.failed')
    UNION ALL SELECT 'mfa.required',occurred_at FROM access_audit WHERE action LIKE 'mfa_required:%'
    ) AS events WHERE at_time>=now()-interval '30 days' GROUP BY kind,hour ORDER BY hour DESC,kind LIMIT 200`);
  }
  @Get('metrics')
  @UseGuards(PlatformAdminGuard, LocalPlatformAdminGuard, PlatformMfaGuard)
  @Header('Cache-Control', 'private, no-store')
  async metrics() {
    const [summary] = await this.data.query<unknown[]>(`SELECT
     (SELECT count(*) FROM support_tickets WHERE status='open') AS open,
     (SELECT count(*) FROM support_tickets WHERE status='pending') AS pending,
     (SELECT count(*) FROM support_tickets WHERE status='resolved') AS resolved,
     (SELECT count(*) FROM support_tickets WHERE first_response_at IS NULL AND opened_at<=now()-interval '24 hours') AS overdue,
     (SELECT count(*) FROM account_mail WHERE status='FAILED') AS mail_failures,
     'OK' AS database_status,
     (SELECT count(*) FROM access_audit WHERE action LIKE 'mfa_required:%' AND occurred_at>=now()-interval '24 hours') AS challenges,
     (SELECT count(*) FROM channel_delivery WHERE state='failed') AS channel_errors,
     (SELECT count(*) FROM settlement_history WHERE state='disputed') AS simulated_disputes,
     (SELECT count(*) FROM account_mail WHERE status='QUEUED') AS queued,
     (SELECT count(*) FROM commercial_stripe_accounts WHERE status='past_due') AS test_renewals,
     count(*) AS requests,count(*) FILTER(WHERE result='failed') AS failures,
     sum(input_tokens) AS input_tokens,sum(output_tokens) AS output_tokens,
     sum(estimated_micros) AS estimated_micros
     FROM support_ai_usage WHERE started_at>=now()-interval '24 hours'`);
    return summary;
  }
  @Get('usage')
  @Header('Cache-Control', 'private, no-store')
  async usage(@Req() req: AuthenticatedRequest) {
    const [summary] = await this.data.query<unknown[]>(
      `SELECT count(*) AS requests,
   sum(input_tokens) AS input_tokens,sum(output_tokens) AS output_tokens
   FROM support_ai_usage WHERE user_id=$1 AND started_at>=now()-interval '24 hours'`,
      [req.authUser!.id],
    );
    return summary;
  }
  @Post(':id/replies')
  @UseGuards(PlatformAdminGuard, LocalPlatformAdminGuard, PlatformMfaGuard)
  async reply(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ReplyInput,
  ) {
    const [reply] = await this.data.query<{ id: string }[]>(
      `WITH ticket AS (
 UPDATE support_tickets SET first_response_at=coalesce(first_response_at,now()),
 status=$2,resolved_at=CASE WHEN $2='resolved' THEN now() END
 WHERE id=$1 AND status<>'resolved' RETURNING id)
 INSERT INTO support_replies(ticket_id,author_id,message)
 SELECT id,$3,$4 FROM ticket RETURNING id`,
      [id, input.status, req.authUser!.id, input.message],
    );
    if (!reply) throw new NotFoundException();
    return reply;
  }
}
