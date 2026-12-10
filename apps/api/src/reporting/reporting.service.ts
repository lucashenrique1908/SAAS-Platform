import { assertWorkspaceBenefit } from '../commerce/entitlements.js';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FinanceService } from '../finance/finance.service.js';
import type { FinanceQuery } from '../finance/finance.dto.js';
import {
  REPORTING_SOURCES,
  type ReportWindow,
  type ReportingSource,
} from './reporting-source.js';
import type { ReportingQuery } from './reporting.dto.js';

type ReportDates = {
  start: string;
  end: string;
  previousStart: string;
  previousEnd: string;
  zone: string;
};

function validDate(value: string) {
  const d = new Date(value + 'T00:00:00Z');
  return (
    !value.startsWith('0000-') &&
    Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === value
  );
}

@Injectable()
export class ReportingService {
  constructor(
    private readonly data: DataSource,
    private readonly finance: FinanceService,
    @Inject(REPORTING_SOURCES)
    private readonly sources: readonly ReportingSource[],
  ) {}

  async report(org: string, input: ReportingQuery) {
    await assertWorkspaceBenefit(this.data, org, 'reporting');
    if (
      input.period === 'custom' &&
      (!input.from ||
        !input.to ||
        !validDate(input.from) ||
        !validDate(input.to) ||
        input.from > input.to ||
        Date.parse(input.to) - Date.parse(input.from) > 365 * 86_400_000)
    )
      throw new BadRequestException(
        'Escolha um intervalo válido de até 366 dias.',
      );

    const [dates] = await this.data.query<ReportDates[]>(
      `
      WITH tz AS (
        SELECT coalesce((SELECT timezone FROM finance_reporting_zones WHERE organization_id=$1),'Europe/Lisbon') AS zone
      ), local_day AS (
        SELECT zone,(now() AT TIME ZONE zone)::date AS today FROM tz
      ), dates AS (
        SELECT zone,
          CASE WHEN $2='custom' THEN $3::date
            ELSE date_trunc($2,today::timestamp)::date END AS starts,
          CASE $2 WHEN 'custom' THEN $4::date+1
            WHEN 'week' THEN date_trunc('week',today::timestamp)::date+7
            WHEN 'month' THEN (date_trunc('month',today::timestamp)+interval '1 month')::date
            WHEN 'quarter' THEN (date_trunc('quarter',today::timestamp)+interval '3 months')::date
            WHEN 'year' THEN (date_trunc('year',today::timestamp)+interval '1 year')::date
            ELSE today+1 END AS ends
        FROM local_day
      )
      SELECT starts::text AS start,(ends-1)::text AS end, zone,
        (CASE $2 WHEN 'month' THEN (starts-interval '1 month')::date
          WHEN 'quarter' THEN (starts-interval '3 months')::date
          WHEN 'year' THEN (starts-interval '1 year')::date
          ELSE starts-(ends-starts) END)::text AS "previousStart",
        (starts-1)::text AS "previousEnd" FROM dates
    `,
      [
        org,
        input.period,
        input.period === 'custom' ? input.from : null,
        input.period === 'custom' ? input.to : null,
      ],
    );

    const modules = await this.data.query<{ key: string }[]>(
      'SELECT key FROM organization_modules WHERE organization_id=$1 AND enabled',
      [org],
    );
    const sources = this.sources.filter(
      ({ key }) =>
        (!input.module || input.module === key) &&
        modules.some((module) => module.key === key),
    );
    const load = async (window: ReportWindow) => {
      const query: FinanceQuery = {
        period: 'custom',
        from: window.start,
        to: window.end,
        module: input.module,
        page: 1,
      };
      const [financial, results] = await Promise.all([
        this.finance.summary(org, query),
        Promise.all(
          sources.map(async (source) => ({
            source,
            data: await source.read(org, window, dates.zone),
          })),
        ),
      ]);
      return {
        window,
        financial,
        operations:
          results.find(({ source }) => source.legacyOperations)?.data ?? null,
        operationalReports: Object.fromEntries(
          results.map(({ source, data }) => [source.key, data]),
        ),
      };
    };
    const [current, previous] = await Promise.all([
      load({ start: dates.start, end: dates.end }),
      load({ start: dates.previousStart, end: dates.previousEnd }),
    ]);
    return { current, previous, timezone: dates.zone };
  }
}
