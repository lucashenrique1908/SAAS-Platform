import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { BarberAppointment, BarberClient } from '../barber/barber.entities.js';
import { BarberNotificationEventsService } from '../barber/barber-notification-events.service.js';
import { BarberSchedulingService } from '../barber/barber-scheduling.service.js';
import {
  appointmentDateTimeToInstant,
  instantToLocalDateTime,
} from '../barber/barber-time.utils.js';
import type {
  PublicBookingCombinationDto,
  PublicBookingContactDto,
  PublicBookingVerifyDto,
  PublicBookingRecoveryDto,
  PublicBookingCreateDto,
  PublicBookingRescheduleDto,
  PublicBookingSettingsDto,
  PublicBookingSlotDto,
  PublicBookingTimeDto,
} from './public-booking.dto.js';

import { PublicBookingIdentityService } from './public-booking-identity.service.js';
import { suggestBookingCombinations } from './booking-combinations.js';

type Page = PublicBookingSettingsDto;
type Context = {
  organizationId: string;
  organizationName: string;
  timezone: string;
  module: string;
};
type PublishedContext = Context & { page: Page };
type Service = {
  id: string;
  name: string;
  priceCents: number;
  durationMinutes: number;
};
type Professional = { id: string; name: string };
type Booking = {
  id: string;
  appointmentId: string;
  phoneHash: string;
  requestHash: string;
  status: string;
};
const active = ['PENDING', 'CONFIRMED'];
const columns = `enabled,confirmation,min_lead_minutes AS "minLeadMinutes",
  min_cancel_minutes AS "minCancelMinutes",min_reschedule_minutes AS "minRescheduleMinutes",
  service_ids AS "serviceIds",professional_ids AS "professionalIds",
  allow_cancel AS "allowCancel",allow_reschedule AS "allowReschedule",display_name AS "displayName",
  description,contact,logo_url AS "logoUrl",accent_color AS "accentColor",
  confirmation_message AS "confirmationMessage",social_links AS "socialLinks",professional_choice AS "professionalChoice"`;
const defaults: Page = {
  enabled: false,
  confirmation: 'AUTO',
  minLeadMinutes: 0,
  minCancelMinutes: 0,
  minRescheduleMinutes: 0,
  serviceIds: [],
  professionalIds: [],
  allowCancel: false,
  allowReschedule: false,
  displayName: '',
  description: '',
  contact: '',
  logoUrl: '',
  accentColor: '#1D4ED8',
  confirmationMessage: '',
  socialLinks: [],
  professionalChoice: 'REQUIRED',
};

const unavailable = () => new NotFoundException('Agendamento indisponível.');
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');

export function hasBookingLeadTime(
  instant: Date,
  minutes = 0,
  now = Date.now(),
) {
  return instant.getTime() >= now + minutes * 60_000;
}

export function normalizeBookingPhone(text: string) {
  if (!/^[+\d\s().-]+$/.test(text))
    throw new BadRequestException('Indique um número de telefone válido.');
  let value = text.replace(/[\s().-]/g, '');
  if (value.startsWith('00')) value = '+' + value.slice(2);
  if (/^\d{9}$/.test(value)) value = '+351' + value;
  if (!/^\+[1-9]\d{7,14}$/.test(value))
    throw new BadRequestException(
      'Use um número português ou inclua o indicativo internacional.',
    );
  return value;
}

@Injectable()
export class BarberBookingSource {
  constructor(
    private readonly scheduling: BarberSchedulingService,
    private readonly notifications: BarberNotificationEventsService,
  ) {}

