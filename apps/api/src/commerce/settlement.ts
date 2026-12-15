import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
  Header,
} from '@nestjs/common';
import { IsUUID, IsInt, Min, Max, IsIn } from 'class-validator';
import { DataSource } from 'typeorm';
import { Throttle } from '@nestjs/throttler';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { connectAllocation } from './connect.js';
import { queueDispute } from './channels.js';

class Reference {
  @IsUUID() appointmentId!: string;
}
class Simulation extends Reference {
  @IsIn(['central', 'individual', 'split']) model!:
    'central' | 'individual' | 'split';
  @IsInt() @Min(0) @Max(2147483647) processor!: number;
  @IsInt() @Min(0) @Max(2147483647) professional!: number;
}
class Outcome extends Reference {
  @IsIn(['paid', 'failed', 'refunded', 'disputed', 'won', 'lost'])
  state!: string;
}
export function settlement(
  input: Simulation,
  gross: number,
  org: string,
  professionalId: string,
) {
  const account =
    'acct_' +
    (input.model === 'individual' ? professionalId : org).replaceAll('-', '');
  const { commissionCents: commission, beforeProcessorFeesCents: net } =
    connectAllocation(
      gross,
      { organizationId: org, account, enabled: true },
      org,
    );
  if (
    input.processor > net ||
    input.professional > net ||
    (input.model !== 'split' && input.professional !== 0) ||
    (input.model === 'split' &&
      (!input.professional || input.professional >= net))
  )
    throw new BadRequestException();
  const professional = input.model === 'individual' ? net : input.professional;
  return {
    commission,
    professional,
    establishment: net - professional - input.processor,
  };
}
@Controller('organizations/:slug/connect/simulator')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner')
@Throttle({ default: { limit: 12, ttl: 60000 } })
export class SimulationController {
  constructor(private readonly data: DataSource) {}
  private local() {
    if (
      !['development', 'test'].includes(process.env.NODE_ENV ?? '') ||
      process.env.CONNECT_SIMULATOR !== 'true'
    )
      throw new NotFoundException();
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  history(@Req() r: AuthenticatedRequest) {
    this.local();
    return this.data.query(
      'SELECT s.*,h.state AS event,h.occurred_at FROM settlement_simulations s JOIN settlement_history h USING(organization_id,appointment_id) WHERE s.organization_id=$1 ORDER BY h.occurred_at DESC LIMIT 100',
      [r.organization!.id],
    );
  }
  @Post()
  create(@Req() r: AuthenticatedRequest, @Body() b: Simulation) {
    this.local();
    const org = r.organization!.id;
    return this.data.transaction(async (m) => {
      const [a] = await m.query<{ professional_id: string; gross: number }[]>(
        `SELECT a.professional_id,a.price_cents_snapshot AS gross FROM barber_appointments a JOIN barber_professionals p ON p.organization_id=a.organization_id AND p.id=a.professional_id WHERE a.organization_id=$1 AND a.id=$2 AND p.is_active AND a.status IN ('CONFIRMED','COMPLETED') AND a.price_cents_snapshot>0 FOR SHARE`,
        [org, b.appointmentId],
      );
      if (!a) throw new NotFoundException();
      const s = settlement(b, a.gross, org, a.professional_id);
      const rows = await m.query<unknown[]>(
        "INSERT INTO settlement_simulations(organization_id,appointment_id,professional_id,model,gross,commission,processor,professional,establishment,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending') ON CONFLICT DO NOTHING RETURNING appointment_id",
        [
          org,
          b.appointmentId,
          a.professional_id,
          b.model,
          a.gross,
          s.commission,
          b.processor,
          s.professional,
          s.establishment,
        ],
      );
      if (!rows.length) throw new ConflictException();
      await m.query(
        "INSERT INTO settlement_history(organization_id,appointment_id,state) VALUES($1,$2,'pending')",
        [org, b.appointmentId],
      );
      return { ...s, simulation: true, state: 'pending' };
    });
  }
  @Post('events')
  event(@Req() r: AuthenticatedRequest, @Body() b: Outcome) {
    this.local();
    const args = [r.organization!.id, b.appointmentId, b.state];
    return this.data.transaction(async (m) => {
      const [row] = await m.query<{ state: string }[]>(
        'SELECT state FROM settlement_simulations WHERE organization_id=$1 AND appointment_id=$2 FOR UPDATE',
        args.slice(0, 2),
      );
      if (!row) throw new NotFoundException();
      const seen = await m.query<unknown[]>(
        'SELECT 1 FROM settlement_history WHERE organization_id=$1 AND appointment_id=$2 AND state=$3',
        args,
      );
      if (seen.length) return row;
      const allowed: Record<string, string[]> = {
        pending: ['paid', 'failed'],
        paid: ['disputed', 'refunded'],
        disputed: ['won', 'lost'],
        won: ['refunded'],
      };
      if (!allowed[row.state]?.includes(b.state)) throw new ConflictException();
      await m.query(
        'UPDATE settlement_simulations SET state=$3 WHERE organization_id=$1 AND appointment_id=$2',
        args,
      );
      await m.query(
        'INSERT INTO settlement_history(organization_id,appointment_id,state) VALUES($1,$2,$3)',
        args,
      );
      if (b.state === 'disputed')
        await queueDispute(m, r.organization!.id, b.appointmentId);
      return { state: b.state };
    });
  }
}
