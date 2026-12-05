import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class LearningPreferencesDto {
  @IsBoolean() recommendations!: boolean;
}

export class SuggestedPlanDto {
  @IsString() @Matches(/\S/) @MaxLength(160) goal!: string;
}

class StudyQuestionDto {
  @IsString() @Matches(/\S/) @MaxLength(400) prompt!: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @Matches(/\S/, { each: true })
  @MaxLength(200, { each: true })
  options!: string[];
  @IsInt() @Min(0) @Max(4) correctIndex!: number;
}

export class StudyQuizDto {
  @IsString() @Matches(/\S/) @MaxLength(160) title!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => StudyQuestionDto)
  questions!: StudyQuestionDto[];
}

export class StudyAttemptDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(4, { each: true })
  answers!: number[];
}
