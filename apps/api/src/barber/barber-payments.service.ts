import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { BarberSchedulingService } from './barber-scheduling.service.js';
import {
  BarberPaymentMethod,
  BarberPaymentMovement,
} from './barber-payment.entity.js';
import { financialAggregate, paymentTotals } from './barber-payment-totals.js';
import type {
  CreatePaymentDto,
  CreateRefundDto,
  CreatePaymentMethodDto,
  UpdatePaymentMethodDto,
} from './barber-payments.dto.js';

type Context = Pick<
  AuthenticatedRequest,
  'organization' | 'authUser' | 'organizationMembership'
>;
type Method = {
  id: string;
  code: string | null;
  name: string;
  active: boolean;
  sortOrder: number;
};
type Aggregate = { due: number; gross: string; refunded: string };
const methodFields = 'id,code,name,active,sort_order AS "sortOrder"';

@Injectable()
export class BarberPaymentsService {
  constructor(
    private readonly data: DataSource,
    private readonly scheduling: BarberSchedulingService,
  ) {}

  private async seedMethods(organizationId: string) {
    await this.data.query(
      `
      INSERT INTO barber_payment_methods (organization_id,code,name,sort_order) VALUES
        ($1,'CASH','Dinheiro',10),($1,'CARD','Cartão',20),
        ($1,'TRANSFER','Transferência bancária',30),($1,'MBWAY','MB WAY',40)
      ON CONFLICT (organization_id,code) DO NOTHING`,
      [organizationId],
    );
  }

  async methods(organizationId: string, member: boolean) {
    await this.seedMethods(organizationId);
    return this.data.getRepository(BarberPaymentMethod).find({
      select: {
        id: true,
        code: true,
        name: true,
        active: true,
        sortOrder: true,
      },
      where: { organizationId, ...(member ? { active: true } : {}) },
      order: { sortOrder: 'ASC', name: 'ASC', id: 'ASC' },
    });
  }

  async createMethod(organizationId: string, input: CreatePaymentMethodDto) {
    await this.seedMethods(organizationId);
    return this.saveMethod(
      `WITH changed AS (
      INSERT INTO barber_payment_methods (organization_id,name,sort_order) VALUES ($1,$2,$3) RETURNING *
    ) SELECT ${methodFields} FROM changed`,
      [organizationId, input.name.trim(), input.sortOrder ?? 100],
    );
  }

  async updateMethod(
    organizationId: string,
    id: string,
    input: UpdatePaymentMethodDto,
  ) {
    const name = input.name?.trim();
    return this.saveMethod(
      `WITH changed AS (
      UPDATE barber_payment_methods SET name=coalesce($3,name), active=coalesce($4,active),
        sort_order=coalesce($5,sort_order)
      WHERE organization_id=$1 AND id=$2 AND ($3::text IS NULL OR code IS NULL) RETURNING *
    ) SELECT ${methodFields} FROM changed`,
      [
        organizationId,
        id,
        name ?? null,
        input.active ?? null,
        input.sortOrder ?? null,
      ],
    );
  }

