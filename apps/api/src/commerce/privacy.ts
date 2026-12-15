import {
  Controller,
  Get,
  Post,
  Header,
  Req,
  Body,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
class Consent {
  @IsIn(['support_history', 'whatsapp', 'sms', 'email']) purpose!: string;
  @IsBoolean() accepted!: boolean;
}
class RequestInput {
  @IsIn([
    'delete',
    'correct',
    'access',
    'portability',
    'withdraw',
    'close_organization',
  ])
  kind!: string;
  @IsOptional() @IsUUID() organizationId?: string;
}
@Controller('commerce/privacy')
@Throttle({ default: { limit: 5, ttl: 60000 } })
export class PrivacyController {
  constructor(private readonly data: DataSource) {}
  @Get('export')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Disposition', 'attachment; filename="personal-data.json"')
  async export(@Req() req: AuthenticatedRequest) {
    const id = req.authUser!.id;
    return this.data.transaction('REPEATABLE READ', async (m) => {
      const [profile] = await m.query<unknown[]>(
        'SELECT id,email,email_verified_at,created_at FROM users WHERE id=$1',
        [id],
      );
      const memberships = await m.query(
        'SELECT organization_id,role,created_at FROM organization_memberships WHERE user_id=$1',
        [id],
      );
      const requests = await m.query(
        'SELECT id,kind,organization_id,requested_at,completed_at FROM privacy_requests WHERE user_id=$1',
        [id],
      );
      const consents = await m.query(
        'SELECT purpose,accepted,version,created_at FROM consent_events WHERE user_id=$1 ORDER BY id',
        [id],
      );
      const tickets = await m.query(
        `SELECT subject,category,description,opened_at,status,
          (SELECT json_agg(json_build_object('message',message,'date',created_at) ORDER BY created_at)
           FROM support_replies WHERE ticket_id=t.id) AS replies
          FROM support_tickets t WHERE user_id=$1`,
        [id],
      );
      const usage = await m.query(
        'SELECT model,started_at,result,input_tokens,output_tokens FROM support_ai_usage WHERE user_id=$1',
        [id],
      );
      await m.query(
        "INSERT INTO access_audit(actor_id,action) VALUES($1,'privacy.export')",
        [id],
      );
      const billing = await m.query<unknown[]>(
        'SELECT kind,status,billed_cents,paid_cents,outstanding_cents,occurred_at FROM commercial_billing_records WHERE user_id=$1',
        [id],
      );
      const deliveries = await m.query<unknown[]>(
        'SELECT channel,topic,state,attempts,created_at FROM channel_delivery WHERE user_id=$1',
        [id],
      );
      return {
        profile,
        memberships,
        requests,
        consents,
        tickets,
        usage,
        billing,
        deliveries,
      };
    });
  }
  @Post('consent')
  async consent(@Req() req: AuthenticatedRequest, @Body() dto: Consent) {
    await this.data.query(
      "INSERT INTO consent_events(user_id,purpose,accepted,version) VALUES($1,$2,$3,'1')",
      [req.authUser!.id, dto.purpose, dto.accepted],
    );
    return { accepted: dto.accepted };
  }
  @Post('requests')
  async request(@Req() req: AuthenticatedRequest, @Body() dto: RequestInput) {
    const uid = req.authUser!.id;
    if ((dto.kind === 'close_organization') !== Boolean(dto.organizationId))
      throw new BadRequestException();
    const [item] = await this.data.query<{ id: string }[]>(
      `INSERT INTO privacy_requests(user_id,kind,organization_id)
 SELECT $1,$2,$3::uuid WHERE $3::uuid IS NULL OR EXISTS (SELECT 1 FROM organization_memberships WHERE user_id=$1 AND organization_id=$3 AND role='owner')
 RETURNING id,requested_at`,
      [uid, dto.kind, dto.organizationId ?? null],
    );
    if (!item) throw new ForbiddenException();
    return item;
  }
}
