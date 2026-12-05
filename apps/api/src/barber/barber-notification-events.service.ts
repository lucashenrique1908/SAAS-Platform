import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { BarberAppointment } from './barber.entities.js';

@Injectable()
export class BarberNotificationEventsService {
  async record(
    manager: EntityManager,
    appointment: BarberAppointment,
    event: string,
    previousStart?: Date,
  ) {
    const version = randomUUID();
    await manager.query(
      `INSERT INTO barber_notifications
        (organization_id,appointment_id,client_id,professional_id,event_type,event_key,due_at,appointment_start,previous_start)
       SELECT s.organization_id,$2,$3,$4,e.type,$6 || ':' || e.type,now(),$7,$8
       FROM barber_notification_settings s
       CROSS JOIN LATERAL (VALUES ('CUSTOMER_' || $5::text), ('PROFESSIONAL_' || $5::text)) e(type)
       WHERE s.organization_id = $1 AND s.enabled AND e.type = ANY(s.event_types)
       ON CONFLICT (event_key) DO NOTHING`,
      [
        appointment.organizationId,
        appointment.id,
        appointment.clientId,
        appointment.professionalId,
        event,
        version,
        appointment.startsAt,
        previousStart ?? null,
      ],
    );
    await this.replaceReminders(manager, appointment);
  }

  async replaceReminders(
    manager: EntityManager,
    appointment: BarberAppointment,
  ) {
    const params = [
      appointment.organizationId,
      appointment.id,
      appointment.clientId,
      appointment.professionalId,
      appointment.startsAt,
      appointment.status,
    ];
    await manager.query(
      `UPDATE barber_notifications
       SET status = 'CANCELLED', lease_token = NULL, lease_until = NULL, updated_at = now()
       WHERE organization_id = $1 AND appointment_id = $2
         AND status IN ('QUEUED','PROCESSING') AND event_type LIKE '%REMINDER'`,
      params.slice(0, 2),
    );
    if (!['PENDING', 'CONFIRMED'].includes(appointment.status)) return;
    await manager.query(
      `INSERT INTO barber_notifications
        (organization_id,appointment_id,client_id,professional_id,event_type,event_key,due_at,appointment_start)
       SELECT s.organization_id,$2,$3,$4,e.type,
         concat('reminder:', $2::uuid, ':', extract(epoch from $5::timestamptz), ':', $6::text, ':', e.type, ':', r.minutes),
         $5::timestamptz - make_interval(mins => r.minutes), $5
       FROM barber_notification_settings s
       JOIN barber_appointments a ON a.organization_id = s.organization_id AND a.id = $2
       CROSS JOIN LATERAL unnest(s.reminder_minutes) r(minutes)
       CROSS JOIN LATERAL (VALUES ('CUSTOMER_' || $6::text || '_REMINDER'), ('PROFESSIONAL_REMINDER')) e(type)
       WHERE s.organization_id = $1 AND s.enabled AND e.type = ANY(s.event_types)
         AND $5::timestamptz - make_interval(mins => r.minutes) > now()
         AND (a.booking_pending_until IS NULL
           OR $5::timestamptz - make_interval(mins => r.minutes) < a.booking_pending_until)
       ON CONFLICT (event_key) DO UPDATE SET
         status='QUEUED', client_id=EXCLUDED.client_id, professional_id=EXCLUDED.professional_id,
         reason=NULL, updated_at=now()
       WHERE barber_notifications.status = 'CANCELLED'`,
      params,
    );
  }
}