  private async saveMethod(sql: string, params: unknown[]) {
    try {
      const [method] = await this.data.query<Method[]>(sql, params);
      if (!method)
        throw new NotFoundException('Método personalizado não encontrado.');
      return method;
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        'code' in error &&
        error.code === '23505'
      )
        throw new ConflictException('Já existe um método com esse nome.');
      throw error;
    }
  }

  private async totals(
    manager: EntityManager,
    organizationId: string,
    id: string,
  ) {
    const [row] = await manager.query<Aggregate[]>(
      `
      SELECT coalesce(t.due,appointment.price_cents_snapshot) AS due,t.gross,t.refunded
      FROM barber_appointments appointment CROSS JOIN LATERAL (${financialAggregate}) t
      WHERE appointment.organization_id=$1 AND appointment.id=$2`,
      [organizationId, id],
    );
    return paymentTotals(row.due, Number(row.gross), Number(row.refunded));
  }

  async history(context: Context, id: string, page: number) {
    const org = context.organization!.id;
    return this.data.transaction('REPEATABLE READ', async (manager) => {
      const appointment = await this.scheduling.getAppointment(
        org,
        id,
        context.authUser!.id,
        context.organizationMembership!,
        manager,
      );
      const totals = await this.totals(manager, org, id);
      const rows = await manager.query<Record<string, unknown>[]>(
        `
        SELECT m.id, m.kind, m.status, m.amount_cents AS "amountCents", m.currency,
          m.method_name AS "methodName", m.effective_at AS "effectiveAt",
          m.recorded_at AS "recordedAt", m.actor_id AS "actorId", u.email AS "actorEmail",
          m.reference,m.notes,m.refund_reason AS reason,
          m.original_id AS "originalId",
          CASE WHEN m.kind='PAYMENT' THEN m.amount_cents - coalesce((
            SELECT sum(r.amount_cents) FROM barber_payment_movements r
            WHERE r.organization_id=m.organization_id AND r.appointment_id=m.appointment_id AND r.original_id=m.id
          ),0) ELSE 0 END::integer AS "refundableCents"
        FROM barber_payment_movements m LEFT JOIN users u ON u.id=m.actor_id
        WHERE m.organization_id=$1 AND m.appointment_id=$2
        ORDER BY m.recorded_at DESC,m.id DESC LIMIT 26 OFFSET $3`,
        [org, id, (page - 1) * 25],
      );
      return {
        ...totals,
        appointmentStatus: appointment.status,
        rows: rows.slice(0, 25),
        page,
        hasMore: rows.length > 25,
      };
    });
  }

  async record(
    context: Context,
    id: string,
    input: CreatePaymentDto | CreateRefundDto,
    originalId?: string,
  ) {
    const org = context.organization!.id;
    const user = context.authUser!.id;
    const membership = context.organizationMembership!;
    const kind = originalId ? 'REFUND' : 'PAYMENT';
    const reason = 'reason' in input ? input.reason.trim() : null;
    const methodId = 'methodId' in input ? input.methodId : null;
    const date = new Date(input.effectiveAt);
    if (!Number.isFinite(date.getTime()))
      throw new BadRequestException('Data efetiva inválida.');
    const effectiveAt = date.toISOString();
    const reference = input.reference?.trim() || null;
    const notes = input.notes?.trim() || null;
    const key = input.idempotencyKey.toLowerCase();
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          id.toLowerCase(),
          kind,
          originalId?.toLowerCase(),
          methodId?.toLowerCase(),
          input.amountCents,
          effectiveAt,
          reference,
          notes,
          reason,
        ]),
      )
      .digest('hex');
    return this.data.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`barber-payments:${org}:${key}`],
      );
      const appointment = await this.scheduling.getAppointment(
        org,
        id,
        user,
        membership,
        manager,
        true,
      );
      const prior = await manager.getRepository(BarberPaymentMovement).findOne({
        select: { id: true, appointmentId: true, requestHash: true },
        where: { organizationId: org, idempotencyKey: key },
      });
      if (prior) {
        if (
          prior.appointmentId !== id.toLowerCase() ||
          prior.requestHash !== hash
        )
          throw new ConflictException('A chave deste pedido já foi utilizada.');
        return { id: prior.id };
      }
      const totals = await this.totals(manager, org, id);
      if (!originalId) {
        const reserved = await manager.query<unknown[]>(
          "SELECT 1 FROM connect_orders WHERE organization_id=$1 AND appointment_id=$2 AND status<>'canceled'",
          [org, id],
        );
        if (reserved.length)
          throw new ConflictException('Connect payment already reserved.');
      }
      let method: { id: string; name: string };
      if (originalId) {
        const [original] = await manager.query<
          { id: string; name: string; remaining: number }[]
        >(
          `
          SELECT p.method_id AS id,p.method_name AS name,
            (p.amount_cents-coalesce((SELECT sum(r.amount_cents)
            FROM barber_payment_movements r WHERE r.organization_id=p.organization_id
            AND r.appointment_id=p.appointment_id AND r.original_id=p.id),0))::integer AS remaining
          FROM barber_payment_movements p WHERE p.organization_id=$1 AND p.appointment_id=$2 AND p.id=$3 AND p.kind='PAYMENT'`,
          [org, id, originalId],
        );
        if (!original)
          throw new NotFoundException('Recebimento não encontrado.');
        if (input.amountCents > original.remaining)
          throw new ConflictException(
            'O valor excede o montante reembolsável.',
          );
        method = original;
      } else {
        if (
          ['CANCELLED', 'EXPIRED', 'NO_SHOW'].includes(appointment.status) ||
          (appointment.status === 'PENDING' &&
            appointment.bookingPendingUntil &&
            appointment.bookingPendingUntil.getTime() <= Date.now())
        )
          throw new ConflictException(
            'A marcação está indisponível para novos recebimentos.',
          );
        if (input.amountCents > totals.balanceCents)
          throw new ConflictException('O valor excede o saldo.');
        if (!Number.isSafeInteger(totals.grossCents + input.amountCents))
          throw new BadRequestException('O total excede o limite suportado.');
        const [active] = await manager.query<Method[]>(
          'SELECT id,name FROM barber_payment_methods WHERE organization_id=$1 AND id=$2 AND active FOR SHARE',
          [org, methodId],
        );
        if (!active)
          throw new BadRequestException('Método de pagamento indisponível.');
        method = active;
      }
      const [created] = await manager.query<{ id: string }[]>(
        `WITH inserted AS (
        INSERT INTO barber_payment_movements (organization_id,appointment_id,client_id,professional_id,amount_cents,due_cents,currency,
          method_id,method_name,kind,effective_at,actor_id,reference,notes,refund_reason,original_id,idempotency_key,request_hash)
        VALUES ($1,$2,$3,$4,$5,$6,'EUR',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id
      ) SELECT id FROM inserted`,
        [
          org,
          id,
          appointment.clientId,
          appointment.professionalId,
          input.amountCents,
          totals.dueCents,
          method.id,
          method.name,
          kind,
          effectiveAt,
          user,
          reference,
          notes,
          reason,
          originalId ?? null,
          key,
          hash,
        ],
      );
      return created;
    });
  }
}
