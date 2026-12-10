import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  Max,
  Min,
} from 'class-validator';

const stages = [
  'saved',
  'applied',
  'under_review',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
] as const;

export class DeveloperApplicationFiltersDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsIn(stages) status?: (typeof stages)[number];
}

export class DeveloperApplicationDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  company!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(2048)
  opportunityUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string | null;

  @IsOptional()
  @IsIn(['onsite', 'hybrid', 'remote'])
  modality?: 'onsite' | 'hybrid' | 'remote' | null;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  appliedOn?: string | null;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  interviewOn?: string | null;

  @IsOptional()
  @IsUUID('4')
  resumeId?: string | null;

  @IsIn(stages)
  status!: (typeof stages)[number];

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  nextSteps?: string | null;
}
