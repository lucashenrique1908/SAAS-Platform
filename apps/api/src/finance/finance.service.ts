import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type {
  FinanceEntryDto,
  FinanceQuery,
  FinanceSettlementDto,
  FinanceVoidDto,
} from './finance.dto.js';

const defaultCategories = [
  'Serviços',
  'Renda',
  'Água',
  'Eletricidade',
  'Internet',
  'Equipamentos',
  'Produtos e materiais',
  'Marketing',
  'Manutenção',
  'Salários',
  'Comissões',
  'Transportes',
  'Impostos',
  'Outras despesas',
];

const movementColumns =
  'id, module_key, source, kind, status, amount_cents, currency, category_name, method_name, notes, effective_at, recorded_at, actor_id, original_id';
const exportLimit = 5000;
const pageSize = 50;

function validDay(value: string) {
  if (value.startsWith('0000-')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function requestHash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function csvCell(value: string | number | Date | null | undefined) {
  let text = value instanceof Date ? value.toISOString() : String(value ?? '');
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

@Injectable()
export class FinanceService {
  constructor(private readonly data: DataSource) {}

  async categories(organization: string, manager = this.data.manager) {
    const rows = await manager.query<{ name: string }[]>(
      'SELECT name FROM finance_categories WHERE organization_id=$1 ORDER BY name',
      [organization],
    );
    return [
      ...new Set([...defaultCategories, ...rows.map(({ name }) => name)]),
    ];
  }

  async addCategory(organization: string, value: string) {
    const name = value.trim();
    if (!name) throw new BadRequestException('Introduza o nome da categoria.');
    if (
      defaultCategories.some(
        (category) => category.toLowerCase() === name.toLowerCase(),
      )
    )
      throw new ConflictException('Esta categoria já existe.');
    const [row] = await this.data.query<{ name: string }[]>(
      'INSERT INTO finance_categories(organization_id,name) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING name',
      [organization, name],
    );
    if (!row) throw new ConflictException('Esta categoria já existe.');
    return row;
  }

  private scope(organization: string, query: FinanceQuery) {
    if (
      query.period === 'custom' &&
      (!query.from ||
        !query.to ||
        !validDay(query.from) ||
        !validDay(query.to) ||
        query.from > query.to)
    ) {
      throw new BadRequestException('Escolha um intervalo de datas válido.');
    }

    return {
      sql: `WITH clock AS (
        SELECT coalesce((SELECT timezone FROM finance_reporting_zones WHERE organization_id=$1),'Europe/Lisbon') AS tz
      ), local_day AS (
        SELECT tz, (now() AT TIME ZONE tz)::date AS today FROM clock
      ), bounds AS (
        SELECT tz,
          CASE $2::text WHEN 'today' THEN today WHEN 'week' THEN date_trunc('week',today)::date
          WHEN 'previous-month' THEN (date_trunc('month',today)-interval '1 month')::date
          WHEN 'year' THEN date_trunc('year',today)::date WHEN 'custom' THEN $3::date
          ELSE date_trunc('month',today)::date END AS start_date,
          CASE $2::text WHEN 'today' THEN today+1 WHEN 'week' THEN date_trunc('week',today)::date+7
          WHEN 'previous-month' THEN date_trunc('month',today)::date
          WHEN 'year' THEN (date_trunc('year',today)+interval '1 year')::date
          WHEN 'custom' THEN $4::date+1
          ELSE (date_trunc('month',today)+interval '1 month')::date END AS end_date
        FROM local_day
      ), scoped AS (
        SELECT m.*, (m.effective_at AT TIME ZONE b.tz)::date AS local_date
        FROM finance_balance_movements m CROSS JOIN bounds b
        WHERE m.organization_id=$1
          AND m.effective_at >= (b.start_date::timestamp AT TIME ZONE b.tz)
          AND m.effective_at < (b.end_date::timestamp AT TIME ZONE b.tz)
          AND ($5::text IS NULL OR coalesce(m.module_key,'general')=$5)
          AND ($6::text IS NULL OR m.kind=$6)
          AND ($7::text IS NULL OR m.status=$7)
          AND ($8::text IS NULL OR m.category_name=$8)
          AND ($9::text IS NULL OR m.method_name=$9)
          AND ($10::text IS NULL OR strpos(lower(concat_ws(' ',m.notes,m.category_name,m.method_name)),lower($10))>0)
      )`,
      params: [
        organization,
        query.period,
        query.period === 'custom' ? query.from : null,
        query.period === 'custom' ? query.to : null,
        query.module ?? null,
        query.kind ?? null,
        query.status ?? null,
        query.category ?? null,
        query.method ?? null,
        query.search?.trim() || null,
      ],
    };
  }

  async report(organization: string, query: FinanceQuery) {
    const { sql, params } = this.scope(organization, query);
    return this.data.transaction('REPEATABLE READ', async (manager) => {
      const rows = await manager.query<Record<string, unknown>[]>(
        `${sql} SELECT ${movementColumns},local_date::text AS local_date FROM scoped
          ORDER BY effective_at DESC,source,id DESC LIMIT ${pageSize + 1} OFFSET $11`,
        [...params, (query.page - 1) * pageSize],
      );
      const summary = await this.summary(organization, query, manager);
      return {
        rows: rows.slice(0, pageSize),
        hasMore: rows.length > pageSize,
        summary,
      };
    });
  }

  async summary(
    organization: string,
    query: FinanceQuery,
    manager = this.data.manager,
  ) {
    const { sql, params } = this.scope(organization, query);
    return manager.query<Record<string, unknown>[]>(
      `${sql} SELECT currency, module_key, category_name, method_name,
          local_date::text AS local_date,
          coalesce(sum(amount_cents) FILTER (WHERE kind='INCOME' AND status='SETTLED'),0)::text AS received,
          coalesce(sum(amount_cents) FILTER (WHERE kind='REFUND' AND status='SETTLED'),0)::text AS refunded,
          coalesce(sum(amount_cents) FILTER (WHERE kind='EXPENSE' AND status='SETTLED'),0)::text AS spent,
          coalesce(sum(amount_cents) FILTER (WHERE kind='INCOME' AND status='PENDING'),0)::text AS incoming,
          coalesce(sum(amount_cents) FILTER (WHERE kind='EXPENSE' AND status='PENDING'),0)::text AS outgoing,
          CASE WHEN GROUPING(local_date)=0 THEN 'DATE'
            WHEN GROUPING(module_key)=0 THEN 'MODULE'
            WHEN GROUPING(category_name)=0 THEN 'CATEGORY'
            WHEN GROUPING(method_name)=0 THEN 'METHOD' ELSE 'TOTAL' END AS dimension
          FROM scoped
          GROUP BY currency,GROUPING SETS ((),(module_key),(category_name),(method_name),(local_date))
          ORDER BY dimension,local_date,module_key,category_name,method_name`,
      params,
    );
  }

  async csv(organization: string, query: FinanceQuery) {
    const { sql, params } = this.scope(organization, query);
    const rows = await this.data.query<
      Record<string, string | number | Date | null>[]
    >(
      `${sql} SELECT ${movementColumns},local_date::text AS local_date FROM scoped
        ORDER BY effective_at DESC,source,id DESC LIMIT ${exportLimit + 1}`,
      params,
    );
    if (rows.length > exportLimit)
      throw new BadRequestException(
        'A exportação está limitada a 5000 movimentos. Reduza o intervalo.',
      );
    const columns = [...movementColumns.split(', '), 'local_date'];
    return (
      '\uFEFF' +
      [
        columns.join(','),
        ...rows.map((row) => columns.map((key) => csvCell(row[key])).join(',')),
      ].join('\r\n')
    );
  }

  private async existing(
    manager: EntityManager,
    organization: string,
    key: string,
    hash: string,
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`finance:${organization}:${key}`],
    );
    const [prior] = await manager.query<{ id: string; request_hash: string }[]>(
      'SELECT id, request_hash FROM finance_entries WHERE organization_id=$1 AND request_key=$2',
      [organization, key],
    );
    if (prior && prior.request_hash !== hash)
      throw new ConflictException('A chave deste pedido já foi utilizada.');
    return prior ? { id: prior.id } : null;
  }

  async record(organization: string, actor: string, input: FinanceEntryDto) {
    const key = input.requestKey.toLowerCase();
    const category = input.category.trim();
    const method = input.method?.trim() || null;
    const notes = input.notes?.trim() ?? '';
    const module = input.module ?? null;
    const hash = requestHash([
      input.kind,
      input.status,
      input.amountCents,
      input.date,
      category,
      method,
      notes,
      module,
    ]);
    if (!validDay(input.date))
      throw new BadRequestException('A data é inválida.');

    return this.data.transaction(async (manager) => {
      const prior = await this.existing(manager, organization, key, hash);
      if (prior) return prior;
      if (!(await this.categories(organization, manager)).includes(category))
        throw new BadRequestException('Selecione uma categoria válida.');
      if (module) {
        const [enabled] = await manager.query<unknown[]>(
          'SELECT 1 FROM organization_modules WHERE organization_id=$1 AND key=$2 AND enabled FOR SHARE',
          [organization, module],
        );
        if (!enabled)
          throw new BadRequestException('Selecione um módulo ativo.');
      }
      const [created] = await manager.query<{ id: string }[]>(
        `WITH inserted AS (
          INSERT INTO finance_entries (organization_id,module_key,kind,status,amount_cents,currency,
            category_name,method_name,notes,effective_at,actor_id,request_key,request_hash)
          VALUES ($1,$2,$3,$4,$5,'EUR',$6,$7,$8,$9::date::timestamp AT TIME ZONE
            coalesce((SELECT timezone FROM finance_reporting_zones WHERE organization_id=$1),'Europe/Lisbon'),$10,$11,$12)
          RETURNING id
        ) SELECT id FROM inserted`,
        [
          organization,
          module,
          input.kind,
          input.status,
          input.amountCents,
          category,
          method,
          notes,
          input.date,
          actor,
          key,
          hash,
        ],
      );
      return created;
    });
  }

  async settleIncome(
    manager: EntityManager,
    organization: string,
    actor: string,
    pendingId: string,
    input: FinanceSettlementDto,
  ) {
    if (!validDay(input.date))
      throw new BadRequestException('Invalid payment date.');
    const key = input.requestKey.toLowerCase();
    const method = input.method?.trim() || null;
    const hash = requestHash([
      'SETTLEMENT',
      pendingId.toLowerCase(),
      input.amountCents,
      input.date,
      method,
    ]);
    const prior = await this.existing(manager, organization, key, hash);
    if (prior) return prior;
    const [pending] = await manager.query<{ id: string }[]>(
      `SELECT id FROM finance_entries WHERE organization_id=$1 AND id=$2
       AND kind='INCOME' AND status='PENDING' AND voids_id IS NULL FOR UPDATE`,
      [organization, pendingId],
    );
    if (!pending) throw new NotFoundException('Pending income not found.');
    const [balance] = await manager.query<{ remaining: number }[]>(
      `SELECT remaining FROM finance_balance_movements m JOIN finance_open_balances b
         USING (organization_id,id) WHERE m.organization_id=$1 AND m.id=$2
         AND m.source='MANUAL' AND m.status='PENDING'`,
      [organization, pendingId],
    );
    if (!balance || input.amountCents > balance.remaining)
      throw new ConflictException('Payment exceeds the outstanding balance.');
    const [created] = await manager.query<{ id: string }[]>(
      `INSERT INTO finance_entries (organization_id,module_key,kind,status,amount_cents,currency,
        category_name,method_name,notes,effective_at,actor_id,request_key,request_hash)
        SELECT organization_id,module_key,kind,'SETTLED',$3,currency,category_name,$4,notes,
          $5::date::timestamp AT TIME ZONE coalesce((SELECT timezone FROM finance_reporting_zones WHERE organization_id=$1),'Europe/Lisbon'),
          $6,$7,$8
        FROM finance_entries WHERE organization_id=$1 AND id=$2 RETURNING id`,
      [
        organization,
        pendingId,
        input.amountCents,
        method,
        input.date,
        actor,
        key,
        hash,
      ],
    );
    await manager.query(
      'INSERT INTO finance_settlements (organization_id,pending_id,payment_id) VALUES ($1,$2,$3)',
      [organization, pendingId, created.id],
    );
    return created;
  }

  async voidEntry(
    organization: string,
    actor: string,
    id: string,
    input: FinanceVoidDto,
  ) {
    const key = input.requestKey.toLowerCase();
    const reason = input.reason.trim();
    if (!reason) throw new BadRequestException('Indique o motivo da anulação.');
    const hash = requestHash(['VOID', id.toLowerCase(), reason]);
    return this.data.transaction(async (manager) => {
      const prior = await this.existing(manager, organization, key, hash);
      if (prior) return prior;
      const [original] = await manager.query<unknown[]>(
        'SELECT id FROM finance_entries WHERE organization_id=$1 AND id=$2 AND voids_id IS NULL FOR UPDATE',
        [organization, id],
      );
      const [activePayment] = await manager.query<unknown[]>(
        `SELECT 1 FROM finance_settlements s WHERE s.organization_id=$1 AND s.pending_id=$2
         AND NOT EXISTS (SELECT 1 FROM finance_entries v WHERE v.organization_id=s.organization_id AND v.voids_id=s.payment_id)`,
        [organization, id],
      );
      if (activePayment)
        throw new ConflictException(
          'Reverse the linked payments before reversing the pending income.',
        );
      if (!original) throw new NotFoundException('Movimento indisponível.');
      const [created] = await manager.query<{ id: string }[]>(
        `WITH inserted AS (
          INSERT INTO finance_entries (organization_id,module_key,kind,status,amount_cents,currency,
            category_name,method_name,notes,effective_at,actor_id,request_key,request_hash,voids_id)
          SELECT organization_id,module_key,kind,status,amount_cents,currency,category_name,
            method_name,$3,effective_at,$4,$5,$6,id
          FROM finance_entries WHERE organization_id=$1 AND id=$2
          ON CONFLICT (organization_id,voids_id) DO NOTHING RETURNING id
        ) SELECT id FROM inserted`,
        [organization, id, reason, actor, key, hash],
      );
      if (!created) throw new ConflictException('O movimento já foi anulado.');
      return created;
    });
  }
}
