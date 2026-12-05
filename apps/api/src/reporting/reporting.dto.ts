import { IsIn, IsOptional, Matches } from 'class-validator';

const periods = ['day', 'week', 'month', 'quarter', 'year', 'custom'] as const;

export class ReportingQuery {
  @IsOptional()
  @IsIn(periods)
  period: (typeof periods)[number] = 'month';

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @IsOptional()
  @Matches(/^[a-z][a-z0-9-]{0,39}$/)
  module?: string;
}
