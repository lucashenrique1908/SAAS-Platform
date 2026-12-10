import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class CommercialLineDto {
  @IsString() @Matches(/\S/) @MaxLength(160) description!: string;
  @IsInt() @Min(1) @Max(10000) quantity!: number;
  @IsInt() @Min(0) @Max(1000000000) unitCents!: number;
}

export class CommercialDocumentDto {
  @IsIn(['proposal', 'quote', 'contract']) kind!: string;
  @IsString() @Matches(/\S/) @MaxLength(160) title!: string;
  @IsString() @MaxLength(6000) scope!: string;
  @IsString() @MaxLength(6000) terms!: string;
  @IsIn([
    'draft',
    'sent',
    'accepted',
    'rejected',
    'active',
    'completed',
    'cancelled',
    'archived',
  ])
  state!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CommercialLineDto)
  items!: CommercialLineDto[];
  @IsInt() @Min(0) @Max(1000000000) discountCents!: number;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  validUntil?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startsOn?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endsOn?: string;
  @IsOptional() @IsUUID() proposalId?: string;
  @IsOptional() @IsUUID() attachmentId?: string;
}
