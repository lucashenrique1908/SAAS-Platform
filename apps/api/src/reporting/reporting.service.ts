import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FinanceService } from '../finance/finance.service.js';
import type { FinanceQuery } from '../finance/finance.dto.js';
import type { ReportingQuery } from './reporting.dto.js';

type ReportDates = {
  start: string;
  end: string;
  previousStart: string;
  previousEnd: string;
  zone: string;
};
type Window = { start: string; end: string };

function validDate(value: string) {
  const d = new Date(value + 'T00:00:00Z');
  return (
    !value.startsWith('0000-') &&
    Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === value
  );
}

@Injectable()
export class BarberReportingSource {
  constructor(private readonly data: DataSource) {}

  async read(org: string, window: Window, zone: string) {
    const [result] = await this.data.query<Record<string, unknown>[]>(
      `
      WITH bounds AS (
        SELECT $2::date::timestamp AT TIME ZONE $4 AS starts,
               ($3::date + 1)::timestamp AT TIME ZONE $4 AS ends
      ), appointments AS (
        SELECT a.*, a.starts_at AT TIME ZONE $4 AS local_start,
          coalesce(r.root_id,r.id) AS public_reservation_id,
          CASE WHEN a.status = 'PENDING' AND a.booking_pending_until <= statement_timestamp()
            THEN 'EXPIRED' ELSE a.status END AS effective_status
        FROM barber_appointments a CROSS JOIN bounds b
        LEFT JOIN public_booking_records r ON r.organization_id=a.organization_id
          AND r.module_key='barber' AND r.appointment_id=a.id
        WHERE a.organization_id=$1 AND a.starts_at>=b.starts AND a.starts_at<b.ends
      ), booked AS (
        SELECT count(*)::int AS created FROM barber_appointments a CROSS JOIN bounds b
        WHERE a.organization_id=$1 AND a.created_at>=b.starts AND a.created_at<b.ends
      ), states AS (
        SELECT count(*)::int AS appointments,
          (count(DISTINCT public_reservation_id) + count(*) FILTER(WHERE public_reservation_id IS NULL))::int AS reservations,
          coalesce(sum(price_cents_snapshot) FILTER(WHERE effective_status IN ('PENDING','CONFIRMED','COMPLETED')),0)::text AS "expectedCents",
          count(*) FILTER(WHERE effective_status='PENDING')::int AS pending,
          count(*) FILTER(WHERE effective_status='EXPIRED')::int AS expired,
          count(*) FILTER(WHERE status='NO_SHOW')::int AS "noShow",
          count(*) FILTER(WHERE status='CONFIRMED')::int AS confirmed,
          count(*) FILTER(WHERE status='COMPLETED')::int AS completed,
          count(*) FILTER(WHERE status='CANCELLED')::int AS cancelled
        FROM appointments
      ), movements AS (
        SELECT m.appointment_id, m.professional_id, m.currency, m.kind, m.amount_cents
        FROM barber_payment_movements m CROSS JOIN bounds b
        WHERE m.organization_id=$1 AND m.effective_at>=b.starts AND m.effective_at<b.ends
      ), services AS (
        SELECT service_name_snapshot AS name, count(*)::int AS demand,
          count(*) FILTER(WHERE status='COMPLETED')::int AS completed,
          count(*) FILTER(WHERE status='NO_SHOW')::int AS "noShow"
        FROM appointments GROUP BY 1 ORDER BY completed DESC,demand DESC,name LIMIT 20
      ), service_receipts AS (
        SELECT a.service_name_snapshot AS name,m.currency,
          sum(m.amount_cents) FILTER(WHERE m.kind='PAYMENT')::text AS received,
          coalesce(sum(m.amount_cents) FILTER(WHERE m.kind='REFUND'),0)::text AS refunded
        FROM movements m JOIN barber_appointments a
          ON a.organization_id=$1 AND a.id=m.appointment_id
        GROUP BY 1,2 HAVING count(*) FILTER(WHERE m.kind='PAYMENT')>0
        ORDER BY sum(m.amount_cents) FILTER(WHERE m.kind='PAYMENT') DESC,name LIMIT 20
      ), professional_work AS (
        SELECT professional_name_snapshot AS name,count(*)::int AS scheduled,
          count(*) FILTER(WHERE status='COMPLETED')::int AS completed,
          count(*) FILTER(WHERE status='CANCELLED')::int AS cancelled,
          count(*) FILTER(WHERE status='NO_SHOW')::int AS "noShow"
        FROM appointments GROUP BY 1 ORDER BY completed DESC,name LIMIT 20
      ), professional_receipts AS (
        SELECT a.professional_name_snapshot AS name,m.currency,
          coalesce(sum(m.amount_cents) FILTER(WHERE m.kind='PAYMENT'),0)::text AS received,
          coalesce(sum(m.amount_cents) FILTER(WHERE m.kind='REFUND'),0)::text AS refunded
        FROM movements m JOIN barber_appointments a
          ON a.organization_id=$1 AND a.id=m.appointment_id
        GROUP BY 1,2 ORDER BY sum(m.amount_cents) DESC,name LIMIT 20
      ), attended AS (
        SELECT client_id, count(*)::int AS visits FROM appointments
        WHERE status='COMPLETED' AND client_id IS NOT NULL GROUP BY client_id
      ), client_stats AS (
        SELECT count(*)::int AS served, coalesce(sum(visits),0)::int AS visits,
          count(*) FILTER(WHERE visits>1 OR EXISTS(
             SELECT 1 FROM barber_appointments prior CROSS JOIN bounds b
             WHERE prior.organization_id=$1 AND prior.client_id=attended.client_id
               AND prior.starts_at<b.starts AND prior.status='COMPLETED'
          ))::int AS recurring FROM attended
      ), new_clients AS (
        SELECT count(*)::int AS new FROM barber_clients c CROSS JOIN bounds b
        WHERE c.organization_id=$1 AND c.created_at>=b.starts AND c.created_at<b.ends
      ), by_day AS (
        SELECT local_start::date::text AS day,count(*)::int AS demand,
          count(*) FILTER(WHERE status='COMPLETED')::int AS completed
        FROM appointments GROUP BY 1 ORDER BY 1 LIMIT 366
      ), by_hour AS (
        SELECT extract(hour FROM local_start)::int AS hour,count(*)::int AS demand
        FROM appointments GROUP BY 1 ORDER BY demand DESC,hour
      )
      SELECT to_jsonb(states)||to_jsonb(booked) AS counts,
        to_jsonb(client_stats)||to_jsonb(new_clients) AS clients,
        coalesce((SELECT jsonb_agg(services) FROM services),'[]') AS services,
        coalesce((SELECT jsonb_agg(service_receipts) FROM service_receipts),'[]') AS "serviceReceipts",
        coalesce((SELECT jsonb_agg(professional_work) FROM professional_work),'[]') AS professionals,
        coalesce((SELECT jsonb_agg(professional_receipts) FROM professional_receipts),'[]') AS "professionalReceipts",
        coalesce((SELECT jsonb_agg(by_day) FROM by_day),'[]') AS days,
        coalesce((SELECT jsonb_agg(by_hour) FROM by_hour),'[]') AS hours
      FROM states CROSS JOIN booked CROSS JOIN client_stats CROSS JOIN new_clients
    `,
      [org, window.start, window.end, zone],
    );
    return result;
  }
}

@Injectable()
export class ReportingService {
  constructor(
    private readonly data: DataSource,
    private readonly finance: FinanceService,
    private readonly barber: BarberReportingSource,
  ) {}

  async report(org: string, input: ReportingQuery) {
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

    const [barberEnabled] = await this.data.query<unknown[]>(
      "SELECT 1 FROM organization_modules WHERE organization_id=$1 AND key='barber' AND enabled",
      [org],
    );
    const useBarber =
      Boolean(barberEnabled) && (!input.module || input.module === 'barber');
    const load = async (window: Window) => {
      const query: FinanceQuery = {
        period: 'custom',
        from: window.start,
        to: window.end,
        module: input.module,
        page: 1,
      };
      const [financial, operations] = await Promise.all([
        this.finance.summary(org, query),
        useBarber ? this.barber.read(org, window, dates.zone) : null,
      ]);
      return { window, financial, operations };
    };
    const [current, previous] = await Promise.all([
      load({ start: dates.start, end: dates.end }),
      load({ start: dates.previousStart, end: dates.previousEnd }),
    ]);
    return { current, previous, timezone: dates.zone };
  }
}
