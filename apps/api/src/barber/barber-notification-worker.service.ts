import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import {
  applyBarberProviderEvent,
  lockBarberProviderEvent,
} from './barber-webhook-inbox.js';
import {
  BarberEmailProvider,
  type BarberDelivery,
} from './barber-email-provider.js';
import { BarberNotificationTemplatesService } from './barber-notification-templates.service.js';

interface Job {
  id: string;
  organizationId: string;
  appointmentId: string | null;
  clientId: string | null;
  professionalId: string | null;
  eventType: string;
  eventKey: string;
  appointmentStart: Date | null;
  previousStart: Date | null;
  leaseToken: string;
  attempts: number;
}

interface DeliveryContext {
  email: string | null;
  organization: string;
  customer: string | null;
  professional: string | null;
  service: string | null;
  duration: number | null;
  priceCents: number | null;
  timeZone: string;
  startsAt: Date | null;
  appointmentStatus: string | null;
  sameRecipient: boolean;
  enabled: boolean;
  reminderMinutes: number[];
}

const RETRY_SECONDS = [60, 300, 900];

@Injectable()
export class BarberNotificationWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<void>;
  private readonly logger = new Logger(BarberNotificationWorker.name);

  constructor(
    private readonly data: DataSource,
    private readonly config: ConfigService,
    private readonly provider: BarberEmailProvider,
    private readonly templates: BarberNotificationTemplatesService,
  ) {}

  onModuleInit() {
    if (
      process.env.NODE_ENV === 'test' ||
      this.config.get('BARBER_NOTIFICATION_WORKER') !== 'true'
    )
      return;
    this.timer = setInterval(() => {
      this.active ??= this.processBatch()
        .catch(() => this.logger.error('Barber notification batch failed.'))
        .finally(() => {
          this.active = undefined;
        });
    }, 30_000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.active;
  }

  async processBatch() {
    await this.scheduleDailySummaries();
    const jobs = await this.data.query<Job[]>(`
      WITH candidates AS (
        SELECT id FROM barber_notifications
        WHERE attempts < 4 AND (
          (status = 'QUEUED' AND due_at <= now()) OR
          (status = 'PROCESSING' AND lease_until < now())
        )
        ORDER BY due_at,id LIMIT 10 FOR UPDATE SKIP LOCKED
      ), claimed AS (
        UPDATE barber_notifications n SET status = 'PROCESSING',
          lease_token = gen_random_uuid(), lease_until = now() + interval '10 minutes',
          updated_at = now()
        FROM candidates WHERE n.id = candidates.id RETURNING n.*
      )
      SELECT id, organization_id AS "organizationId", appointment_id AS "appointmentId",
        client_id AS "clientId", professional_id AS "professionalId",
        event_type AS "eventType", event_key AS "eventKey", appointment_start AS "appointmentStart",
        previous_start AS "previousStart", lease_token AS "leaseToken", attempts FROM claimed
    `);
    for (const job of jobs) await this.process(job);
    await this.purgeExpired();
  }

  private async scheduleDailySummaries() {
    await this.data.query(`
      INSERT INTO barber_notifications
        (organization_id,professional_id,event_type,event_key,due_at,appointment_start)
      SELECT s.organization_id,p.id,'PROFESSIONAL_DAILY_SUMMARY',
        concat('daily:',s.organization_id,':',p.id,':',local.clock::date),now(),now()
      FROM barber_notification_settings s
      JOIN organizations o ON o.id = s.organization_id AND o.is_active
      JOIN organization_modules m ON m.organization_id = s.organization_id AND m.key = 'barber' AND m.enabled
      LEFT JOIN barber_business_profiles b ON b.organization_id = s.organization_id
      JOIN barber_professionals p ON p.organization_id = s.organization_id AND p.is_active
      CROSS JOIN LATERAL (SELECT now() AT TIME ZONE coalesce(b.timezone,'Europe/Lisbon') AS clock) local
      WHERE s.enabled AND 'PROFESSIONAL_DAILY_SUMMARY' = ANY(s.event_types)
        AND local.clock::time >= s.daily_summary_time::time
        AND EXISTS (
          SELECT 1 FROM barber_appointments a WHERE a.organization_id = s.organization_id
            AND a.professional_id = p.id AND a.status IN ('PENDING','CONFIRMED')
            AND (a.booking_pending_until IS NULL OR a.booking_pending_until > statement_timestamp())
            AND (a.starts_at AT TIME ZONE coalesce(b.timezone,'Europe/Lisbon'))::date = local.clock::date
        )
      ON CONFLICT (event_key) DO NOTHING
    `);
  }

  private async context(job: Job): Promise<DeliveryContext | undefined> {
    const rows = await this.data.query<DeliveryContext[]>(
      `
      SELECT CASE WHEN $5 LIKE 'CUSTOMER_%' THEN c.email ELSE p.email END AS email,
        o.name AS organization, c.full_name AS customer, p.display_name AS professional,
        a.service_name_snapshot AS service, a.duration_minutes_snapshot AS duration, a.price_cents_snapshot AS "priceCents", coalesce(b.timezone,'Europe/Lisbon') AS "timeZone",
        a.starts_at AS "startsAt",
        CASE WHEN a.status = 'PENDING' AND a.booking_pending_until <= statement_timestamp()
          THEN 'EXPIRED' ELSE a.status END AS "appointmentStatus", s.reminder_minutes AS "reminderMinutes",
        (a.client_id IS NOT DISTINCT FROM $3::uuid AND a.professional_id IS NOT DISTINCT FROM $4::uuid) AS "sameRecipient",
        (o.is_active AND m.enabled AND s.enabled AND $5 = ANY(s.event_types) AND
         ($5 LIKE 'CUSTOMER_%' OR (p.is_active AND (pref.event_types IS NULL OR substring($5 from 14) = ANY(pref.event_types))))) AS enabled
      FROM organizations o
      JOIN barber_notification_settings s ON s.organization_id = o.id
      JOIN organization_modules m ON m.organization_id = o.id AND m.key = 'barber'
      LEFT JOIN barber_business_profiles b ON b.organization_id = o.id
      LEFT JOIN barber_clients c ON c.organization_id = o.id AND c.id = $3
      LEFT JOIN barber_professionals p ON p.organization_id = o.id AND p.id = $4
      LEFT JOIN barber_notification_preferences pref ON pref.organization_id = o.id AND pref.professional_id = $4
      LEFT JOIN barber_appointments a ON a.organization_id = o.id AND a.id = $2
      WHERE o.id = $1
    `,
      [
        job.organizationId,
        job.appointmentId,
        job.clientId,
        job.professionalId,
        job.eventType,
      ],
    );
    return rows[0];
  }

  private async process(job: Job) {
    const context = await this.context(job);
    if (!context?.enabled) return this.complete(job, 'SKIPPED', 'DISABLED');
    if (job.appointmentId && !context.sameRecipient)
      return this.complete(job, 'SKIPPED', 'RECIPIENT_CHANGED');
    const reminderMinutes = Number(job.eventKey.split(':').at(-1));
    if (
      job.eventType.endsWith('REMINDER') &&
      (!context.reminderMinutes.includes(reminderMinutes) ||
        (!!job.appointmentStart &&
          Date.now() -
            (job.appointmentStart.getTime() - reminderMinutes * 60_000) >
            30 * 60_000))
    )
      return this.complete(job, 'CANCELLED', 'REMINDER_EXPIRED_OR_DISABLED');
    if (
      job.eventType.endsWith('REMINDER') &&
      (!context.startsAt ||
        context.startsAt.getTime() !== job.appointmentStart?.getTime() ||
        context.startsAt.getTime() <= Date.now() ||
        !['PENDING', 'CONFIRMED'].includes(context.appointmentStatus ?? '') ||
        (job.eventType.startsWith('CUSTOMER_') &&
          job.eventType !== `CUSTOMER_${context.appointmentStatus}_REMINDER`))
    )
      return this.complete(job, 'CANCELLED', 'APPOINTMENT_CHANGED');
    if (!context.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(context.email)) {
      return this.complete(job, 'SKIPPED', 'NO_VALID_EMAIL');
    }
    const format = new Intl.DateTimeFormat('pt-PT', {
      timeZone: context.timeZone,
      dateStyle: 'short',
      timeStyle: 'short',
    });
    let agenda = '';
    if (job.eventType === 'PROFESSIONAL_DAILY_SUMMARY') {
      const entries = await this.data.query<
        {
          startsAt: Date;
          service: string;
          customer: string;
          duration: number;
          status: string;
        }[]
      >(
        `
        SELECT starts_at AS "startsAt",service_name_snapshot AS service,client_name_snapshot AS customer, duration_minutes_snapshot AS duration, status
        FROM barber_appointments WHERE organization_id = $1 AND professional_id = $2
        AND status IN ('PENDING','CONFIRMED')
        AND (starts_at AT TIME ZONE $3)::date = ($4::timestamptz AT TIME ZONE $3)::date
        ORDER BY starts_at LIMIT 100
      `,
        [
          job.organizationId,
          job.professionalId,
          context.timeZone,
          job.appointmentStart,
        ],
      );
      if (!entries.length) return this.complete(job, 'SKIPPED', 'EMPTY_AGENDA');
      agenda = entries
        .map(
          (entry) =>
            `${format.format(entry.startsAt)} · ${entry.service} · ${entry.customer} · ${entry.duration} min · ${entry.status}`,
        )
        .join('\n');
    }
    const email = await this.templates.render(
      job.organizationId,
      job.eventType,
      {
        organization: context.organization,
        customer: context.customer ?? '',
        professional: context.professional ?? '',
        service: context.service ?? '',
        appointment: job.appointmentStart
          ? format.format(job.appointmentStart)
          : '',
        agenda,
        previousAppointment: job.previousStart
          ? format.format(job.previousStart)
          : '',
        duration: context.duration === null ? '' : `${context.duration} min`,
        price:
          context.priceCents === null
            ? ''
            : new Intl.NumberFormat('pt-PT', {
                style: 'currency',
                currency: 'EUR',
              }).format(context.priceCents / 100),
        status: context.appointmentStatus ?? '',
      },
    );
    if (job.eventType.endsWith('REMINDER')) {
      const active = await this.data.query<Array<{ id: string }>>(
        `SELECT id FROM barber_notifications
         WHERE id = $1 AND lease_token = $2 AND status = 'PROCESSING'`,
        [job.id, job.leaseToken],
      );
      if (!active.length) return;
    }
    let result: BarberDelivery;
    try {
      result = await this.provider.send(
        { to: context.email, ...email },
        `barber-${job.id}`,
      );
    } catch {
      result = { reason: 'PROVIDER_UNAVAILABLE', retryable: true };
    }
    if ('providerId' in result)
      return this.complete(job, 'SENT', null, result.providerId);
    const delay = result.retryable ? RETRY_SECONDS[job.attempts] : undefined;
    return this.complete(
      job,
      delay ? 'QUEUED' : 'FAILED',
      result.reason,
      null,
      delay ? Math.max(delay, result.retryAfterSeconds ?? 0) : undefined,
    );
  }

  private async complete(
    job: Job,
    status: string,
    reason: string | null,
    providerId: string | null = null,
    delay = 0,
  ) {
    const persist = async (manager: Pick<EntityManager, 'query'>) =>
      manager.query(
        `
      WITH finished AS (
        UPDATE barber_notifications SET status = $3, reason = $4, provider_id = $5,
          due_at = CASE WHEN $3 = 'QUEUED' THEN now() + make_interval(secs => $6) ELSE due_at END,
          lease_token = NULL, lease_until = NULL, updated_at = now(), attempts = attempts + 1
        WHERE id = $1 AND lease_token = $2 AND status = 'PROCESSING'
        RETURNING id, attempts
      )
      INSERT INTO barber_notification_attempts (notification_id,attempt,result)
      SELECT id,attempts,coalesce($4,$3) FROM finished WHERE $3 NOT IN ('SKIPPED','CANCELLED')
    `,
        [job.id, job.leaseToken, status, reason, providerId, delay],
      );
    if (!providerId) {
      await persist(this.data);
      return;
    }
    await this.data.transaction(async (manager) => {
      await lockBarberProviderEvent(manager, providerId);
      await persist(manager);
      await applyBarberProviderEvent(manager, providerId);
    });
  }

  private async purgeExpired() {
    await this.data.query(`
      DELETE FROM barber_webhook_inbox WHERE provider_id IN (
        SELECT provider_id FROM barber_webhook_inbox
        WHERE received_at < now() - interval '7 days' LIMIT 500
      )
    `);
    await this.data.query(`
      DELETE FROM barber_notifications WHERE id IN (
        SELECT n.id FROM barber_notifications n
        JOIN barber_notification_settings s ON s.organization_id = n.organization_id
        WHERE n.status NOT IN ('QUEUED','PROCESSING')
          AND n.updated_at < now() - make_interval(days => s.retention_days)
        LIMIT 500
      )
    `);
  }
}
