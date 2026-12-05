import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PublicBookingCreateDto } from './public-booking.dto.js';
import {
  hasBookingLeadTime,
  normalizeBookingPhone,
} from './public-booking.service.js';

describe('normalizeBookingPhone', () => {
  it.each(['910 000 002', '+351 (910) 000-002', '00351 910 000 002'])(
    'normalizes equivalent Portuguese formats',
    (value) => expect(normalizeBookingPhone(value)).toBe('+351910000002'),
  );
  it('requires an international prefix for numbers outside the local pattern', () => {
    expect(normalizeBookingPhone('+44 7700 900123')).toBe('+447700900123');
    expect(() => normalizeBookingPhone('phone 910000002')).toThrow(
      BadRequestException,
    );
  });
});

describe('public booking submission', () => {
  const valid = {
    requestKey: '38b48e23-0db8-4a46-9195-543103f948d9',
    serviceId: '4bf948c7-37ca-4bf3-a8db-dde48321be27',
    professionalId: 'c4340697-8fd1-4abd-906b-a1f50b91fc4d',
    name: 'Cliente',
    phone: '+351910000002',
    date: '2035-01-21',
    startTime: '15:00',
  };

  it('requires an email and rejects an invalid address', () => {
    for (const email of [undefined, '', 'not-an-email']) {
      const submission = plainToInstance(PublicBookingCreateDto, {
        ...valid,
        email,
      });
      expect(validateSync(submission).map((error) => error.property)).toEqual([
        'email',
      ]);
    }
  });

  it('normalizes email without asserting verification', () => {
    const submission = plainToInstance(PublicBookingCreateDto, {
      ...valid,
      email: '  CONTACT@EXAMPLE.TEST  ',
    });
    expect(validateSync(submission)).toEqual([]);
    expect(submission.email).toBe('contact@example.test');
  });

  it('rejects a calendar date that does not exist', () => {
    const submission = plainToInstance(PublicBookingCreateDto, {
      ...valid,
      date: '2035-02-29',
      email: 'contact@example.test',
    });
    expect(validateSync(submission).map((error) => error.property)).toEqual([
      'date',
    ]);
  });
});

describe('hasBookingLeadTime', () => {
  const now = Date.parse('2026-03-29T00:45:00Z');

  it('uses elapsed minutes across a timezone offset change', () => {
    const start = new Date('2026-03-29T02:15:00+01:00');
    expect(hasBookingLeadTime(start, 30, now)).toBe(true);
    expect(hasBookingLeadTime(start, 31, now)).toBe(false);
  });

  it('allows far-future slots and rejects past slots with the zero default', () => {
    expect(hasBookingLeadTime(new Date('2035-01-21T15:00:00Z'), 0, now)).toBe(
      true,
    );
    expect(hasBookingLeadTime(new Date(now - 1), 0, now)).toBe(false);
  });
});
