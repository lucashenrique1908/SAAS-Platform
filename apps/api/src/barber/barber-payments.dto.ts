import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreatePaymentMethodDto {
  @IsString() @Length(1, 80) @Matches(/\S/) name!: string;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
}

export class UpdatePaymentMethodDto {
  @IsOptional() @IsString() @Length(1, 80) @Matches(/\S/) name?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
}

export class PaymentAmountDto {
  @IsInt() @Min(1) @Max(10000000) amountCents!: number;
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  effectiveAt!: string;
  @IsUUID() idempotencyKey!: string;
  @IsOptional() @IsString() @Length(0, 120) reference?: string;
  @IsOptional() @IsString() @Length(0, 500) notes?: string;
}

export class CreatePaymentDto extends PaymentAmountDto {
  @IsUUID() methodId!: string;
}

export class CreateRefundDto extends PaymentAmountDto {
  @IsString() @Length(1, 500) @Matches(/\S/) reason!: string;
}

export class PaymentHistoryDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
