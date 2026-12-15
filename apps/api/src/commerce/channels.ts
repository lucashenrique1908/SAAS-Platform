import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
  Header,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { IsIn, IsBoolean, IsUUID } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { Throttle } from '@nestjs/throttler';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
class Preference {
  @IsIn(['sms', 'whatsapp']) channel!: string;
  @IsIn(['platform', 'company']) sender!: string;
  @IsBoolean() enabled!: boolean;
}
class Simulation {
  @IsUUID() id!: string;
  @IsIn(['delivered', 'failed']) outcome!: string;
}
export async function queueDispute(
  m: EntityManager,
  org: string,
  reference: string,
) {
  await m.query(
    `INSERT INTO channel_delivery(organization_id,user_id,channel,sender,topic,reference)
 SELECT p.organization_id,o.user_id,p.channel,p.sender,'simulation.dispute',$2
 FROM channel_preferences p JOIN organization_memberships o USING(organization_id)
 WHERE p.organization_id=$1 AND p.enabled AND o.role='owner'
 AND (SELECT accepted FROM consent_events WHERE user_id=o.user_id AND purpose=p.channel ORDER BY id DESC LIMIT 1)
 ON CONFLICT DO NOTHING`,
    [org, reference],
  );
}
@Controller('organizations/:slug/channels')
@RequireOrganizationRoles('owner')
@UseGuards(OrganizationAccessGuard)
@Throttle({ default: { limit: 10, ttl: 60000 } })
export class ChannelController {
  constructor(private readonly data: DataSource) {}
  @Post('preferences')
  async save(@Req() r: AuthenticatedRequest, @Body() b: Preference) {
    if (b.channel === 'sms' && b.sender === 'company')
      throw new BadRequestException();
    await this.data.query(
      'INSERT INTO channel_preferences VALUES($1,$2,$3,$4) ON CONFLICT(organization_id,channel) DO UPDATE SET sender=excluded.sender,enabled=excluded.enabled',
      [r.organization!.id, b.channel, b.sender, b.enabled],
    );
    return { saved: true, live: false };
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async history(@Req() r: AuthenticatedRequest) {
    const org = r.organization!.id;
    const preferences = await this.data.query<unknown[]>(
      'SELECT channel,sender,enabled FROM channel_preferences WHERE organization_id=$1',
      [org],
    );
    const history = await this.data.query<unknown[]>(
      'SELECT d.id,d.channel,d.sender,d.topic,d.state,d.attempts,d.due,e.state AS event,e.occurred_at FROM channel_delivery d LEFT JOIN delivery_events e ON e.delivery_id=d.id WHERE d.organization_id=$1 AND d.user_id=$2 ORDER BY d.created_at DESC,e.id DESC LIMIT 100',
      [org, r.authUser!.id],
    );
    const deliveries = await this.data.query<unknown[]>(
      `SELECT d.channel,d.created_at,r.state,r.received_at,(SELECT array_agg(e.state ORDER BY e.received_at) FROM provider_receipt e WHERE e.provider=d.provider AND e.reference=d.reference) AS history FROM provider_dispatch d LEFT JOIN provider_latest r USING(provider,reference) WHERE d.organization_id=$1 ORDER BY d.created_at DESC LIMIT 100`,
      [org],
    );
    return { preferences, history, deliveries };
  }
  @Post('simulate')
  simulate(@Req() r: AuthenticatedRequest, @Body() b: Simulation) {
    if (
      !['development', 'test'].includes(process.env.NODE_ENV ?? '') ||
      process.env.CONNECT_SIMULATOR !== 'true'
    )
      throw new NotFoundException();
    return this.data.transaction(async (m) => {
      const [job] = await m.query<
        { channel: string; attempts: number; allowed: boolean }[]
      >(
        `SELECT d.channel,d.attempts,
 (p.enabled AND d.sender=p.sender AND (SELECT accepted FROM consent_events WHERE user_id=d.user_id AND purpose=d.channel ORDER BY id DESC LIMIT 1)) AS allowed
 FROM channel_delivery d JOIN channel_preferences p USING(organization_id,channel)
 WHERE d.organization_id=$1 AND d.user_id=$2 AND d.id=$3 AND d.state='queued' AND d.due<=now() FOR UPDATE OF d`,
        [r.organization!.id, r.authUser!.id, b.id],
      );
      if (!job) throw new NotFoundException();
      const state = !job.allowed
        ? 'suppressed'
        : b.outcome === 'failed' && job.attempts < 2
          ? 'queued'
          : b.outcome;
      await m.query(
        "UPDATE channel_delivery SET state=$2,attempts=attempts+$3,due=now()+interval '1 minute'*(attempts+1) WHERE id=$1",
        [b.id, state, job.allowed ? 1 : 0],
      );
      await m.query(
        'INSERT INTO delivery_events(delivery_id,state) VALUES($1,$2)',
        [b.id, job.allowed ? b.outcome : state],
      );
      return {
        state,
        preview: job.allowed
          ? job.channel === 'sms'
            ? 'Simulação: disputa. Consulte o painel.'
            : 'Simulação de disputa de pagamento. Consulte o painel da empresa.'
          : null,
      };
    });
  }
}
