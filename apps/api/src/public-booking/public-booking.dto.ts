import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { MAX_BOOKING_ITEMS } from './booking-combinations.js';

class PublicBookingCombinationServiceDto {
  @IsUUID() serviceId!: string;
  @IsOptional() @IsUUID() professionalId?: string;
}

export class PublicBookingCombinationDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BOOKING_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => PublicBookingCombinationServiceDto)
  items!: PublicBookingCombinationServiceDto[];
}

export class PublicBookingSlotDto {
  @IsUUID() serviceId!: string;
  @IsUUID() professionalId!: string;
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;
}

export class PublicBookingTimeDto extends PublicBookingSlotDto {
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime!: string;
}

export class PublicBookingContactDto {
  @IsOptional() @IsIn(['sms', 'whatsapp']) delivery?: 'sms' | 'whatsapp';
  @IsOptional() @IsBoolean() whatsappConsent?: boolean;
  @IsString() @Length(5, 40) phone!: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @Length(1, 254)
  email!: string;
}

export class PublicBookingRecoveryDto {
  @IsUUID() reference!: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @Length(1, 254)
  email!: string;
}

export class PublicBookingVerifyDto {
  @Matches(/^[A-Za-z0-9_-]{43}$/) flow!: string;
  @IsIn(['phone', 'email']) channel!: 'phone' | 'email';
  @Matches(/^\d{6}$/) code!: string;
}

export class PublicBookingCreateDto extends PublicBookingTimeDto {
  @IsOptional() @Matches(/^[A-Za-z0-9_-]{43}$/) verificationFlow?: string;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BOOKING_ITEMS - 1)
  @ValidateNested({ each: true })
  @Type(() => PublicBookingTimeDto)
  additionalItems?: PublicBookingTimeDto[];
  @IsUUID() requestKey!: string;
  @IsString() @Length(1, 120) name!: string;
  @IsString() @Length(5, 40) phone!: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @Length(1, 254)
  email!: string;
}

export class PublicBookingTokenDto {
  @Matches(/^[A-Za-z0-9_-]{43}$/) token!: string;
}

export class PublicBookingCancelDto extends PublicBookingTokenDto {
  @IsOptional() @IsUUID() itemId?: string;
}

class PublicBookingMoveDto extends PublicBookingTimeDto {
  @IsUUID() itemId!: string;
}

export class PublicBookingRescheduleDto extends PublicBookingTimeDto {
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BOOKING_ITEMS - 1)
  @ValidateNested({ each: true })
  @Type(() => PublicBookingMoveDto)
  additionalMoves?: PublicBookingMoveDto[];
  @IsOptional() @IsUUID() itemId?: string;
  @Matches(/^[A-Za-z0-9_-]{43}$/) token!: string;
}

class PublicBookingSocialLinkDto {
  @IsString() @Length(1, 40) label!: string;
  @IsString() @Length(1, 500) url!: string;
}

export class PublicBookingSettingsDto {
  @IsOptional() @IsIn(['REQUIRED', 'AUTO', 'OPTIONAL']) professionalChoice?:
    'REQUIRED' | 'AUTO' | 'OPTIONAL';
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => PublicBookingSocialLinkDto)
  socialLinks?: PublicBookingSocialLinkDto[];
  @IsBoolean() enabled!: boolean;
  @IsIn(['AUTO', 'MANUAL']) confirmation!: 'AUTO' | 'MANUAL';
  @IsInt() @Min(0) @Max(10080) minLeadMinutes!: number;
  @IsOptional() @IsInt() @Min(0) @Max(10080) minCancelMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(10080) minRescheduleMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(90) maxLeadDays?: number;
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  serviceIds!: string[];
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  professionalIds!: string[];
  @IsOptional() @IsBoolean() showEmail?: boolean;
  @IsBoolean() allowCancel!: boolean;
  @IsBoolean() allowReschedule!: boolean;
  @IsString() @Length(0, 120) displayName!: string;
  @IsString() @Length(0, 500) description!: string;
  @IsString() @Length(0, 120) contact!: string;
  @IsString() @Length(0, 500) logoUrl!: string;
  @Matches(/^#[\da-fA-F]{6}$/) accentColor!: string;
  @IsString() @Length(0, 500) confirmationMessage!: string;
}
