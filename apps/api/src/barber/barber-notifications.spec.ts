import { ConfigService } from '@nestjs/config';
import { validate } from 'class-validator';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { BarberEmailProvider } from './barber-email-provider.js';
import { NotificationSettingsDto } from './barber-notification-settings.dto.js';
import { notificationCsvCell } from './barber-notification-management.controller.js';
import {
  type BarberNotificationTemplatesService,
  escapeEmailHtml,
  interpolate,
  SAMPLE_VALUES,
} from './barber-notification-templates.service.js';
import { BarberNotificationWorker } from './barber-notification-worker.service.js';

describe('Barber notification boundaries', () => {
  it('rejects duplicate or invalid reminder offsets and unsupported channels', async () => {
    const input = Object.assign(new NotificationSettingsDto(), {
      enabled: true,
      requireClientEmail: false,
      retentionDays: 90,
      eventTypes: ['SMS'],
      reminderMinutes: [60, 60, 0],
      dailySummaryTime: '24:00',
    });
    expect((await validate(input)).map((error) => error.property)).toEqual([
      'eventTypes',
      'reminderMinutes',
      'dailySummaryTime',
    ]);
  });

  it('renders only allowlisted variables and escapes markup', () => {
    expect(
      escapeEmailHtml(
        interpolate('{{customer}}', {
          ...SAMPLE_VALUES,
          customer: '<img src="x">',
        }),
      ),
    ).toBe('&lt;img src=&quot;x&quot;&gt;');
    expect(() => interpolate('{{constructor}}', SAMPLE_VALUES)).toThrow(
      'Unknown template variable',
    );
  });

  it('quotes CSV delimiters and neutralizes spreadsheet formulas', () => {
    expect(notificationCsvCell(' =1+1')).toBe('"\' =1+1"');
    expect(notificationCsvCell('a,"b"')).toBe('"a,""b"""');
  });

  it('does not send a reminder whose lease was revoked while rendering', async () => {
    const appointmentStart = new Date(Date.now() + 60 * 60_000);
    const job = {
      id: 'reminder-id',
      organizationId: 'organization-id',
      appointmentId: 'appointment-id',
      eventType: 'CUSTOMER_PENDING_REMINDER',
      eventKey: 'reminder:60',
      appointmentStart,
      leaseToken: 'revoked-lease',
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([job])
      .mockResolvedValueOnce([
        {
          email: 'customer@example.test',
          enabled: true,
          sameRecipient: true,
          startsAt: appointmentStart,
          appointmentStatus: 'PENDING',
          reminderMinutes: [60],
          timeZone: 'Europe/Lisbon',
          priceCents: null,
        },
      ])
      .mockResolvedValue([]);
    const render = vi.fn().mockResolvedValue({ subject: 'Lembrete' });
    const send = vi.fn<BarberEmailProvider['send']>();
    const worker = new BarberNotificationWorker(
      { query } as unknown as DataSource,
      new ConfigService(),
      { send },
      { render } as unknown as BarberNotificationTemplatesService,
    );

    await worker.processBatch();
    expect(render).toHaveBeenCalledOnce();
    expect(query).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("status = 'PROCESSING'"),
      [job.id, job.leaseToken],
    );
    expect(send).not.toHaveBeenCalled();
  });
});
