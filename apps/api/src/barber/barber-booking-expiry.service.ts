import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { BarberAppointment } from './barber.entities.js';
import { BarberNotificationEventsService } from './barber-notification-events.service.js';

const EXPIRY_SWEEP_INTERVAL_MS = 30_000;

@Injectable()
export class BarberBookingExpiryService
  implements OnModuleInit, OnModuleDestroy
{
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<void>;
  private readonly logger = new Logger(BarberBookingExpiryService.name);

  constructor(
    private readonly data: DataSource,
    private readonly notifications: BarberNotificationEventsService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.active ??= this.sweep()
        .catch(() => this.logger.error('Barber booking expiry sweep failed.'))
        .finally(() => {
          this.active = undefined;
        });
    }, EXPIRY_SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.active;
  }

  async lockAndExpire(manager: EntityManager, organizationId: string) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`barber-scheduling:${organizationId}`],
    );
    const expired = await manager.query<{ id: string }[]>(
      `
      WITH changed AS (
        UPDATE barber_appointments
        SET status = 'EXPIRED', updated_at = statement_timestamp()
        WHERE organization_id = $1 AND status = 'PENDING'
          AND booking_pending_until <= statement_timestamp()
        RETURNING id
      )
      SELECT id FROM changed
    `,
      [organizationId],
    );
    if (expired.length === 0) return;
    const appointments = await manager
      .getRepository(BarberAppointment)
      .findBy(expired.map(({ id }) => ({ organizationId, id })));
    for (const appointment of appointments)
      await this.notifications.record(manager, appointment, 'EXPIRED');
  }

  async sweep() {
    const organizations = await this.data.query<{ organizationId: string }[]>(`
      SELECT organization_id AS "organizationId"
      FROM barber_appointments
      WHERE status = 'PENDING' AND booking_pending_until <= statement_timestamp()
      GROUP BY organization_id
      ORDER BY min(booking_pending_until), organization_id
      LIMIT 25
    `);
    for (const { organizationId } of organizations)
      await this.data.transaction((manager) =>
        this.lockAndExpire(manager, organizationId),
      );
  }
}
