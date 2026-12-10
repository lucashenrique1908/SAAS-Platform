import { BadRequestException } from '@nestjs/common';
import { localDateTimeToInstant } from '../scheduling/schedule-time.js';

export {
  instantToLocalDateTime,
  localDateTimeToInstant,
  weekday,
} from '../scheduling/schedule-time.js';

export const APPOINTMENT_SLOT_MINUTES = 15;

export function appointmentDateTimeToInstant(
  date: string,
  time: string,
  timeZone: string,
): Date {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new BadRequestException('Use a valid local appointment time.');
  }
  const minute = Number(time.slice(3, 5));
  if (minute % 15 !== 0) {
    throw new BadRequestException(
      'Appointment start times must use 15-minute intervals.',
    );
  }
  return localDateTimeToInstant(date, time, timeZone);
}

export function firstAppointmentSlotMinute(minute: number): number {
  return (
    Math.ceil(minute / APPOINTMENT_SLOT_MINUTES) * APPOINTMENT_SLOT_MINUTES
  );
}
