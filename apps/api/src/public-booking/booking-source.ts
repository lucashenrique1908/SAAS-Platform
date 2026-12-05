import type { EntityManager } from 'typeorm';
import type {
  PublicBookingSettingsDto,
  PublicBookingSlotDto,
  PublicBookingTimeDto,
} from './public-booking.dto.js';

export const BOOKING_SOURCES = Symbol('BOOKING_SOURCES');

export type Context = {
  organizationId: string;
  organizationName: string;
  timezone: string;
  module: string;
};
export type PublishedContext = Context & { page: PublicBookingSettingsDto };
export type BookingService = {
  id: string;
  name: string;
  priceCents: number;
  durationMinutes: number;
};
export type BookingProfessional = { id: string; name: string };
export type BookingAppointment = {
  clientId: string | null;
  id: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  bookingPendingUntil: Date | null;
  serviceId: string | null;
  professionalId: string | null;
  serviceNameSnapshot: string;
  professionalNameSnapshot: string;
  priceCentsSnapshot: number;
  durationMinutesSnapshot: number;
};

export type BookingClient = {
  organizationId: string;
  name: string;
  phone: string;
  email: string;
  professionalId: string;
};

export interface BookingSource {
  readonly dailyContactLimit?: number;
  timezone(manager: EntityManager, organizationId: string): Promise<string>;
  findAppointment(
    manager: EntityManager,
    organizationId: string,
    id: string,
  ): Promise<BookingAppointment | null>;
  bookingItems(
    manager: EntityManager,
    context: PublishedContext,
    rootId: string,
  ): Promise<BookingAppointment[]>;
  createClient(manager: EntityManager, input: BookingClient): Promise<string>;
  readonly key: string;
  toInstant(date: string, time: string, timezone: string): Date;
  catalog(
    manager: EntityManager,
    organization: string,
  ): Promise<{
    services: BookingService[];
    professionals: BookingProfessional[];
    associations: { serviceId: string; professionalId: string }[];
  }>;
  availability(
    context: PublishedContext,
    input: Omit<PublicBookingSlotDto, 'professionalId'> & {
      professionalId?: string;
      excludingIds?: readonly string[];
    },
    manager?: EntityManager,
  ): Promise<
    {
      professionalId: string;
      professionalName: string;
      startsAt: string;
      endsAt: string;
      startTime: string;
      endTime: string;
    }[]
  >;
  lock(manager: EntityManager, organization: string): Promise<void>;
  write(
    manager: EntityManager,
    context: PublishedContext,
    input: PublicBookingTimeDto,
    clientId: string,
    previous?: BookingAppointment,
    holdUntil?: Date,
    movingIds?: readonly string[],
  ): Promise<BookingAppointment>;
  cancel(
    manager: EntityManager,
    appointment: BookingAppointment,
  ): Promise<BookingAppointment>;
}
