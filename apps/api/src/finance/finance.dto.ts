import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

export const financePeriods = [
  'today',
  'week',
  'month',
  'previous-month',
  'year',
  'custom',
] as const;
export type FinancePeriod = (typeof financePeriods)[number];

export class FinanceQuery {
  @IsOptional() @IsIn(financePeriods) period: FinancePeriod = 'month';
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @Matches(/^[a-z][a-z0-9-]{0,39}$/) module?: string;
  @IsOptional() @IsIn(['INCOME', 'EXPENSE', 'REFUND']) kind?: string;
  @IsOptional()
  @IsIn(['PENDING', 'SETTLED', 'VOIDED', 'REVERSAL'])
  status?: string;
  @IsOptional() @IsString() @Length(1, 80) category?: string;
  @IsOptional() @IsString() @Length(1, 80) method?: string;
  @IsOptional() @IsString() @Length(1, 100) search?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}

export class FinanceCategoryDto {
  @IsString() @Length(1, 80) name!: string;
}

export class FinanceEntryDto {
  @IsUUID() requestKey!: string;
  @IsIn(['INCOME', 'EXPENSE']) kind!: 'INCOME' | 'EXPENSE';
  @IsIn(['PENDING', 'SETTLED']) status!: 'PENDING' | 'SETTLED';
  @IsInt() @Min(1) @Max(1000000000) amountCents!: number;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsString() @Length(1, 80) category!: string;
  @IsOptional() @IsString() @Length(1, 80) method?: string;
  @IsOptional() @Matches(/^[a-z][a-z0-9-]{0,39}$/) module?: string;
  @IsOptional() @IsString() @Length(0, 500) notes?: string;
}

export class FinanceVoidDto {
  @IsUUID() requestKey!: string;
  @IsString() @Length(1, 500) reason!: string;
}

export class FinanceSettlementDto {
  @IsUUID() requestKey!: string;
  @IsInt() @Min(1) @Max(1000000000) amountCents!: number;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsString() @Length(1, 80) method?: string;
}
