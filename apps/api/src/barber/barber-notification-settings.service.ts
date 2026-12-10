import { assertWorkspaceBenefit } from '../commerce/entitlements.js';
import { BarberNotificationEventsService } from './barber-notification-events.service.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BarberAppointment, BarberProfessional } from './barber.entities.js';
import {
  NotificationPreferencesDto,
  NotificationSettingsDto,
  PROFESSIONAL_EVENTS,
} from './barber-notification-settings.dto.js';

const settingsColumns = `
 enabled, require_client_email AS "requireClientEmail",
 retention_days AS "retentionDays", event_types AS "eventTypes",
 reminder_minutes AS "reminderMinutes", daily_summary_time AS "dailySummaryTime"`;

@Injectable()
export class BarberNotificationSettingsService {
  constructor(
    private readonly data: DataSource,
    private readonly events: BarberNotificationEventsService,
  ) {}

  async get(organizationId: string): Promise<NotificationSettingsDto> {
    await this.data.query(
      'INSERT INTO barber_notification_settings (organization_id) VALUES ($1) ON CONFLICT (organization_id) DO NOTHING',
      [organizationId],
    );
    const rows = await this.data.query<NotificationSettingsDto[]>(
      `SELECT ${settingsColumns} FROM barber_notification_settings WHERE organization_id = $1`,
      [organizationId],
    );
    return (
      rows[0] ?? {
        enabled: false,
        requireClientEmail: false,
        retentionDays: 90,
        eventTypes: [],
        reminderMinutes: [1440, 60],
        dailySummaryTime: null,
      }
    );
  }

  async update(organizationId: string, input: NotificationSettingsDto) {
    await this.data.transaction(async (manager) => {
      if (input.enabled)
        await assertWorkspaceBenefit(
          manager,
          organizationId,
          'barber-notifications',
        );
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`barber-scheduling:${organizationId}`],
      );
      await manager.query(
        `INSERT INTO barber_notification_settings
       (organization_id,enabled,require_client_email,retention_days,event_types,reminder_minutes,daily_summary_time)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (organization_id) DO UPDATE SET
         enabled = EXCLUDED.enabled, require_client_email = EXCLUDED.require_client_email,
         retention_days = EXCLUDED.retention_days, event_types = EXCLUDED.event_types,
         reminder_minutes = EXCLUDED.reminder_minutes, daily_summary_time = EXCLUDED.daily_summary_time,
         updated_at = now()`,
        [
          organizationId,
          input.enabled,
          input.requireClientEmail,
          input.retentionDays,
          input.eventTypes,
          input.reminderMinutes,
          input.dailySummaryTime,
        ],
      );
      const appointments = await manager
        .getRepository(BarberAppointment)
        .createQueryBuilder('appointment')
        .where('appointment.organization_id = :organizationId', {
          organizationId,
        })
        .andWhere('appointment.starts_at > now()')
        .andWhere("appointment.status IN ('PENDING','CONFIRMED')")
        .getMany();
      for (const appointment of appointments)
        await this.events.replaceReminders(manager, appointment);
    });
    return this.get(organizationId);
  }

  private async professional(
    organizationId: string,
    professionalId: string,
    ownerUserId?: string,
  ) {
    const row = await this.data.getRepository(BarberProfessional).findOneBy({
      id: professionalId,
      organizationId,
      ...(ownerUserId ? { userId: ownerUserId } : {}),
    });
    if (!row) throw new NotFoundException('Professional not found.');
    return row;
  }

  async preferences(
    organizationId: string,
    professionalId: string,
    ownerUserId?: string,
  ) {
    await this.professional(organizationId, professionalId, ownerUserId);
    const rows = await this.data.query<NotificationPreferencesDto[]>(
      `SELECT event_types AS "eventTypes" FROM barber_notification_preferences
       WHERE organization_id = $1 AND professional_id = $2`,
      [organizationId, professionalId],
    );
    return rows[0] ?? { eventTypes: [...PROFESSIONAL_EVENTS] };
  }

  async updatePreferences(
    organizationId: string,
    professionalId: string,
    input: NotificationPreferencesDto,
    ownerUserId?: string,
  ) {
    const rows = await this.data.query<NotificationPreferencesDto[]>(
      `WITH changed AS (
        INSERT INTO barber_notification_preferences (organization_id, professional_id, event_types)
        SELECT organization_id, id, $3::text[] FROM barber_professionals
        WHERE organization_id = $1 AND id = $2 AND ($4::uuid IS NULL OR user_id = $4)
        ON CONFLICT (organization_id,professional_id) DO UPDATE SET
          event_types = EXCLUDED.event_types, updated_at = now()
        RETURNING event_types
       ) SELECT event_types AS "eventTypes" FROM changed`,
      [organizationId, professionalId, input.eventTypes, ownerUserId ?? null],
    );
    if (!rows.length) throw new NotFoundException('Professional not found.');
    return rows[0];
  }
}
