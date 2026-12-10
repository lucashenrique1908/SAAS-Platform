import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
} from 'class-validator';

export class VacancyDto {
  @IsOptional() @IsInt() @Min(0) @Max(80) yearsExperience?: number;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  languages?: string[];
  @IsOptional() @IsInt() @Min(0) @Max(1000000000) salaryFromCents?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000000000) salaryToCents?: number;
  @IsString() @Matches(/\S/) @MaxLength(160) title!: string;
  @IsString() @Matches(/\S/) @MaxLength(5000) description!: string;
  @IsOptional() @IsString() @MaxLength(160) location?: string;
  @IsIn(['onsite', 'remote', 'hybrid']) modality!: string;
  @IsString() @Matches(/\S/) @MaxLength(40) contractKind!: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  closesOn?: string;
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  skills!: string[];
  @IsIn(['draft', 'published', 'closed', 'archived']) state!: string;
  @IsBoolean() recommendations!: boolean;
}

export class ApplyVacancyDto {
  @IsOptional() @IsUUID() resumeId?: string;
  @IsOptional() @IsString() @MaxLength(2000) introduction?: string;
}

export class RecruitmentStageDto {
  @IsIn(['received', 'screening', 'interview', 'approved', 'rejected'])
  stage!: string;
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/)
  interviewAt?: string;
}

export class RecruitmentNoteDto {
  @IsString() @Matches(/\S/) @MaxLength(3000) note!: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) score?: number;
}

export class RecruitmentInviteDto {
  @IsString() @Matches(/\S/) @MaxLength(1000) message!: string;
}

export class RecruitmentInviteDecisionDto {
  @IsIn(['accepted', 'declined']) state!: 'accepted' | 'declined';
}

export class RecruitmentMessageDto {
  @IsString() @Matches(/\S/) @MaxLength(2000) body!: string;
}
