import { describe, expect, it } from 'vitest';
import {
  appointmentDateTimeToInstant,
  firstAppointmentSlotMinute,
  instantToLocalDateTime,
  localDateTimeToInstant,
  weekday,
} from './barber-time.utils.js';

describe('organization local date and time conversion', () => {
  it('round trips Lisbon winter and summer local times', () => {
    for (const [date, time] of [
      ['2025-01-15', '10:30'],
      ['2025-07-15', '10:30'],
    ]) {
      const instant = localDateTimeToInstant(date, time, 'Europe/Lisbon');
      expect(instantToLocalDateTime(instant, 'Europe/Lisbon')).toEqual({
        date,
        time,
      });
    }
  });

  it('rejects nonexistent and ambiguous local times at DST transitions', () => {
    expect(() =>
      localDateTimeToInstant('2025-03-30', '01:30', 'Europe/Lisbon'),
    ).toThrow(/does not exist/);
    expect(() =>
      localDateTimeToInstant('2025-10-26', '01:30', 'Europe/Lisbon'),
    ).toThrow(/ambiguous/);
  });

  it('validates calendar dates and returns the weekday in local calendar terms', () => {
    expect(() =>
      localDateTimeToInstant('2025-02-30', '10:00', 'Europe/Lisbon'),
    ).toThrow(/date does not exist/);
    expect(weekday('2025-10-26')).toBe(0);
  });

  it('accepts appointment starts only on 15-minute boundaries', () => {
    for (const time of ['09:00', '09:15', '09:30']) {
      expect(() =>
        appointmentDateTimeToInstant('2025-01-15', time, 'Europe/Lisbon'),
      ).not.toThrow();
    }
    for (const time of ['09:07', '09:22']) {
      expect(() =>
        appointmentDateTimeToInstant('2025-01-15', time, 'Europe/Lisbon'),
      ).toThrow(/15-minute intervals/);
    }
  });

  it('aligns availability to the first 15-minute boundary within working hours', () => {
    expect(firstAppointmentSlotMinute(540)).toBe(540);
    expect(firstAppointmentSlotMinute(547)).toBe(555);
    expect(firstAppointmentSlotMinute(555)).toBe(555);
  });

  it('keeps DST validity checks for valid grid times', () => {
    expect(() =>
      appointmentDateTimeToInstant('2025-03-30', '01:30', 'Europe/Lisbon'),
    ).toThrow(/does not exist/);
    expect(() =>
      appointmentDateTimeToInstant('2025-10-26', '01:30', 'Europe/Lisbon'),
    ).toThrow(/ambiguous/);
  });
});
