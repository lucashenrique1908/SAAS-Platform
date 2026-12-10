import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const resumeSections = [
  'profile',
  'skills',
  'experience',
  'education',
  'certifications',
  'projects',
] as const;

class DeveloperResumeItemsDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  skills?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  experience?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  projects?: string[];
}

export class DeveloperResumeDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  name!: string;

  @IsIn(['classic', 'compact'])
  template!: 'classic' | 'compact';

  @IsString()
  @MaxLength(2500)
  summary!: string;

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(resumeSections.length)
  @IsIn(resumeSections, { each: true })
  sections!: (typeof resumeSections)[number][];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DeveloperResumeItemsDto)
  items?: DeveloperResumeItemsDto;
}
