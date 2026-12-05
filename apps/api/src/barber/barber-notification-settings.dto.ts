import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export const CUSTOMER_EVENTS = [
  'ACCOUNT_CREATED',
  'CREATED',
  'CONFIRMED',
  'UPDATED',
  'RESCHEDULED',
  'CANCELLED',
  'EXPIRED',
  'COMPLETED',
  'PENDING_REMINDER',
  'CONFIRMED_REMINDER',
] as const;
export const PROFESSIONAL_EVENTS = [
  'CREATED',
  'UPDATED',
  'RESCHEDULED',
  'CANCELLED',
  'EXPIRED',
  'REMINDER',
  'DAILY_SUMMARY',
] as const;
export const NOTIFICATION_TYPES = [
  ...CUSTOMER_EVENTS.map((event) => `CUSTOMER_${event}`),
  ...PROFESSIONAL_EVENTS.map((event) => `PROFESSIONAL_${event}`),
];
export class NotificationSettingsDto {
  @IsBoolean()
  enabled!: boolean;

  @IsBoolean()
  requireClientEmail!: boolean;

  @IsIn([30, 90, 180, 365])
  retentionDays!: number;

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(NOTIFICATION_TYPES.length)
  @IsIn(NOTIFICATION_TYPES, { each: true })
  eventTypes!: string[];

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(12)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(10080, { each: true })
  reminderMinutes!: number[];

  @ValidateIf((_object, value: unknown) => value !== null)
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  dailySummaryTime!: string | null;
}

export class NotificationPreferencesDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(PROFESSIONAL_EVENTS.length)
  @IsIn(PROFESSIONAL_EVENTS, { each: true })
  eventTypes!: string[];
}
