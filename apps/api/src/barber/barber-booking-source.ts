import {
  assertMonthlyBookingQuota,
  assertWorkspaceQuota,
} from '../commerce/entitlements.js';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { BarberAppointment, BarberClient } from './barber.entities.js';
import { BarberNotificationEventsService } from './barber-notification-events.service.js';
import { BarberSchedulingService } from './barber-scheduling.service.js';
import { appointmentDateTimeToInstant } from './barber-time.utils.js';
import type {
  BookingAppointment,
  BookingClient,
  BookingSource,
  BookingProfessional,
  BookingService,
  PublishedContext,
} from '../public-booking/booking-source.js';
import type {
  PublicBookingSlotDto,
  PublicBookingTimeDto,
} from '../public-booking/public-booking.dto.js';

@Injectable()
export class BarberBookingSource implements BookingSource {
  readonly key = 'barber';
  readonly dailyContactLimit = 2;
  toInstant = appointmentDateTimeToInstant;
  constructor(
    private readonly scheduling: BarberSchedulingService,
    private readonly notifications: BarberNotificationEventsService,
  ) {}

  async catalog(manager: EntityManager, organization: string) {
    const services = await manager.query<BookingService[]>(
      `
      SELECT id,name,price_cents AS "priceCents",duration_minutes AS "durationMinutes"
      FROM barber_services WHERE organization_id=$1 AND is_active ORDER BY name,id
    `,
      [organization],
    );
    const professionals = await manager.query<BookingProfessional[]>(
      `
      SELECT id,display_name AS name FROM barber_professionals
      WHERE organization_id=$1 AND is_active ORDER BY display_name,id
    `,
      [organization],
    );
    const associations = await manager.query<
      { serviceId: string; professionalId: string }[]
    >(
      `
      SELECT p.service_id AS "serviceId",p.professional_id AS "professionalId"
      FROM barber_professional_services p JOIN barber_services s
      ON s.id=p.service_id AND s.organization_id=p.organization_id AND s.is_active
      JOIN barber_professionals a ON a.id=p.professional_id AND a.organization_id=p.organization_id AND a.is_active
      WHERE p.organization_id=$1
    `,
      [organization],
    );
    return { services, professionals, associations };
  }

  availability(
    context: PublishedContext,
    input: Omit<PublicBookingSlotDto, 'professionalId'> & {
      professionalId?: string;
      excludingIds?: readonly string[];
    },
    manager?: EntityManager,
  ) {
    return this.scheduling.availableForResources(
      context.organizationId,
      context.page.professionalIds,
      input,
      manager,
    );
  }

  lock(manager: EntityManager, organization: string) {
    return this.scheduling.lockOrganizationSchedule(manager, organization);
  }

  async write(
    manager: EntityManager,
    context: PublishedContext,
    input: PublicBookingTimeDto,
    clientId: string,
    previous?: BookingAppointment,
    holdUntil?: Date,
    movingIds: readonly string[] = [],
  ) {
    if (!previous) {
      await assertMonthlyBookingQuota(
        manager,
        context.organizationId,
        context.timezone,
      );
    }
    const item = await this.scheduling.buildAppointment(
      manager,
      context.organizationId,
      null,
      {
        serviceId: input.serviceId,
        professionalId: input.professionalId,
        date: input.date,
        startTime: input.startTime,
        clientId,
      },
      previous?.id,
      movingIds,
    );
    item.status =
      context.page.confirmation === 'AUTO' ? 'CONFIRMED' : 'PENDING';
    if (item.status === 'PENDING') {
      const [{ deadline }] = await manager.query<{ deadline: Date }[]>(
        "SELECT least($1::timestamptz, statement_timestamp() + interval '30 minutes') AS deadline",
        [item.startsAt],
      );
      item.bookingPendingUntil = holdUntil
        ? new Date(Math.min(holdUntil.getTime(), deadline.getTime()))
        : deadline;
    } else {
      item.bookingPendingUntil = null;
    }
    if (previous?.serviceId === item.serviceId && previous)
      item.priceCentsSnapshot = previous.priceCentsSnapshot;
    const saved = await manager.getRepository(BarberAppointment).save(item);
    await this.notifications.record(
      manager,
      saved,
      previous ? 'RESCHEDULED' : 'CREATED',
      previous?.startsAt,
    );
    if (previous?.status !== 'CONFIRMED' && saved.status === 'CONFIRMED')
      await this.notifications.record(manager, saved, 'CONFIRMED');
    return saved;
  }

  async cancel(manager: EntityManager, appointment: BookingAppointment) {
    appointment.status = 'CANCELLED';
    appointment.bookingPendingUntil = null;
    const saved = await manager
      .getRepository(BarberAppointment)
      .save({ ...appointment });
    await this.notifications.record(manager, saved, 'CANCELLED');
    return saved;
  }

  async bookingItems(
    manager: EntityManager,
    context: PublishedContext,
    rootId: string,
  ) {
    return manager
      .getRepository(BarberAppointment)
      .createQueryBuilder('appointment')
      .innerJoin(
        'public_booking_records',
        'record',
        'record.organization_id=appointment.organization_id AND record.appointment_id=appointment.id',
      )
      .where(
        'record.organization_id=:org AND record.module_key=:module AND coalesce(record.root_id,record.id)=:rootId',
        { org: context.organizationId, module: context.module, rootId },
      )
      .orderBy('record.item_position', 'ASC')
      .getMany();
  }

  async timezone(manager: EntityManager, organizationId: string) {
    const [row] = await manager.query<{ timezone: string }[]>(
      'SELECT timezone FROM barber_business_profiles WHERE organization_id=$1',
      [organizationId],
    );
    return row?.timezone ?? 'Europe/Lisbon';
  }

  findAppointment(manager: EntityManager, organizationId: string, id: string) {
    return manager
      .getRepository(BarberAppointment)
      .findOneBy({ organizationId, id });
  }

  async createClient(manager: EntityManager, input: BookingClient) {
    await assertWorkspaceQuota(manager, input.organizationId, 'customers');
    const clients = manager.getRepository(BarberClient);
    const client = await clients.save(
      clients.create({
        organizationId: input.organizationId,
        fullName: input.name,
        phone: input.phone,
        email: input.email,
        responsibleProfessionalId: input.professionalId,
      }),
    );
    return client.id;
  }
}
