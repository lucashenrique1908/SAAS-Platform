import {
  ArrayMaxSize,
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
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class WorkClientDto {
  @IsString() @Matches(/\S/) @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(120) company?: string;
  @IsOptional() @IsEmail() @MaxLength(320) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string;
  @IsBoolean() archived!: boolean;
}

export class WorkProjectDto {
  @IsString() @Matches(/\S/) @MaxLength(160) name!: string;
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @IsString() @MaxLength(1500) objective?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startsOn?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dueOn?: string;
  @IsIn([
    'planned',
    'active',
    'review',
    'completed',
    'suspended',
    'cancelled',
    'archived',
  ])
  status!: string;
  @IsOptional() @IsInt() @Min(0) @Max(1000000000) budgetCents?: number;
  @IsInt() @Min(0) @Max(100) progress!: number;
}

export class WorkTaskDto {
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsUUID() blockedById?: string;
  @IsOptional() @IsUUID() iterationId?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startsOn?: string;
  @IsString() @Matches(/\S/) @MaxLength(160) title!: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dueOn?: string;
  @IsIn(['backlog', 'active', 'review', 'done']) status!: string;
  @IsIn(['low', 'normal', 'high']) priority!: string;
  @IsInt() @Min(0) @Max(1000000) position!: number;
}

export class WorkDeliveryDto {
  @IsString() @Matches(/\S/) @MaxLength(160) title!: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dueOn?: string;
  @IsBoolean() published!: boolean;
}

export class WorkFinanceFiltersDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to?: string;
  @IsOptional()
  @IsIn(['SETTLED', 'PENDING', 'VOIDED', 'REVERSAL'])
  status?: string;
}

export class PortalMessageDto {
  @IsString() @Matches(/\S/) @MaxLength(2000) body!: string;
}

export class PortalApprovalDto {
  @IsIn(['approved', 'changes_requested']) decision!: string;
}

export class PortalShareDto {
  @IsBoolean() published!: boolean;
}

export class WorkIterationDto {
  @IsString() @Matches(/\S/) @MaxLength(120) name!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startsOn!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endsOn!: string;
  @IsOptional() @IsString() @MaxLength(120) releaseName?: string;
}

export class WorkCommentDto {
  @IsString() @Matches(/\S/) @MaxLength(2000) body!: string;
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  mentions!: string[];
}

export class WorkTeamDto {
  @IsString() @Matches(/\S/) @MaxLength(120) name!: string;
  @IsBoolean() archived!: boolean;
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  members!: string[];
}