  async catalog(manager: EntityManager, organization: string) {
    const services = await manager.query<Service[]>(
      `
      SELECT id,name,price_cents AS "priceCents",duration_minutes AS "durationMinutes"
      FROM barber_services WHERE organization_id=$1 AND is_active ORDER BY name,id
    `,
      [organization],
    );
    const professionals = await manager.query<Professional[]>(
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
    previous?: BarberAppointment,
    holdUntil?: Date,
    movingIds: readonly string[] = [],
  ) {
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

  async cancel(manager: EntityManager, appointment: BarberAppointment) {
    appointment.status = 'CANCELLED';
    appointment.bookingPendingUntil = null;
    const saved = await manager
      .getRepository(BarberAppointment)
      .save(appointment);
    await this.notifications.record(manager, saved, 'CANCELLED');
    return saved;
  }
}

@Injectable()
export class PublicBookingService {
  constructor(
    private readonly data: DataSource,
    private readonly barber: BarberBookingSource,
    private readonly identity: PublicBookingIdentityService,
  ) {}

  private source(module: string) {
    if (module !== 'barber') throw unavailable();
    return this.barber;
  }

  private async context(
    manager: EntityManager,
    slug: string,
    module: string,
    lock = false,
  ) {
    this.source(module);
    const [context] = await manager.query<Omit<Context, 'module'>[]>(
      `
      SELECT o.id AS "organizationId",o.name AS "organizationName",
        coalesce(p.timezone,'Europe/Lisbon') AS timezone
      FROM organizations o JOIN organization_modules m ON m.organization_id=o.id
      LEFT JOIN barber_business_profiles p ON p.organization_id=o.id
      WHERE o.slug=$1 AND o.is_active AND m.key=$2 AND m.enabled
      ${lock ? 'FOR SHARE OF o,m' : ''}
    `,
      [slug, module],
    );
    if (!context) throw unavailable();
    return { ...context, module };
  }

  private async page(manager: EntityManager, context: Context, lock = false) {
    const [page] = await manager.query<Page[]>(
      `SELECT ${columns} FROM public_booking_pages
       WHERE organization_id=$1 AND module_key=$2 ${lock ? 'FOR SHARE' : ''}`,
      [context.organizationId, context.module],
    );
    return page;
  }

  private async published(
    manager: EntityManager,
    slug: string,
    module: string,
    lock = false,
  ) {
    const context = await this.context(manager, slug, module, lock);
    const page = await this.page(manager, context, lock);
    if (!page?.enabled) throw unavailable();
    return { ...context, page };
  }

  async settings(slug: string, module: string) {
    const context = await this.context(this.data.manager, slug, module);
    return {
      page: (await this.page(this.data.manager, context)) ?? defaults,
      catalog: await this.source(module).catalog(
        this.data.manager,
        context.organizationId,
      ),
    };
  }

  async configure(
    slug: string,
    module: string,
    input: PublicBookingSettingsDto,
  ) {
    const socialLinks = input.socialLinks?.map(({ label, url }) => {
      const title = label.trim();
      let link: URL;
      try {
        link = new URL(url.trim());
      } catch {
        throw new BadRequestException('Use URLs HTTPS para as redes sociais.');
      }
      if (
        !title ||
        link.protocol !== 'https:' ||
        link.username ||
        link.password
      )
        throw new BadRequestException(
          'Indique um nome e um URL HTTPS para cada rede social.',
        );
      return { label: title, url: link.href };
    });
    if (input.logoUrl) {
      let url: URL;
      try {
        url = new URL(input.logoUrl);
      } catch {
        throw new BadRequestException('Use um URL HTTPS para o logótipo.');
      }
      if (url.protocol !== 'https:' || url.password || url.username)
        throw new BadRequestException('Use um URL HTTPS para o logótipo.');
    }
    const serviceIds = [
      ...new Set(input.serviceIds.map((id) => id.toLowerCase())),
    ];
    const professionalIds = [
      ...new Set(input.professionalIds.map((id) => id.toLowerCase())),
    ];
    return this.data.transaction(async (manager) => {
      const context = await this.context(manager, slug, module, true);
      const catalog = await this.source(module).catalog(
        manager,
        context.organizationId,
      );
      if (
        !serviceIds.every((id) =>
          catalog.services.some((item) => item.id === id),
        ) ||
        !professionalIds.every((id) =>
          catalog.professionals.some((item) => item.id === id),
        )
      )
        throw new BadRequestException(
          'Selecione recursos ativos da organização.',
        );
      const hasPair = catalog.associations.some(
        (pair) =>
          serviceIds.includes(pair.serviceId) &&
          professionalIds.includes(pair.professionalId),
      );
      if (input.enabled && !hasPair)
        throw new BadRequestException(
          'Selecione pelo menos um serviço com um profissional associado.',
        );
      await manager.query(
        `
        INSERT INTO public_booking_pages (organization_id,module_key,enabled,confirmation,min_lead_minutes,max_lead_days,
          service_ids,professional_ids,allow_cancel,allow_reschedule,display_name,description,contact,logo_url,accent_color,confirmation_message,min_cancel_minutes,min_reschedule_minutes,social_links,professional_choice)
        VALUES ($1,$2,$3,$4,$5,90,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,coalesce($18::jsonb,'[]'::jsonb),coalesce($19,'REQUIRED'))
        ON CONFLICT (organization_id,module_key) DO UPDATE SET
          enabled=excluded.enabled,confirmation=excluded.confirmation,min_lead_minutes=excluded.min_lead_minutes,
          social_links=coalesce($18::jsonb,public_booking_pages.social_links),
          professional_choice=coalesce($19,public_booking_pages.professional_choice),
          max_lead_days=excluded.max_lead_days,service_ids=excluded.service_ids,professional_ids=excluded.professional_ids,
          min_cancel_minutes=excluded.min_cancel_minutes,min_reschedule_minutes=excluded.min_reschedule_minutes,allow_cancel=excluded.allow_cancel,allow_reschedule=excluded.allow_reschedule,
          display_name=excluded.display_name,description=excluded.description,contact=excluded.contact,
          logo_url=excluded.logo_url,accent_color=excluded.accent_color,confirmation_message=excluded.confirmation_message
      `,
        [
          context.organizationId,
          module,
          input.enabled,
          input.confirmation,
          input.minLeadMinutes,
          serviceIds,
          professionalIds,
          input.allowCancel,
          input.allowReschedule,
          input.displayName.trim(),
          input.description.trim(),
          input.contact.trim(),
          input.logoUrl.trim(),
          input.accentColor,
          input.confirmationMessage.trim(),
          input.minCancelMinutes ?? 0,
          input.minRescheduleMinutes ?? 0,
          socialLinks ? JSON.stringify(socialLinks) : null,
          input.professionalChoice ?? null,
        ],
      );
      return { success: true };
    });
  }

  async catalog(slug: string, module: string) {
    const context = await this.published(this.data.manager, slug, module);
    const { page } = context;
    const { services, professionals, associations } = await this.source(
      module,
    ).catalog(this.data.manager, context.organizationId);
    const permitted = associations.filter(
      (row) =>
        page.serviceIds.includes(row.serviceId) &&
        page.professionalIds.includes(row.professionalId),
    );
    return {
      name: page.displayName || context.organizationName,
      description: page.description,
      contact: page.contact,
      socialLinks: page.socialLinks,
      professionalChoice: page.professionalChoice,
      logoUrl: page.logoUrl,
      accentColor: page.accentColor,
      confirmation: page.confirmation,
      minLeadMinutes: page.minLeadMinutes,
      minCancelMinutes: page.minCancelMinutes,
      minRescheduleMinutes: page.minRescheduleMinutes,
      availableFrom: instantToLocalDateTime(new Date(), context.timezone).date,
      allowCancel: page.allowCancel,
      allowReschedule: page.allowReschedule,
      services: services.filter((row) =>
        permitted.some((pair) => pair.serviceId === row.id),
      ),
      professionals: professionals.filter((row) =>
        permitted.some((pair) => pair.professionalId === row.id),
      ),
      associations: permitted,
    };
  }

  private checkResources(
    context: PublishedContext,
    input: PublicBookingSlotDto,
  ) {
    if (
      !context.page.serviceIds.includes(input.serviceId.toLowerCase()) ||
      !context.page.professionalIds.includes(input.professionalId.toLowerCase())
    )
      throw unavailable();
  }

  private appointmentInstant(
    context: PublishedContext,
    input: PublicBookingTimeDto,
  ) {
    const instant = appointmentDateTimeToInstant(
      input.date,
      input.startTime,
      context.timezone,
    );
    if (!hasBookingLeadTime(instant, context.page.minLeadMinutes))
      throw new BadRequestException('Horário fora do período disponível.');
    return instant;
  }

  async availability(
    slug: string,
    module: string,
    input: PublicBookingSlotDto,
  ) {
    const context = await this.published(this.data.manager, slug, module);
    this.checkResources(context, input);
    const day = instantToLocalDateTime(new Date(), context.timezone).date;
    if (input.date < day) return [];
    const slots = await this.source(module).availability(context, input);
    return slots.filter((slot) =>
      hasBookingLeadTime(new Date(slot.startsAt), context.page.minLeadMinutes),
    );
  }

  async combinations(
    slug: string,
    module: string,
    input: PublicBookingCombinationDto,
  ) {
    const context = await this.published(this.data.manager, slug, module);
    const source = this.source(module);
    const day = instantToLocalDateTime(new Date(), context.timezone).date;
    if (input.date < day) return [];
    const { services, associations } = await source.catalog(
      this.data.manager,
      context.organizationId,
    );
    const candidates = await Promise.all(
      input.items.map(async (selection) => {
        const item = {
          date: input.date,
          serviceId: selection.serviceId.toLowerCase(),
          professionalId:
            context.page.professionalChoice === 'AUTO'
              ? undefined
              : selection.professionalId?.toLowerCase(),
        };
        if (
          !context.page.serviceIds.includes(item.serviceId) ||
          (item.professionalId &&
            !context.page.professionalIds.includes(item.professionalId))
        )
          throw unavailable();
        if (
          !item.professionalId &&
          context.page.professionalChoice === 'REQUIRED'
        )
          throw new BadRequestException(
            'Selecione um profissional para cada serviço.',
          );
        const service = services.find((row) => row.id === item.serviceId);
        if (
          !service ||
          !associations.some(
            (pair) =>
              pair.serviceId === item.serviceId &&
              (!item.professionalId ||
                pair.professionalId === item.professionalId),
          )
        )
          return [];
        const slots = await source.availability(context, item);
        return slots
          .filter((slot) =>
            hasBookingLeadTime(
              new Date(slot.startsAt),
              context.page.minLeadMinutes,
            ),
          )
          .map((slot) => ({
            ...slot,
            date: input.date,
            serviceId: service.id,
            serviceName: service.name,
            priceCents: service.priceCents,
          }));
      }),
    );
    return suggestBookingCombinations(
      candidates,
      context.page.professionalChoice === 'AUTO' ||
        !input.items[0].professionalId,
    );
  }

  private async assignProfessional(
    manager: EntityManager,
    context: PublishedContext,
    input: PublicBookingTimeDto,
    excludingIds: readonly string[] = [],
  ): Promise<PublicBookingTimeDto> {
    if (context.page.professionalChoice !== 'AUTO') return input;
    const source = this.source(context.module);
    const candidates = await source.availability(
      context,
      { date: input.date, serviceId: input.serviceId, excludingIds },
      manager,
    );
    const preferred = candidates
      .filter((slot) => slot.startTime === input.startTime)
      .sort((a, b) => a.professionalId.localeCompare(b.professionalId))[0];
    if (!preferred)
      throw new ConflictException('O horário deixou de estar disponível.');
    return {
      serviceId: input.serviceId,
      professionalId: preferred.professionalId,
      date: input.date,
      startTime: input.startTime,
    };
  }

  private async quota(
    manager: EntityManager,
    organization: string,
    phoneHash: string,
    date: string,
    excluding?: string,
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [`public-booking-count:${organization}:${phoneHash}:${date}`],
    );
    const [row] = await manager.query<{ count: number }[]>(
      `
      SELECT count(DISTINCT coalesce(root_id,id))::int AS count FROM public_booking_records
      WHERE organization_id=$1 AND phone_hash=$2 AND local_day=$3 AND status IN ('PENDING','CONFIRMED')
        AND NOT EXISTS (
          SELECT 1 FROM barber_appointments a
          WHERE public_booking_records.module_key='barber' AND public_booking_records.status='PENDING'
            AND a.organization_id=$1 AND a.id=public_booking_records.appointment_id
            AND a.booking_pending_until <= statement_timestamp()
        )
        AND ($4::uuid IS NULL OR coalesce(root_id,id)<>$4)
    `,
      [organization, phoneHash, date, excluding ?? null],
    );
    if (row.count >= 2)
      throw new ConflictException(
        'Não foi possível reservar este horário. Escolha outra data ou contacte a empresa.',
      );
  }

  private response(
    context: PublishedContext,
    appointment: BarberAppointment,
    token?: string,
  ) {
    return {
      status: appointment.status,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      service: appointment.serviceNameSnapshot,
      serviceId: appointment.serviceId,
      professionalId: appointment.professionalId,
      professional: appointment.professionalNameSnapshot,
      date: instantToLocalDateTime(appointment.startsAt, context.timezone).date,
      startTime: instantToLocalDateTime(appointment.startsAt, context.timezone)
        .time,
      message:
        appointment.status === 'EXPIRED'
          ? 'O pedido de agendamento expirou.'
          : appointment.status === 'CANCELLED'
            ? 'O agendamento foi cancelado.'
            : context.page.confirmationMessage ||
              (appointment.status === 'PENDING'
                ? 'Pedido recebido. A empresa irá confirmar.'
                : 'O agendamento foi registado.'),
      allowCancel:
        context.page.allowCancel &&
        active.includes(appointment.status) &&
        hasBookingLeadTime(appointment.startsAt, context.page.minCancelMinutes),
      allowReschedule:
        context.page.allowReschedule &&
        active.includes(appointment.status) &&
        hasBookingLeadTime(
          appointment.startsAt,
          context.page.minRescheduleMinutes,
        ),
      ...(token ? { token } : {}),
    };
  }

  async startVerification(
    slug: string,
    module: string,
    input: PublicBookingContactDto,
  ) {
    const { organizationId } = await this.published(
      this.data.manager,
      slug,
      module,
    );
    return this.identity.start(organizationId, module, {
      phone: normalizeBookingPhone(input.phone),
      email: input.email,
    });
  }

  async verifyContact(
    slug: string,
    module: string,
    input: PublicBookingVerifyDto,
  ) {
    const { organizationId } = await this.published(
      this.data.manager,
      slug,
      module,
    );
    return this.identity.verify(
      organizationId,
      module,
      input.flow,
      input.channel,
      input.code,
    );
  }

  async book(slug: string, module: string, input: PublicBookingCreateDto) {
    this.identity.assertAvailable();
    const phone = normalizeBookingPhone(input.phone);
    const name = input.name.trim();
    if (!name) throw new BadRequestException('Indique o seu nome.');
    return this.data.transaction(async (manager) => {
      const context = await this.published(manager, slug, module, true);
      const source = this.source(module);
      await source.lock(manager, context.organizationId);
      const phoneHash = hash(context.organizationId + ':' + phone);
      const email = input.email;
      const verifiedIdentity = await this.identity.requireVerified(
        manager,
        context.organizationId,
        module,
        { phone, email },
        input.verificationFlow,
      );
      const requestHash = hash(
        JSON.stringify([
          name,
          phone,
          email,
          input.serviceId.toLowerCase(),
          input.professionalId.toLowerCase(),
          input.date,
          input.startTime,
          ...(input.additionalItems ?? []).map((item) => [
            item.serviceId.toLowerCase(),
            item.professionalId.toLowerCase(),
            item.date,
            item.startTime,
          ]),
        ]),
      );
      const [prior] = await manager.query<Booking[]>(
        `
        SELECT id, appointment_id AS "appointmentId", request_hash AS "requestHash"
        FROM public_booking_records WHERE organization_id=$1 AND module_key=$2 AND request_key=$3 AND root_id IS NULL
      `,
        [context.organizationId, module, input.requestKey],
      );
      const appointments = manager.getRepository(BarberAppointment);
      if (prior) {
        if (prior.requestHash !== requestHash)
          throw new ConflictException('Este pedido já foi utilizado.');
        const appointment = await appointments.findOneBy({
          organizationId: context.organizationId,
          id: prior.appointmentId,
        });
        if (!appointment) throw unavailable();
        return this.bookingResponse(manager, context, prior.id, [appointment]);
      }
      const requested = await Promise.all(
        [input, ...(input.additionalItems ?? [])].map((item) =>
          this.assignProfessional(manager, context, item),
        ),
      );
      for (const item of requested) {
        this.checkResources(context, item);
        this.appointmentInstant(context, item);
      }
      for (const date of [
        ...new Set(requested.map((item) => item.date)),
      ].sort())
        await this.quota(manager, context.organizationId, phoneHash, date);
      const clients = manager.getRepository(BarberClient);
      const client = await clients.save(
        clients.create({
          organizationId: context.organizationId,
          fullName: name,
          phone,
          email,
          responsibleProfessionalId: requested[0].professionalId,
        }),
      );
      const token = randomBytes(32).toString('base64url');
      const items: BarberAppointment[] = [];
      let rootId: string | null = null;
      for (const [position, item] of requested.entries()) {
        const previous = items.at(-1);
        const appointment = await source.write(
          manager,
          context,
          item,
          client.id,
          undefined,
          items[0]?.bookingPendingUntil ?? undefined,
        );
        if (previous && appointment.startsAt < previous.endsAt)
          throw new ConflictException(
            'Os serviços devem decorrer pela ordem escolhida e sem sobreposição.',
          );
        await this.checkPhoneConflict(manager, context, phoneHash, appointment);
        items.push(appointment);
        const [row]: { id: string }[] = await manager.query<{ id: string }[]>(
          `
        INSERT INTO public_booking_records (organization_id,module_key,appointment_id,phone_hash,local_day,
         status,token_hash,request_key,request_hash,expires_at,root_id,item_position,verified_identity_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id
      `,
          [
            context.organizationId,
            module,
            appointment.id,
            phoneHash,
            item.date,
            appointment.status,
            hash(
              position === 0 ? token : randomBytes(32).toString('base64url'),
            ),
            position === 0 ? input.requestKey : randomUUID(),
            requestHash,
            appointment.startsAt,
            rootId,
            position,
            verifiedIdentity,
          ],
        );
        rootId ??= row.id;
      }
      if (!rootId) throw unavailable();
      return this.bookingResponse(manager, context, rootId, items, token);
    });
  }

  private async checkPhoneConflict(
    manager: EntityManager,
    context: PublishedContext,
    phoneHash: string,
    appointment: BarberAppointment,
  ) {
    const [existing] = await manager.query<{ id: string }[]>(
      `
      SELECT a.id FROM public_booking_records b JOIN barber_appointments a
        ON a.organization_id=b.organization_id AND a.id=b.appointment_id
      WHERE b.organization_id=$1 AND b.module_key=$2 AND b.phone_hash=$3 AND a.id<>$4
        AND a.starts_at < $5 AND a.ends_at > $6
        AND (a.status='CONFIRMED' OR (a.status='PENDING' AND
          (a.booking_pending_until IS NULL OR a.booking_pending_until > statement_timestamp())))
      LIMIT 1
    `,
      [
        context.organizationId,
        context.module,
        phoneHash,
        appointment.id,
        appointment.endsAt,
        appointment.startsAt,
      ],
    );
    if (existing)
      throw new ConflictException(
        'Já existe um atendimento neste horário para este contacto.',
      );
  }

  async recover(slug: string, module: string, input: PublicBookingRecoveryDto) {
    this.identity.assertAvailable();
    const context = await this.published(this.data.manager, slug, module);
    const digest = this.identity.recoveryEmailDigest(
      context.organizationId,
      module,
      input.email,
    );
    const frontend = process.env.FRONTEND_BASE_URL;
    const token = randomBytes(32).toString('base64url');
    if (!frontend) return { accepted: true };
    const link = new URL(
      `/agendar/${encodeURIComponent(slug)}/${encodeURIComponent(module)}`,
      frontend,
    );
    link.hash = `gerir=${token}`;
    await this.data.transaction(async (manager) => {
      const [record] = await manager.query<{ id: string }[]>(
        `
        SELECT root.id FROM public_booking_records root
        JOIN public_booking_verifications v ON v.id=root.verified_identity_id
          AND v.organization_id=root.organization_id AND v.module_key=root.module_key
        WHERE root.organization_id=$1 AND root.module_key=$2 AND root.id=$3 AND root.root_id IS NULL
          AND root.revoked_at IS NULL AND (root.last_recovery_at IS NULL
            OR root.last_recovery_at < statement_timestamp()-interval '1 minute')
          AND v.email_verified_at IS NOT NULL AND v.email_digest=$4
          AND EXISTS (
            SELECT 1 FROM public_booking_records r JOIN barber_appointments a
              ON a.organization_id=r.organization_id AND a.id=r.appointment_id
            WHERE coalesce(r.root_id,r.id)=root.id AND r.expires_at>statement_timestamp()
              AND (a.status='CONFIRMED' OR (a.status='PENDING' AND
                (a.booking_pending_until IS NULL OR a.booking_pending_until>statement_timestamp())))
          ) FOR UPDATE OF root
      `,
        [context.organizationId, module, input.reference, digest],
      );
      if (!record) return;
      try {
        await this.identity.sendRecoveryLink(input.email, link.href);
      } catch {
        return;
      }
      await manager.query(
        `
        UPDATE public_booking_records SET token_hash=$1,last_recovery_at=statement_timestamp()
        WHERE organization_id=$2 AND module_key=$3 AND id=$4
      `,
        [hash(token), context.organizationId, module, record.id],
      );
    });
    return { accepted: true };
  }

  private async bookingItems(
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

  private async bookingResponse(
    manager: EntityManager,
    context: PublishedContext,
    rootId: string,
    fallback: BarberAppointment[],
    token?: string,
  ) {
    const items = await this.bookingItems(manager, context, rootId);
    const appointments = items.length ? items : fallback;
    const representative =
      appointments.find((item) => active.includes(item.status)) ??
      appointments[0];
    const main = {
      ...this.response(context, representative, token),
      reference: rootId,
    };
    if (appointments.length === 1) return main;
    return {
      ...main,
      status: appointments.every(
        (item) => item.status === representative.status,
      )
        ? representative.status
        : 'MIXED',
      priceCents: appointments.reduce(
        (sum, item) => sum + item.priceCentsSnapshot,
        0,
      ),
      items: appointments.map((item) => ({
        ...this.response(context, item),
        id: item.id,
        priceCents: item.priceCentsSnapshot,
        durationMinutes: item.durationMinutesSnapshot,
      })),
    };
  }

  private async authorized(
    manager: EntityManager,
    context: PublishedContext,
    token: string,
    lock = false,
  ) {
    const [record] = await manager.query<Booking[]>(
      `
      SELECT root.id,root.appointment_id AS "appointmentId",root.phone_hash AS "phoneHash",root.status
      FROM public_booking_records root
      WHERE root.organization_id=$1 AND root.module_key=$2 AND root.token_hash=$3
        AND root.root_id IS NULL AND root.revoked_at IS NULL
        AND EXISTS (
          SELECT 1 FROM public_booking_records r JOIN barber_appointments a
            ON a.organization_id=r.organization_id AND a.id=r.appointment_id
          WHERE coalesce(r.root_id,r.id)=root.id AND r.expires_at>statement_timestamp()
            AND (a.status='CONFIRMED' OR (a.status='PENDING' AND
              (a.booking_pending_until IS NULL OR a.booking_pending_until>statement_timestamp())))
        ) ${lock ? 'FOR UPDATE OF root' : ''}
    `,
      [context.organizationId, context.module, hash(token)],
    );
    if (!record) throw unavailable();
    const items = await this.bookingItems(manager, context, record.id);
    return { record, items };
  }

  async inspect(slug: string, module: string, token: string) {
    const context = await this.published(this.data.manager, slug, module);
    const { record, items } = await this.authorized(
      this.data.manager,
      context,
      token,
    );
    return this.bookingResponse(this.data.manager, context, record.id, items);
  }

  cancel(slug: string, module: string, token: string, itemId?: string) {
    return this.data.transaction(async (manager) => {
      const context = await this.published(manager, slug, module, true);
      const source = this.source(module);
      await source.lock(manager, context.organizationId);
      const { record, items } = await this.authorized(
        manager,
        context,
        token,
        true,
      );
      const selected = items.filter(
        (item) =>
          active.includes(item.status) && (!itemId || item.id === itemId),
      );
      if (
        !context.page.allowCancel ||
        !selected.length ||
        selected.some(
          (item) =>
            !hasBookingLeadTime(item.startsAt, context.page.minCancelMinutes),
        )
      )
        throw new ConflictException('O cancelamento online está indisponível.');
      for (const appointment of selected)
        await source.cancel(manager, appointment);
      return this.bookingResponse(manager, context, record.id, items);
    });
  }

  private async moveAll(
    manager: EntityManager,
    context: PublishedContext,
    source: BarberBookingSource,
    record: Booking,
    items: BarberAppointment[],
    input: PublicBookingRescheduleDto,
  ) {
    const current = items.filter((item) => active.includes(item.status));
    const requested = [input, ...(input.additionalMoves ?? [])];
    if (
      !context.page.allowReschedule ||
      requested.length !== current.length ||
      requested.some((move, position) => move.itemId !== current[position]?.id)
    )
      throw new ConflictException(
        'Confirme o novo horário de todos os serviços ativos, pela ordem da reserva.',
      );
    for (const [position, move] of requested.entries()) {
      const currentItem = current[position];
      if (
        !currentItem.clientId ||
        currentItem.serviceId !== move.serviceId ||
        !hasBookingLeadTime(
          currentItem.startsAt,
          context.page.minRescheduleMinutes,
        )
      )
        throw new ConflictException('Um dos serviços não pode ser remarcado.');
      this.checkResources(context, move);
      this.appointmentInstant(context, move);
    }
    for (const date of [...new Set(requested.map((move) => move.date))].sort())
      await this.quota(
        manager,
        context.organizationId,
        record.phoneHash,
        date,
        record.id,
      );

    const ignored = current.map((item) => item.id);
    const saved: BarberAppointment[] = [];
    for (const [position, move] of requested.entries()) {
      const previous = current[position];
      const clientId = previous.clientId;
      if (!clientId) throw unavailable();
      const item = await source.write(
        manager,
        context,
        await this.assignProfessional(manager, context, move, ignored),
        clientId,
        previous,
        saved[0]?.bookingPendingUntil ?? undefined,
        ignored,
      );
      const preceding = saved.at(-1);
      if (preceding && preceding.endsAt > item.startsAt)
        throw new ConflictException(
          'A nova combinação tem serviços sobrepostos ou fora da ordem.',
        );
      saved.push(item);
    }
    for (const item of saved)
      await this.checkPhoneConflict(manager, context, record.phoneHash, item);
    return this.bookingResponse(manager, context, record.id, saved);
  }

  reschedule(slug: string, module: string, input: PublicBookingRescheduleDto) {
    return this.data.transaction(async (manager) => {
      const context = await this.published(manager, slug, module, true);
      const source = this.source(module);
      await source.lock(manager, context.organizationId);
      const { record, items } = await this.authorized(
        manager,
        context,
        input.token,
        true,
      );
      if (input.additionalMoves?.length)
        return this.moveAll(manager, context, source, record, items, input);
      if (!input.itemId && items.length > 1)
        throw new ConflictException('Selecione o serviço a remarcar.');
      const appointment = items.find(
        (item) =>
          (!input.itemId || item.id === input.itemId) &&
          active.includes(item.status),
      );
      if (
        !appointment ||
        !context.page.allowReschedule ||
        !appointment.clientId ||
        !hasBookingLeadTime(
          appointment.startsAt,
          context.page.minRescheduleMinutes,
        )
      )
        throw new ConflictException('A remarcação online está indisponível.');
      this.checkResources(context, input);
      const instant = this.appointmentInstant(context, input);
      if (
        appointment.startsAt.getTime() === instant.getTime() &&
        appointment.professionalId === input.professionalId &&
        appointment.serviceId === input.serviceId
      )
        return this.response(context, appointment);
      if (appointment.serviceId !== input.serviceId)
        throw new ConflictException(
          'Contacte a empresa para alterar o serviço.',
        );
      await this.quota(
        manager,
        context.organizationId,
        record.phoneHash,
        input.date,
        record.id,
      );
      const saved = await source.write(
        manager,
        context,
        await this.assignProfessional(manager, context, input, [
          appointment.id,
        ]),
        appointment.clientId,
        appointment,
      );
      await this.checkPhoneConflict(manager, context, record.phoneHash, saved);
      const position = items.indexOf(appointment);
      const previous = items
        .slice(0, position)
        .filter((item) => active.includes(item.status))
        .at(-1);
      const next = items
        .slice(position + 1)
        .find((item) => active.includes(item.status));
      if (
        (previous &&
          active.includes(previous.status) &&
          previous.endsAt > saved.startsAt) ||
        (next && active.includes(next.status) && next.startsAt < saved.endsAt)
      )
        throw new ConflictException(
          'O novo horário precisa preservar a ordem dos serviços.',
        );
      return this.bookingResponse(manager, context, record.id, [saved]);
    });
  }
}
