import { BarberBookingExpiryService } from './barber-booking-expiry.service.js';
import { BarberNotificationEventsService } from './barber-notification-events.service.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  IsNull,
  Repository,
  SelectQueryBuilder,
  type EntityManager,
} from 'typeorm';
import { financialAggregate } from './barber-payment-totals.js';
import type { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import {
  BarberAppointment,
  BarberAvailabilityException,
  BarberBusinessProfile,
  BarberClient,
  BarberProfessional,
  BarberProfessionalManager,
  BarberProfessionalService,
  BarberService,
  BarberWorkingHours,
} from './barber.entities.js';
import {
  APPOINTMENT_SLOT_MINUTES,
  appointmentDateTimeToInstant,
  firstAppointmentSlotMinute,
  instantToLocalDateTime,
  localDateTimeToInstant,
  weekday,
} from './barber-time.utils.js';

const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED'];
const EFFECTIVE_STATUS = `CASE WHEN appointment.status = 'PENDING'
  AND appointment.booking_pending_until <= statement_timestamp()
  THEN 'EXPIRED' ELSE appointment.status END`;
const ACTIVE_APPOINTMENT = `appointment.status IN (:...statuses)
  AND (${EFFECTIVE_STATUS}) IN (:...statuses)`;
@Injectable()
export class BarberSchedulingService {
  constructor(
    private readonly expiry: BarberBookingExpiryService,
    private readonly notificationEvents: BarberNotificationEventsService,
    private readonly dataSource: DataSource,
    @InjectRepository(BarberBusinessProfile)
    private readonly profiles: Repository<BarberBusinessProfile>,
    @InjectRepository(BarberProfessional)
    private readonly professionals: Repository<BarberProfessional>,
    @InjectRepository(BarberProfessionalManager)
    private readonly managers: Repository<BarberProfessionalManager>,
    @InjectRepository(BarberService)
    private readonly services: Repository<BarberService>,
    @InjectRepository(BarberProfessionalService)
    private readonly professionalServices: Repository<BarberProfessionalService>,
    @InjectRepository(BarberClient)
    private readonly clients: Repository<BarberClient>,
    @InjectRepository(BarberWorkingHours)
    private readonly hours: Repository<BarberWorkingHours>,
    @InjectRepository(BarberAvailabilityException)
    private readonly exceptions: Repository<BarberAvailabilityException>,
    @InjectRepository(BarberAppointment)
    private readonly appointments: Repository<BarberAppointment>,
  ) {}

  private admin(membership: OrganizationMembership) {
    return membership.role === 'owner' || membership.role === 'admin';
  }

  async lockOrganizationSchedule(
    manager: import('typeorm').EntityManager,
    organizationId: string,
  ) {
    await this.expiry.lockAndExpire(manager, organizationId);
  }

  private async timezone(organizationId: string, manager?: EntityManager) {
    return (
      (
        await (
          manager?.getRepository(BarberBusinessProfile) ?? this.profiles
        ).findOne({ where: { organizationId } })
      )?.timezone || 'Europe/Lisbon'
    );
  }

  private async isResponsible(
    organizationId: string,
    professionalId: string | null,
    userId: string,
    manager?: EntityManager,
  ) {
    if (!professionalId) return false;
    const [direct, assigned] = await Promise.all([
      (manager?.getRepository(BarberProfessional) ?? this.professionals).exists(
        {
          where: { organizationId, id: professionalId, userId },
        },
      ),
      (
        manager?.getRepository(BarberProfessionalManager) ?? this.managers
      ).exists({
        where: { organizationId, professionalId, userId },
      }),
    ]);
    return direct || assigned;
  }

  private async readableProfessionalIds(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
  ): Promise<string[] | null> {
    if (this.admin(membership)) return null;
    const [direct, assigned] = await Promise.all([
      this.professionals.find({
        where: { organizationId, userId },
        select: { id: true },
      }),
      this.managers.find({
        where: { organizationId, userId },
        select: { professionalId: true },
      }),
    ]);
    return [
      ...new Set([
        ...direct.map((item) => item.id),
        ...assigned.map((item) => item.professionalId),
      ]),
    ];
  }

  private restrictAppointmentQuery(
    query: SelectQueryBuilder<BarberAppointment>,
    professionalIds: string[] | null,
  ) {
    if (professionalIds === null) return;
    if (!professionalIds.length) {
      query.andWhere('1 = 0');
      return;
    }
    query.andWhere('appointment.professional_id IN (:...professionalIds)', {
      professionalIds,
    });
  }

  private async requireProfessionalWrite(
    organizationId: string,
    professionalId: string | null,
    userId: string,
    membership: OrganizationMembership,
  ) {
    if (this.admin(membership)) return;
    if (!membership.permissions.includes('barber:write'))
      throw new ForbiddenException('Barber write permission required.');
    if (
      !professionalId ||
      !(await this.isResponsible(organizationId, professionalId, userId))
    ) {
      throw new ForbiddenException(
        'You may only manage your own or assigned professional schedule.',
      );
    }
  }

  async getWorkingHours(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
    professionalId?: string,
  ) {
    if (professionalId) {
      const professional = await this.professionals.findOne({
        where: { organizationId, id: professionalId },
      });
      if (!professional) throw new NotFoundException('Professional not found.');
      if (
        !this.admin(membership) &&
        !(await this.isResponsible(organizationId, professionalId, userId))
      ) {
        throw new NotFoundException('Professional not found.');
      }
    }
    return this.hours.find({
      where: professionalId
        ? [
            { organizationId, professionalId },
            { organizationId, professionalId: IsNull() },
          ]
        : { organizationId, professionalId: IsNull() },
      order: { weekday: 'ASC', startTime: 'ASC' },
    });
  }

  async replaceWorkingHours(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
    professionalId: string | null,
    periods: Array<{ weekday: number; startTime: string; endTime: string }>,
  ) {
    await this.requireProfessionalWrite(
      organizationId,
      professionalId,
      userId,
      membership,
    );
    if (
      professionalId &&
      !(await this.professionals.exists({
        where: { id: professionalId, organizationId },
      }))
    ) {
      throw new NotFoundException('Professional not found.');
    }
    const byDay = new Map<
      number,
      Array<{ startTime: string; endTime: string }>
    >();
    for (const period of periods) {
      if (
        !Number.isInteger(period.weekday) ||
        period.weekday < 0 ||
        period.weekday > 6 ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.startTime) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.endTime) ||
        period.startTime >= period.endTime
      ) {
        throw new BadRequestException(
          'Working periods require a weekday and a valid start before end time.',
        );
      }
      const intervals = byDay.get(period.weekday) ?? [];
      intervals.push({ startTime: period.startTime, endTime: period.endTime });
      byDay.set(period.weekday, intervals);
    }
    for (const intervals of byDay.values()) {
      intervals.sort((a, b) => a.startTime.localeCompare(b.startTime));
      for (let index = 1; index < intervals.length; index++) {
        if (intervals[index].startTime < intervals[index - 1].endTime) {
          throw new BadRequestException(
            'Working periods on the same weekday may not overlap.',
          );
        }
      }
    }
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrganizationSchedule(manager, organizationId);
      const repository = manager.getRepository(BarberWorkingHours);
      const appointments = await manager
        .getRepository(BarberAppointment)
        .createQueryBuilder('appointment')
        .where('appointment.organization_id = :organizationId', {
          organizationId,
        })
        .andWhere(ACTIVE_APPOINTMENT, {
          statuses: ACTIVE_STATUSES,
        })
        .andWhere('appointment.starts_at > NOW()')
        .andWhere(
          professionalId
            ? 'appointment.professional_id = :professionalId'
            : '1=1',
          { professionalId },
        )
        .orderBy('appointment.starts_at', 'ASC')
        .getMany();
      const timezone = await this.timezone(organizationId);
      const exceptions = manager.getRepository(BarberAvailabilityException);
      const conflictingAppointments: BarberAppointment[] = [];
      const periodsForDay = (day: number) =>
        periods.filter((period) => period.weekday === day);
      for (const appointment of appointments) {
        if (!appointment.professionalId) {
          conflictingAppointments.push(appointment);
          continue;
        }
        const start = instantToLocalDateTime(appointment.startsAt, timezone);
        const end = instantToLocalDateTime(appointment.endsAt, timezone);
        const day = weekday(start.date);
        const businessHours = professionalId
          ? await repository.find({
              where: {
                organizationId,
                professionalId: IsNull(),
                weekday: day,
              },
            })
          : periodsForDay(day);
        const professionalHours =
          appointment.professionalId === professionalId
            ? periodsForDay(day)
            : await repository.find({
                where: {
                  organizationId,
                  professionalId: appointment.professionalId,
                  weekday: day,
                },
              });
        const fits = (hours: Array<{ startTime: string; endTime: string }>) =>
          hours.some(
            (period) =>
              start.date === end.date &&
              start.time >= period.startTime.slice(0, 5) &&
              end.time <= period.endTime.slice(0, 5),
          );
        const hasException = await exceptions
          .createQueryBuilder('exception')
          .where('exception.organization_id = :organizationId', {
            organizationId,
          })
          .andWhere(
            '(exception.professional_id = :appointmentProfessionalId OR exception.professional_id IS NULL)',
            { appointmentProfessionalId: appointment.professionalId },
          )
          .andWhere(
            'exception.starts_at < :endsAt AND exception.ends_at > :startsAt',
            { startsAt: appointment.startsAt, endsAt: appointment.endsAt },
          )
          .getExists();
        if (!fits(businessHours) || !fits(professionalHours) || hasException) {
          conflictingAppointments.push(appointment);
        }
      }
      if (conflictingAppointments.length) {
        throw new ConflictException({
          message:
            'Working hours cannot be changed because future appointments would fall outside the schedule or overlap an availability block.',
          conflicts: conflictingAppointments.map((item) => ({
            id: item.id,
            clientName: item.clientNameSnapshot,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
          })),
        });
      }
      await repository.delete({
        organizationId,
        professionalId: professionalId ?? IsNull(),
      });
      if (!periods.length) return [];
      return repository.save(
        periods.map((period) =>
          repository.create({ ...period, organizationId, professionalId }),
        ),
      );
    });
  }

  async listExceptions(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
    query: { from?: string; to?: string; professionalId?: string },
  ) {
    if (query.from && query.to && new Date(query.from) >= new Date(query.to)) {
      throw new BadRequestException('The filter start must be before its end.');
    }
    const qb = this.exceptions
      .createQueryBuilder('exception')
      .where('exception.organization_id = :organizationId', { organizationId });
    const readableProfessionalIds = await this.readableProfessionalIds(
      organizationId,
      userId,
      membership,
    );
    if (query.professionalId && readableProfessionalIds !== null) {
      if (!readableProfessionalIds.includes(query.professionalId)) return [];
      qb.andWhere(
        '(exception.professional_id = :professionalId OR exception.professional_id IS NULL)',
        { professionalId: query.professionalId },
      );
    } else if (readableProfessionalIds !== null) {
      if (readableProfessionalIds.length) {
        qb.andWhere(
          '(exception.professional_id IN (:...readableProfessionalIds) OR exception.professional_id IS NULL)',
          { readableProfessionalIds },
        );
      } else {
        qb.andWhere('exception.professional_id IS NULL');
      }
    }
    if (query.from)
      qb.andWhere('exception.ends_at > :from', { from: new Date(query.from) });
    if (query.to)
      qb.andWhere('exception.starts_at < :to', { to: new Date(query.to) });
    if (query.professionalId && readableProfessionalIds === null)
      qb.andWhere(
        '(exception.professional_id = :professionalId OR exception.professional_id IS NULL)',
        { professionalId: query.professionalId },
      );
    return qb.orderBy('exception.starts_at', 'ASC').getMany();
  }

  async getException(
    organizationId: string,
    id: string,
    userId: string,
    membership: OrganizationMembership,
  ) {
    const item = await this.exceptions.findOne({
      where: { id, organizationId },
    });
    if (!item) throw new NotFoundException('Availability exception not found.');
    if (
      item.professionalId &&
      !this.admin(membership) &&
      !(await this.isResponsible(organizationId, item.professionalId, userId))
    ) {
      throw new NotFoundException('Availability exception not found.');
    }
    return item;
  }

  async createException(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
    input: {
      professionalId?: string | null;
      type: string;
      reason?: string | null;
      date: string;
      startTime: string;
      endDate: string;
      endTime: string;
    },
  ) {
    const professionalId = input.professionalId ?? null;
    await this.requireProfessionalWrite(
      organizationId,
      professionalId,
      userId,
      membership,
    );
    if (
      professionalId &&
      !(await this.professionals.exists({
        where: { id: professionalId, organizationId },
      }))
    )
      throw new NotFoundException('Professional not found.');
    const timeZone = await this.timezone(organizationId);
    const startsAt = localDateTimeToInstant(
      input.date,
      input.startTime,
      timeZone,
    );
    const endsAt = localDateTimeToInstant(
      input.endDate,
      input.endTime,
      timeZone,
    );
    if (startsAt >= endsAt)
      throw new BadRequestException(
        'The end of an availability exception must be after its start.',
      );
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrganizationSchedule(manager, organizationId);
      const repository = manager.getRepository(BarberAppointment);
      const affected = await repository
        .createQueryBuilder('appointment')
        .where('appointment.organization_id = :organizationId', {
          organizationId,
        })
        .andWhere(ACTIVE_APPOINTMENT, {
          statuses: ACTIVE_STATUSES,
        })
        .andWhere(
          'appointment.starts_at < :endsAt AND appointment.ends_at > :startsAt',
          { startsAt, endsAt },
        )
        .andWhere(
          professionalId
            ? 'appointment.professional_id = :professionalId'
            : '1=1',
          { professionalId },
        )
        .select([
          'appointment.id',
          'appointment.startsAt',
          'appointment.endsAt',
          'appointment.clientNameSnapshot',
        ])
        .getMany();
      if (affected.length) {
        throw new ConflictException({
          message:
            'This absence overlaps existing appointments. Review and reschedule or cancel them before adding the block.',
          conflicts: affected.map((item) => ({
            id: item.id,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            clientName: item.clientNameSnapshot,
          })),
        });
      }
      return manager.getRepository(BarberAvailabilityException).save({
        organizationId,
        professionalId,
        type: input.type,
        reason: input.reason ?? null,
        startsAt,
        endsAt,
        createdByUserId: userId,
      });
    });
  }

  async updateException(
    organizationId: string,
    id: string,
    userId: string,
    membership: OrganizationMembership,
    input: Parameters<BarberSchedulingService['createException']>[3],
  ) {
    const existing = await this.exceptions.findOne({
      where: { id, organizationId },
    });
    if (!existing)
      throw new NotFoundException('Availability exception not found.');
    await this.requireProfessionalWrite(
      organizationId,
      existing.professionalId,
      userId,
      membership,
    );
    const professionalId = input.professionalId ?? null;
    await this.requireProfessionalWrite(
      organizationId,
      professionalId,
      userId,
      membership,
    );
    if (
      professionalId &&
      !(await this.professionals.exists({
        where: { id: professionalId, organizationId },
      }))
    )
      throw new NotFoundException('Professional not found.');
    const timeZone = await this.timezone(organizationId);
    const startsAt = localDateTimeToInstant(
      input.date,
      input.startTime,
      timeZone,
    );
    const endsAt = localDateTimeToInstant(
      input.endDate,
      input.endTime,
      timeZone,
    );
    if (startsAt >= endsAt)
      throw new BadRequestException(
        'The end of an availability exception must be after its start.',
      );
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrganizationSchedule(manager, organizationId);
      const latest = await manager
        .getRepository(BarberAvailabilityException)
        .findOne({ where: { id, organizationId } });
      if (!latest)
        throw new NotFoundException('Availability exception not found.');
      await this.requireProfessionalWrite(
        organizationId,
        latest.professionalId,
        userId,
        membership,
      );
      const appointmentRepository = manager.getRepository(BarberAppointment);
      const affected = await appointmentRepository
        .createQueryBuilder('appointment')
        .where('appointment.organization_id = :organizationId', {
          organizationId,
        })
        .andWhere(ACTIVE_APPOINTMENT, {
          statuses: ACTIVE_STATUSES,
        })
        .andWhere(
          'appointment.starts_at < :endsAt AND appointment.ends_at > :startsAt',
          { startsAt, endsAt },
        )
        .andWhere(
          professionalId
            ? 'appointment.professional_id = :professionalId'
            : '1=1',
          { professionalId },
        )
        .select([
          'appointment.id',
          'appointment.startsAt',
          'appointment.endsAt',
          'appointment.clientNameSnapshot',
        ])
        .getMany();
      if (affected.length)
        throw new ConflictException({
          message: 'This absence overlaps existing appointments.',
          conflicts: affected.map((item) => ({
            id: item.id,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            clientName: item.clientNameSnapshot,
          })),
        });
      Object.assign(latest, {
        professionalId,
        type: input.type,
        reason: input.reason ?? null,
        startsAt,
        endsAt,
      });
      return manager.getRepository(BarberAvailabilityException).save(latest);
    });
  }

  async removeException(
    organizationId: string,
    id: string,
    userId: string,
    membership: OrganizationMembership,
  ) {
    const item = await this.exceptions.findOne({
      where: { id, organizationId },
    });
    if (!item) throw new NotFoundException('Availability exception not found.');
    await this.requireProfessionalWrite(
      organizationId,
      item.professionalId,
      userId,
      membership,
    );
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrganizationSchedule(manager, organizationId);
      const latest = await manager
        .getRepository(BarberAvailabilityException)
        .findOne({ where: { id, organizationId } });
      if (!latest)
        throw new NotFoundException('Availability exception not found.');
      await this.requireProfessionalWrite(
        organizationId,
        latest.professionalId,
        userId,
        membership,
      );
      await manager.getRepository(BarberAvailabilityException).remove(latest);
      return { deleted: true };
    });
  }

  async availability(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
    query: {
      serviceId: string;
      date: string;
      professionalId?: string;
      clientId?: string;
      excludingAppointmentId?: string;
    },
  ) {
    const readableProfessionalIds = await this.readableProfessionalIds(
      organizationId,
      userId,
      membership,
    );
    return this.availableForResources(
      organizationId,
      readableProfessionalIds,
      query,
    );
  }

  async availableForResources(
    organizationId: string,
    readableProfessionalIds: readonly string[] | null,
    query: {
      serviceId: string;
      date: string;
      professionalId?: string;
      clientId?: string;
      excludingAppointmentId?: string;
      excludingIds?: readonly string[];
    },
    manager?: EntityManager,
  ) {
    const timeZone = await this.timezone(organizationId, manager);
    const service = await (
      manager?.getRepository(BarberService) ?? this.services
    ).findOne({
      where: { id: query.serviceId, organizationId, isActive: true },
    });
    if (!service) throw new NotFoundException('Active service not found.');
    if (
      query.clientId &&
      !(await (manager?.getRepository(BarberClient) ?? this.clients).exists({
        where: { id: query.clientId, organizationId },
      }))
    ) {
      throw new NotFoundException('Client not found.');
    }
    if (query.clientId && readableProfessionalIds !== null) {
      const client = await (
        manager?.getRepository(BarberClient) ?? this.clients
      ).findOne({
        where: { id: query.clientId, organizationId },
      });
      if (
        !client?.responsibleProfessionalId ||
        !readableProfessionalIds.includes(client.responsibleProfessionalId)
      ) {
        throw new NotFoundException('Client not found.');
      }
    }
    const associations = await (
      manager?.getRepository(BarberProfessionalService) ??
      this.professionalServices
    ).find({
      where: { organizationId, serviceId: service.id },
    });
    const candidates = await (
      manager?.getRepository(BarberProfessional) ?? this.professionals
    ).find({
      where: {
        organizationId,
        isActive: true,
        ...(query.professionalId ? { id: query.professionalId } : {}),
      },
      order: { displayName: 'ASC' },
    });
    const associated = new Set(associations.map((row) => row.professionalId));
    const localWeekday = weekday(query.date);
    const dayStart = localDateTimeToInstant(query.date, '00:00', timeZone);
    const nextDate = new Date(
      Date.UTC(
        Number(query.date.slice(0, 4)),
        Number(query.date.slice(5, 7)) - 1,
        Number(query.date.slice(8, 10)) + 1,
      ),
    );
    const nextLocalDate = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDate.getUTCDate()).padStart(2, '0')}`;
    const dayEnd = localDateTimeToInstant(nextLocalDate, '00:00', timeZone);
    const businessPeriods = await (
      manager?.getRepository(BarberWorkingHours) ?? this.hours
    ).find({
      where: {
        organizationId,
        professionalId: IsNull(),
        weekday: localWeekday,
      },
      order: { startTime: 'ASC' },
    });
    const results: Array<{
      professionalId: string;
      professionalName: string;
      startsAt: string;
      endsAt: string;
      startTime: string;
      endTime: string;
    }> = [];
    for (const professional of candidates.filter(
      (item) =>
        associated.has(item.id) &&
        (readableProfessionalIds === null ||
          readableProfessionalIds.includes(item.id)),
    )) {
      const workingPeriods = await (
        manager?.getRepository(BarberWorkingHours) ?? this.hours
      ).find({
        where: {
          organizationId,
          professionalId: professional.id,
          weekday: localWeekday,
        },
        order: { startTime: 'ASC' },
      });
      const exceptions = await (
        manager?.getRepository(BarberAvailabilityException) ?? this.exceptions
      )
        .createQueryBuilder('exception')
        .where('exception.organization_id = :organizationId', {
          organizationId,
        })
        .andWhere(
          '(exception.professional_id = :professionalId OR exception.professional_id IS NULL)',
          { professionalId: professional.id },
        )
        .andWhere(
          'exception.starts_at < :dayEnd AND exception.ends_at > :dayStart',
          { dayStart, dayEnd },
        )
        .getMany();
      const busyQuery = (
        manager?.getRepository(BarberAppointment) ?? this.appointments
      )
        .createQueryBuilder('appointment')
        .where(
          'appointment.organization_id = :organizationId AND appointment.professional_id = :professionalId',
          { organizationId, professionalId: professional.id },
        )
        .andWhere(ACTIVE_APPOINTMENT, {
          statuses: ACTIVE_STATUSES,
        })
        .andWhere(
          'appointment.starts_at < :dayEnd AND appointment.ends_at > :dayStart',
          { dayStart, dayEnd },
        );
      if (query.excludingAppointmentId)
        busyQuery.andWhere('appointment.id != :excludingAppointmentId', {
          excludingAppointmentId: query.excludingAppointmentId,
        });
      if (query.excludingIds?.length)
        busyQuery.andWhere('appointment.id NOT IN (:...excludingIds)', {
          excludingIds: query.excludingIds,
        });
      const busy = await busyQuery.getMany();
      const clientBusy = query.clientId
        ? await (manager?.getRepository(BarberAppointment) ?? this.appointments)
            .createQueryBuilder('appointment')
            .where(
              'appointment.organization_id = :organizationId AND appointment.client_id = :clientId',
              { organizationId, clientId: query.clientId },
            )
            .andWhere(ACTIVE_APPOINTMENT, {
              statuses: ACTIVE_STATUSES,
            })
            .andWhere(
              'appointment.starts_at < :dayEnd AND appointment.ends_at > :dayStart',
              { dayStart, dayEnd },
            )
            .andWhere(
              query.excludingAppointmentId
                ? 'appointment.id != :excludingAppointmentId'
                : '1=1',
              { excludingAppointmentId: query.excludingAppointmentId },
            )
            .getMany()
        : [];
      for (const work of workingPeriods) {
        for (const business of businessPeriods) {
          const from = Math.max(
            this.minutes(work.startTime),
            this.minutes(business.startTime),
          );
          const to = Math.min(
            this.minutes(work.endTime),
            this.minutes(business.endTime),
          );
          for (
            let minute = firstAppointmentSlotMinute(from);
            minute + service.durationMinutes <= to;
            minute += APPOINTMENT_SLOT_MINUTES
          ) {
            const startTime = this.clock(minute);
            let startsAt: Date;
            try {
              startsAt = localDateTimeToInstant(
                query.date,
                startTime,
                timeZone,
              );
            } catch {
              continue;
            }
            const endsAt = new Date(
              startsAt.getTime() + service.durationMinutes * 60_000,
            );
            const localEnd = instantToLocalDateTime(endsAt, timeZone);
            if (
              localEnd.date !== query.date ||
              this.minutes(localEnd.time) > to
            )
              continue;
            if (
              exceptions.some(
                (item) => item.startsAt < endsAt && item.endsAt > startsAt,
              )
            )
              continue;
            if (
              busy.some(
                (item) => item.startsAt < endsAt && item.endsAt > startsAt,
              )
            )
              continue;
            if (
              clientBusy.some(
                (item) => item.startsAt < endsAt && item.endsAt > startsAt,
              )
            )
              continue;
            results.push({
              professionalId: professional.id,
              professionalName: professional.displayName,
              startsAt: startsAt.toISOString(),
              endsAt: endsAt.toISOString(),
              startTime,
              endTime: localEnd.time,
            });
          }
        }
      }
    }
    return results.sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.professionalName.localeCompare(b.professionalName),
    );
  }

  private minutes(time: string) {
    const [hour, minute] = time.slice(0, 5).split(':').map(Number);
    return hour * 60 + minute;
  }
  private clock(minutes: number) {
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }

  async buildAppointment(
    manager: import('typeorm').EntityManager,
    organizationId: string,
    userId: string | null,
    input: {
      clientId: string;
      professionalId: string;
      serviceId: string;
      date: string;
      startTime: string;
      notes?: string | null;
    },
    existingId?: string,
    movingIds: readonly string[] = [],
  ) {
    const service = await manager.getRepository(BarberService).findOne({
      where: { id: input.serviceId, organizationId, isActive: true },
    });
    const professional = await manager
      .getRepository(BarberProfessional)
      .findOne({
        where: { id: input.professionalId, organizationId, isActive: true },
      });
    const client = await manager
      .getRepository(BarberClient)
      .findOne({ where: { id: input.clientId, organizationId } });
    if (!service) throw new NotFoundException('Active service not found.');
    if (!professional)
      throw new NotFoundException('Active professional not found.');
    if (!client) throw new NotFoundException('Client not found.');
    const associated = await manager
      .getRepository(BarberProfessionalService)
      .exists({
        where: {
          organizationId,
          serviceId: service.id,
          professionalId: professional.id,
        },
      });
    if (!associated)
      throw new BadRequestException(
        'This service is not available for the selected professional.',
      );
    const timeZone =
      (
        await manager
          .getRepository(BarberBusinessProfile)
          .findOne({ where: { organizationId } })
      )?.timezone || 'Europe/Lisbon';
    const startsAt = appointmentDateTimeToInstant(
      input.date,
      input.startTime,
      timeZone,
    );
    const endsAt = new Date(
      startsAt.getTime() + service.durationMinutes * 60_000,
    );
    const localEnd = instantToLocalDateTime(endsAt, timeZone);
    if (localEnd.date !== input.date)
      throw new BadRequestException(
        'Appointments may not cross the local day boundary.',
      );
    const day = weekday(input.date);
    const [business, professionalHours] = await Promise.all([
      manager.getRepository(BarberWorkingHours).find({
        where: { organizationId, professionalId: IsNull(), weekday: day },
      }),
      manager.getRepository(BarberWorkingHours).find({
        where: {
          organizationId,
          professionalId: professional.id,
          weekday: day,
        },
      }),
    ]);
    const fits = (periods: BarberWorkingHours[]) =>
      periods.some(
        (period) =>
          input.startTime >= period.startTime.slice(0, 5) &&
          localEnd.time <= period.endTime.slice(0, 5),
      );
    if (!fits(business) || !fits(professionalHours))
      throw new ConflictException(
        'The professional is not working during this period.',
      );
    const exception = await manager
      .getRepository(BarberAvailabilityException)
      .createQueryBuilder('exception')
      .where('exception.organization_id = :organizationId', { organizationId })
      .andWhere(
        '(exception.professional_id = :professionalId OR exception.professional_id IS NULL)',
        { professionalId: professional.id },
      )
      .andWhere(
        'exception.starts_at < :endsAt AND exception.ends_at > :startsAt',
        { startsAt, endsAt },
      )
      .getOne();
    if (exception)
      throw new ConflictException(
        'An availability block overlaps this appointment.',
      );
    const conflicts = manager
      .getRepository(BarberAppointment)
      .createQueryBuilder('appointment')
      .where(
        'appointment.organization_id = :organizationId AND appointment.professional_id = :professionalId',
        { organizationId, professionalId: professional.id },
      )
      .andWhere(ACTIVE_APPOINTMENT, {
        statuses: ACTIVE_STATUSES,
      })
      .andWhere(
        'appointment.starts_at < :endsAt AND appointment.ends_at > :startsAt',
        { startsAt, endsAt },
      )
      .setParameters({ statuses: ACTIVE_STATUSES });
    const excludedIds = existingId ? [existingId, ...movingIds] : movingIds;
    if (excludedIds.length)
      conflicts.andWhere('appointment.id NOT IN (:...excludedIds)', {
        excludedIds,
      });
    if (await conflicts.getExists())
      throw new ConflictException(
        'The professional already has an appointment during this period.',
      );
    const clientConflicts = manager
      .getRepository(BarberAppointment)
      .createQueryBuilder('appointment')
      .where(
        'appointment.organization_id = :organizationId AND appointment.client_id = :clientId',
        { organizationId, clientId: client.id },
      )
      .andWhere(ACTIVE_APPOINTMENT, {
        statuses: ACTIVE_STATUSES,
      })
      .andWhere(
        'appointment.starts_at < :endsAt AND appointment.ends_at > :startsAt',
        { startsAt, endsAt },
      );
    if (excludedIds.length)
      clientConflicts.andWhere('appointment.id NOT IN (:...excludedIds)', {
        excludedIds,
      });
    if (await clientConflicts.getExists())
      throw new ConflictException(
        'The client already has an appointment during this period.',
      );
    const repository = manager.getRepository(BarberAppointment);
    return repository.create({
      ...(existingId ? { id: existingId } : {}),
      organizationId,
      createdByUserId: userId,
      professionalId: professional.id,
      clientId: client.id,
      serviceId: service.id,
      startsAt,
      endsAt,
      notes: input.notes ?? null,
      serviceNameSnapshot: service.name,
      priceCentsSnapshot: service.priceCents,
      durationMinutesSnapshot: service.durationMinutes,
      professionalNameSnapshot: professional.displayName,
      clientNameSnapshot: client.fullName,
      clientPhoneSnapshot: client.phone,
      clientEmailSnapshot: client.email,
    });
  }

  async createAppointment(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
    input: Parameters<BarberSchedulingService['buildAppointment']>[3],
  ) {
    if (
      !this.admin(membership) &&
      !membership.permissions.includes('barber:write')
    )
      throw new ForbiddenException('Barber write permission required.');
    if (!this.admin(membership)) {
      const client = await this.clients.findOne({
        where: { id: input.clientId, organizationId },
      });
      if (
        !client ||
        !client.responsibleProfessionalId ||
        !(await this.isResponsible(
          organizationId,
          client.responsibleProfessionalId,
          userId,
        ))
      ) {
        throw new NotFoundException('Client not found.');
      }
    }
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrganizationSchedule(manager, organizationId);
      const item = await this.buildAppointment(
        manager,
        organizationId,
        userId,
        input,
      );
      const saved = await manager.getRepository(BarberAppointment).save(item);
      await this.notificationEvents.record(manager, saved, 'CREATED');
      return saved;
    });
  }

  async listAppointments(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
    query: {
      from?: string;
      to?: string;
      date?: string;
      professionalId?: string;
      clientId?: string;
      status?: string;
      financialStatus?: string;
    },
  ) {
    if (query.from && query.to && new Date(query.from) >= new Date(query.to)) {
      throw new BadRequestException('The filter start must be before its end.');
    }
    const readableProfessionalIds = await this.readableProfessionalIds(
      organizationId,
      userId,
      membership,
    );
    const qb = this.appointments
      .createQueryBuilder('appointment')
      .where('appointment.organization_id = :organizationId', {
        organizationId,
      });
    this.restrictAppointmentQuery(qb, readableProfessionalIds);
    if (query.date) {
      const timeZone = await this.timezone(organizationId);
      const start = localDateTimeToInstant(query.date, '00:00', timeZone);
      const next = new Date(
        Date.UTC(
          Number(query.date.slice(0, 4)),
          Number(query.date.slice(5, 7)) - 1,
          Number(query.date.slice(8, 10)) + 1,
        ),
      );
      const nextDate = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
      const end = localDateTimeToInstant(nextDate, '00:00', timeZone);
      qb.andWhere(
        'appointment.starts_at >= :dayStart AND appointment.starts_at < :dayEnd',
        { dayStart: start, dayEnd: end },
      );
    }
    if (query.from)
      qb.andWhere('appointment.starts_at >= :from', {
        from: new Date(query.from),
      });
    if (query.to)
      qb.andWhere('appointment.starts_at < :to', { to: new Date(query.to) });
    if (query.professionalId)
      qb.andWhere('appointment.professional_id = :professionalId', {
        professionalId: query.professionalId,
      });
    if (query.clientId)
      qb.andWhere('appointment.client_id = :clientId', {
        clientId: query.clientId,
      });
    if (query.status) {
      if (
        ![
          'PENDING',
          'CONFIRMED',
          'COMPLETED',
          'CANCELLED',
          'EXPIRED',
          'NO_SHOW',
        ].includes(query.status)
      )
        throw new BadRequestException('Appointment status is invalid.');
      qb.andWhere(`(${EFFECTIVE_STATUS}) = :status`, { status: query.status });
    }
    const financialStatus = `(SELECT CASE
      WHEN t.gross > 0 AND t.gross = t.refunded THEN 'REFUNDED'
      WHEN coalesce(t.due,appointment.price_cents_snapshot) = t.gross-t.refunded THEN 'PAID'
      WHEN t.gross > t.refunded THEN 'PARTIALLY_PAID'
      ELSE 'PENDING' END FROM (${financialAggregate}) t)`;
    qb.leftJoin(
      'public_booking_records',
      'booking_link',
      "booking_link.organization_id=appointment.organization_id AND booking_link.appointment_id=appointment.id AND booking_link.module_key='barber'",
    );
    qb.addSelect('booking_link.item_position', 'booking_position');
    qb.addSelect(
      `(SELECT count(*)::int FROM public_booking_records r
      WHERE r.organization_id=appointment.organization_id AND r.module_key='barber'
        AND coalesce(r.root_id,r.id)=coalesce(booking_link.root_id,booking_link.id))`,
      'booking_size',
    );
    qb.addSelect(financialStatus, 'financial_status');
    qb.addSelect(EFFECTIVE_STATUS, 'effective_status');
    qb.addSelect('appointment.ends_at <= statement_timestamp()', 'has_ended');
    if (query.financialStatus)
      qb.andWhere(`${financialStatus} = :financialStatus`, {
        financialStatus: query.financialStatus,
      });
    const { entities: rows, raw } = await qb
      .orderBy('appointment.starts_at', 'ASC')
      .getRawAndEntities<{
        financial_status: string;
        booking_position: number | null;
        booking_size: number;
        effective_status: string;
        has_ended: boolean;
      }>();
    return Promise.all(
      rows.map(async (item, index) => {
        const canManage =
          this.admin(membership) ||
          (membership.permissions.includes('barber:write') &&
            (item.createdByUserId === userId ||
              (await this.isResponsible(
                organizationId,
                item.professionalId,
                userId,
              ))));
        return Object.assign(item, {
          canManage,
          status: raw[index].effective_status,
          canMarkNoShow:
            canManage && item.status === 'CONFIRMED' && raw[index].has_ended,
          financialStatus: raw[index].financial_status,
          bookingPosition: raw[index].booking_position,
          bookingSize: raw[index].booking_size,
        });
      }),
    );
  }

  private async findAppointment(organizationId: string, id: string) {
    const item = await this.appointments.findOne({
      where: { id, organizationId },
    });
    if (!item) throw new NotFoundException('Appointment not found.');
    return item;
  }

  async getAppointment(
    organizationId: string,
    id: string,
    userId: string,
    membership: OrganizationMembership,
    manager?: EntityManager,
    lock = false,
  ) {
    const item = manager
      ? await manager.getRepository(BarberAppointment).findOne({
          where: { organizationId, id },
          ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
        })
      : await this.findAppointment(organizationId, id);
    if (
      !item ||
      (!this.admin(membership) &&
        !(await this.isResponsible(
          organizationId,
          item.professionalId,
          userId,
          manager,
        )))
    ) {
      throw new NotFoundException('Appointment not found.');
    }
    return item;
  }

  private async requireAppointmentWrite(
    item: BarberAppointment,
    userId: string,
    membership: OrganizationMembership,
    manager?: EntityManager,
  ) {
    if (this.admin(membership)) return;
    if (!membership.permissions.includes('barber:write'))
      throw new ForbiddenException('Barber write permission required.');
    if (
      item.createdByUserId !== userId &&
      !(await this.isResponsible(
        item.organizationId,
        item.professionalId,
        userId,
        manager,
      ))
    )
      throw new NotFoundException('Appointment not found.');
  }

  async updateAppointment(
    organizationId: string,
    id: string,
    userId: string,
    membership: OrganizationMembership,
    input: Parameters<BarberSchedulingService['buildAppointment']>[3],
  ) {
    const current = await this.findAppointment(organizationId, id);
    await this.requireAppointmentWrite(current, userId, membership);
    if (!ACTIVE_STATUSES.includes(current.status))
      throw new ConflictException(
        'Only pending or confirmed appointments may be changed.',
      );
    if (
      !this.admin(membership) &&
      input.professionalId !== current.professionalId
    )
      throw new ForbiddenException(
        'Members cannot reassign an appointment to another professional.',
      );
    if (!this.admin(membership) && input.clientId !== current.clientId) {
      const client = await this.clients.findOne({
        where: { id: input.clientId, organizationId },
      });
      if (
        !client ||
        !client.responsibleProfessionalId ||
        !(await this.isResponsible(
          organizationId,
          client.responsibleProfessionalId,
          userId,
        ))
      )
        throw new NotFoundException('Client not found.');
    }
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrganizationSchedule(manager, organizationId);
      const latest = await manager
        .getRepository(BarberAppointment)
        .findOne({ where: { id, organizationId } });
      if (!latest) throw new NotFoundException('Appointment not found.');
      await this.requireAppointmentWrite(latest, userId, membership, manager);
      if (!ACTIVE_STATUSES.includes(latest.status))
        throw new ConflictException(
          'Only pending or confirmed appointments may be changed.',
        );
      if (
        !this.admin(membership) &&
        input.professionalId !== latest.professionalId
      )
        throw new ForbiddenException(
          'Members cannot reassign an appointment to another professional.',
        );
      const item = await this.buildAppointment(
        manager,
        organizationId,
        latest.createdByUserId,
        input,
        id,
      );
      item.status = latest.status;
      if (latest.bookingPendingUntil) {
        item.bookingPendingUntil = new Date(
          Math.min(
            latest.bookingPendingUntil.getTime(),
            item.startsAt.getTime(),
          ),
        );
      }
      if (item.serviceId === latest.serviceId)
        item.priceCentsSnapshot = latest.priceCentsSnapshot;
      const rescheduled =
        item.startsAt.getTime() !== latest.startsAt.getTime() ||
        item.professionalId !== latest.professionalId;
      const changed =
        rescheduled ||
        item.clientId !== latest.clientId ||
        item.serviceId !== latest.serviceId ||
        item.notes !== latest.notes ||
        item.endsAt.getTime() !== latest.endsAt.getTime() ||
        item.priceCentsSnapshot !== latest.priceCentsSnapshot;
      if (!changed) return latest;
      const saved = await manager.getRepository(BarberAppointment).save(item);
      await this.notificationEvents.record(
        manager,
        saved,
        rescheduled ? 'RESCHEDULED' : 'UPDATED',
        rescheduled ? latest.startsAt : undefined,
      );
      return saved;
    });
  }

  async changeAppointmentStatus(
    organizationId: string,
    id: string,
    userId: string,
    membership: OrganizationMembership,
    status: string,
    includeReservation = false,
  ) {
    if (includeReservation && !['CONFIRMED', 'CANCELLED'].includes(status))
      throw new BadRequestException(
        'Only confirmation and cancellation support the entire reservation.',
      );
    const item = await this.findAppointment(organizationId, id);
    await this.requireAppointmentWrite(item, userId, membership);
    const allowed: Record<string, string[]> = {
      PENDING: ['CONFIRMED', 'CANCELLED'],
      CONFIRMED: ['COMPLETED', 'CANCELLED', 'NO_SHOW'],
    };
    if (!allowed[item.status]?.includes(status))
      throw new ConflictException(
        `Appointment cannot transition from ${item.status} to ${status}.`,
      );
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrganizationSchedule(manager, organizationId);
      const latest = await manager
        .getRepository(BarberAppointment)
        .findOne({ where: { id, organizationId } });
      if (!latest) throw new NotFoundException('Appointment not found.');
      await this.requireAppointmentWrite(latest, userId, membership, manager);
      if (!allowed[latest.status]?.includes(status))
        throw new ConflictException(
          `Appointment cannot transition from ${latest.status} to ${status}.`,
        );
      if (includeReservation) {
        const members = await manager
          .getRepository(BarberAppointment)
          .createQueryBuilder('appointment')
          .innerJoin(
            'public_booking_records',
            'entry',
            "entry.organization_id=appointment.organization_id AND entry.appointment_id=appointment.id AND entry.module_key='barber'",
          )
          .innerJoin(
            'public_booking_records',
            'seed',
            'seed.organization_id=entry.organization_id AND seed.module_key=entry.module_key AND seed.appointment_id=:id AND coalesce(seed.root_id,seed.id)=coalesce(entry.root_id,entry.id)',
            { id },
          )
          .where('appointment.organization_id=:organizationId', {
            organizationId,
          })
          .andWhere(ACTIVE_APPOINTMENT, { statuses: ACTIVE_STATUSES })
          .orderBy('entry.item_position', 'ASC')
          .getMany();
        for (const member of members)
          await this.requireAppointmentWrite(
            member,
            userId,
            membership,
            manager,
          );
        for (const member of members) {
          if (member.status === status) continue;
          if (!allowed[member.status]?.includes(status))
            throw new ConflictException(
              'One service cannot transition to the requested status.',
            );
          member.status = status;
          member.bookingPendingUntil = null;
          const saved = await manager
            .getRepository(BarberAppointment)
            .save(member);
          await this.notificationEvents.record(manager, saved, status);
        }
        if (members.length)
          return members.find((member) => member.id === id) ?? members[0];
      }
      if (status === 'NO_SHOW') {
        const [{ time }] = await manager.query<{ time: Date }[]>(
          'SELECT statement_timestamp() AS time',
        );
        if (time < latest.endsAt)
          throw new ConflictException(
            'An absence can only be recorded after the scheduled end.',
          );
        latest.noShowAt = time;
        latest.noShowByUserId = userId;
      }
      latest.status = status;
      latest.bookingPendingUntil = null;
      const saved = await manager.getRepository(BarberAppointment).save(latest);
      await this.notificationEvents.record(manager, saved, status);
      return saved;
    });
  }

  async dashboard(
    organizationId: string,
    userId: string,
    membership: OrganizationMembership,
  ) {
    const readableProfessionalIds = await this.readableProfessionalIds(
      organizationId,
      userId,
      membership,
    );
    const timeZone = await this.timezone(organizationId);
    const now = new Date();
    const local = instantToLocalDateTime(now, timeZone);
    const start = localDateTimeToInstant(local.date, '00:00', timeZone);
    const next = new Date(
      Date.UTC(
        Number(local.date.slice(0, 4)),
        Number(local.date.slice(5, 7)) - 1,
        Number(local.date.slice(8, 10)) + 1,
      ),
    );
    const nextDate = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
    const end = localDateTimeToInstant(nextDate, '00:00', timeZone);
    const countToday = (status?: string) => {
      const query = this.appointments
        .createQueryBuilder('appointment')
        .where('appointment.organization_id = :organizationId', {
          organizationId,
        })
        .andWhere(
          'appointment.starts_at >= :start AND appointment.starts_at < :end',
          { start, end },
        );
      this.restrictAppointmentQuery(query, readableProfessionalIds);
      if (status) query.andWhere(`(${EFFECTIVE_STATUS}) = :status`, { status });
      return query.getCount();
    };
    const upcomingQuery = this.appointments
      .createQueryBuilder('appointment')
      .where('appointment.organization_id = :organizationId', {
        organizationId,
      })
      .andWhere('appointment.starts_at > :end', { end })
      .andWhere(ACTIVE_APPOINTMENT, { statuses: ACTIVE_STATUSES })
      .orderBy('appointment.starts_at', 'ASC')
      .take(8);
    this.restrictAppointmentQuery(upcomingQuery, readableProfessionalIds);
    const [
      today,
      upcoming,
      pending,
      confirmed,
      completed,
      cancelled,
      expired,
      noShow,
    ] = await Promise.all([
      countToday(),
      upcomingQuery.getMany(),
      countToday('PENDING'),
      countToday('CONFIRMED'),
      countToday('COMPLETED'),
      countToday('CANCELLED'),
      countToday('EXPIRED'),
      countToday('NO_SHOW'),
    ]);
    return {
      date: local.date,
      timeZone,
      today,
      upcoming,
      counts: { pending, confirmed, completed, cancelled, expired, noShow },
    };
  }
}
