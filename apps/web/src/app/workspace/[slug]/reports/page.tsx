"use client";

import { reportCommercialRestriction } from "@/lib/auth-api";
import { type FormEvent, useEffect, useState } from "react";
import { useWorkspace } from "@/components/workspace/workspace-shell";
import { formatMoney } from "@/lib/value-format";
import { financeTotals } from "@/lib/finance-totals";

type Totals = {
  currency: string;
  received: string;
  refunded: string;
  spent: string;
  incoming: string;
  outgoing: string;
  dimension: string;
  module_key: string | null;
  category_name: string | null;
  method_name: string | null;
  local_date: string | null;
};
type Count = {
  name: string;
  demand?: number;
  completed: number;
  scheduled?: number;
  cancelled?: number;
};
type Receipt = {
  name: string;
  currency: string;
  received: string;
  refunded: string;
};
type Operations = {
  counts: Record<
    | "created"
    | "appointments"
    | "reservations"
    | "pending"
    | "confirmed"
    | "completed"
    | "cancelled"
    | "expired"
    | "noShow",
    number
  > & { expectedCents?: string };
  clients: Record<"served" | "visits" | "recurring" | "new", number>;
  services: Count[];
  serviceReceipts: Receipt[];
  professionals: Count[];
  professionalReceipts: Receipt[];
  days: { day: string; demand: number; completed: number }[];
  hours: { hour: number; demand: number }[];
};
const developerMetrics = {
  projectsCreated: "Projetos criados",
  tasksCompleted: "Tarefas concluídas",
  activeIterations: "Sprints no período",
  applicationsReceived: "Candidaturas recebidas",
} as const;
type DeveloperOperations = Record<keyof typeof developerMetrics, number>;

type Window = {
  window: { start: string; end: string };
  financial: Totals[];
  operations: Operations | null;
  operationalReports: { developer?: DeveloperOperations };
};
type Report = { current: Window; previous: Window; timezone: string };
const input = "w-full rounded-md border border-input bg-background px-3 py-2";
const money = (value: string, currency: string) =>
  formatMoney(Number(value), currency);
const periodOptions = {
  day: "Diário",
  week: "Semanal",
  month: "Mensal",
  quarter: "Trimestral",
  year: "Anual",
  custom: "Personalizado",
};
const counts = {
  created: "Criados",
  appointments: "Serviços agendados",
  reservations: "Reservas",
  pending: "Pendentes",
  confirmed: "Confirmados",
  completed: "Concluídos",
  cancelled: "Cancelados",
  expired: "Expirados",
  noShow: "Faltas",
} as const;
const clients = {
  new: "Novos registos",
  served: "Registos atendidos",
  recurring: "Registos recorrentes",
  visits: "Atendimentos ligados a um registo",
} as const;

export default function ReportPage() {
  const workspace = useWorkspace();
  if (workspace.role === "member") {
    return (
      <section lang="pt-PT" className="space-y-2 p-4">
        <h1 className="text-2xl font-semibold">Relatórios</h1>
        <p>Os relatórios consolidados estão disponíveis a gestores.</p>
      </section>
    );
  }
  return (
    <ReportView
      slug={workspace.organization.slug}
      modules={workspace.modules}
    />
  );
}

function ReportView({
  slug,
  modules,
}: {
  slug: string;
  modules: { key: string; enabled: boolean }[];
}) {
  const [period, setPeriod] = useState("month");
  const [query, setQuery] = useState("period=month");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const path = `/api/organizations/${encodeURIComponent(slug)}`;

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(path + "/reports?" + query, {
          signal: abort.signal,
          cache: "no-store",
        });
        if (!response.ok) {
          reportCommercialRestriction(await response.json().catch(() => null));
          throw new Error("Não foi possível carregar os relatórios.");
        }
        const data = (await response.json()) as Report;
        if (!abort.signal.aborted) setReport(data);
      } catch {
        if (!abort.signal.aborted) {
          setReport(null);
          setError("Não foi possível carregar os relatórios.");
        }
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => abort.abort();
  }, [path, query, revision]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const qs = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget))
      if (value) qs.set(key, String(value));
    setQuery(qs.toString());
    setRevision((value) => value + 1);
  }

  return (
    <section lang="pt-PT" className="min-w-0 space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-semibold">Relatórios</h1>
        <p className="text-sm text-muted-foreground">
          Compare o financeiro e a operação entre períodos.
        </p>
      </header>
      <form
        className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={apply}
        aria-label="Filtros de relatório"
      >
        <label>
          Período
          <select
            className={input}
            name="period"
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          >
            {Object.entries(periodOptions).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Módulo
          <select className={input} name="module">
            <option value="">Todos</option>
            <option value="general">Geral</option>
            {modules.map(({ key }) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              De
              <input className={input} name="from" type="date" required />
            </label>
            <label>
              Até
              <input className={input} name="to" type="date" required />
            </label>
          </>
        )}
        <button
          className="self-end rounded-md border px-3 py-2 font-medium"
          disabled={loading}
        >
          Atualizar relatório
        </button>
      </form>
      {loading && <p role="status">A calcular os indicadores…</p>}
      {error && <p role="alert">{error}</p>}
      {report && !loading && (
        <>
          <p className="text-sm text-muted-foreground">
            Período {report.current.window.start} a {report.current.window.end}.
            Comparação com {report.previous.window.start} a{" "}
            {report.previous.window.end}. Fuso {report.timezone}.
          </p>
          <FinanceReport
            report={report}
            exportBase={path + "/finance/export"}
            module={new URLSearchParams(query).get("module")}
          />
          {report.current.operations ? (
            <OperationsReport
              current={report.current.operations}
              previous={report.previous.operations}
            />
          ) : (
            !report.current.operationalReports?.developer && (
              <p>
                Dados operacionais indisponíveis para os módulos selecionados.
              </p>
            )
          )}
          {report.current.operationalReports?.developer && (
            <section className="space-y-3 rounded-lg border bg-background p-4">
              <h2 className="font-semibold">Operações Developer</h2>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  Object.keys(developerMetrics) as (keyof DeveloperOperations)[]
                ).map((metric) => (
                  <div key={metric}>
                    <dt className="text-sm">{developerMetrics[metric]}</dt>
                    <dd className="text-xl font-semibold">
                      {report.current.operationalReports.developer?.[metric]}
                    </dd>
                    <dd className="text-sm text-muted-foreground">
                      Período anterior{" "}
                      {report.previous.operationalReports?.developer?.[
                        metric
                      ] ?? 0}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </>
      )}
    </section>
  );
}

function FinanceReport({
  report,
  exportBase,
  module,
}: {
  report: Report;
  exportBase: string;
  module: string | null;
}) {
  const totals = report.current.financial.filter(
    (row) => row.dimension === "TOTAL",
  );
  const previous = report.previous.financial.filter(
    (row) => row.dimension === "TOTAL",
  );
  const parameters = new URLSearchParams({
    period: "custom",
    from: report.current.window.start,
    to: report.current.window.end,
  });
  if (module) parameters.set("module", module);
  return (
    <section aria-labelledby="report-finance" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold" id="report-finance">
          Financeiro
        </h2>
        <a
          className="rounded-md border px-3 py-2 text-sm"
          download="relatorio-financeiro.csv"
          href={exportBase + "?" + parameters.toString()}
        >
          Exportar movimentos CSV
        </a>
      </div>
      {!totals.length && <p>Sem movimentos financeiros no período.</p>}
      {totals.map((row) => {
        const prior = previous.find((item) => item.currency === row.currency);
        const values = financeTotals(row);
        const old = prior && financeTotals(prior);
        const metrics = [
          ["Recebido", row.received, prior?.received],
          ["Despesas pagas", row.spent, prior?.spent],
          ["Resultado de caixa", values.cash, old?.cash],
          ["Por receber", row.incoming, prior?.incoming],
          ["Reembolsado", row.refunded, prior?.refunded],
          ["Recebimento líquido", values.net, old?.net],
          ["Despesas pendentes", row.outgoing, prior?.outgoing],
        ];
        return (
          <dl
            key={row.currency}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {metrics.map(([label, amount, before]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold">
                  {money(amount ?? "0", row.currency)}
                </dd>
                <dd className="text-sm text-muted-foreground">
                  {before === undefined
                    ? "Sem valores no período anterior"
                    : "Anterior " + money(before, row.currency)}
                </dd>
              </div>
            ))}
          </dl>
        );
      })}
      {(["MODULE", "CATEGORY", "METHOD", "DATE"] as const).map((dimension) => {
        const label = {
          MODULE: "Módulo",
          CATEGORY: "Categoria",
          METHOD: "Método de pagamento",
          DATE: "Dia",
        }[dimension];
        const groups = report.current.financial.filter(
          (row) => row.dimension === dimension,
        );
        return (
          groups.length > 0 && (
            <details className="rounded-lg border p-3" key={dimension}>
              <summary className="cursor-pointer">
                Detalhe por {label.toLowerCase()}
              </summary>
              <ul className="mt-2 space-y-1 text-sm">
                {groups.map((row) => {
                  const name =
                    row.module_key ??
                    row.category_name ??
                    row.method_name ??
                    row.local_date ??
                    (dimension === "MODULE" ? "Geral" : "Sem método");
                  return (
                    <li key={name + row.currency}>
                      {name} · Recebido {money(row.received, row.currency)} ·
                      Pago {money(row.spent, row.currency)} · Caixa{" "}
                      {money(financeTotals(row).cash, row.currency)}
                    </li>
                  );
                })}
              </ul>
            </details>
          )
        );
      })}
    </section>
  );
}

function OperationsReport({
  current,
  previous,
}: {
  current: Operations;
  previous: Operations | null;
}) {
  const knownOutcomes = current.counts.completed + current.counts.noShow;
  const absenceRate =
    knownOutcomes > 0
      ? new Intl.NumberFormat("pt-PT", {
          style: "percent",
          maximumFractionDigits: 1,
        }).format(current.counts.noShow / knownOutcomes)
      : null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section
        aria-label="Agendamentos"
        className="space-y-3 rounded-lg border p-4"
      >
        <h2 className="text-lg font-semibold">Agendamentos</h2>
        <dl className="grid grid-cols-2 gap-3">
          {Object.entries(counts).map(([key, label]) => {
            const metric = key as keyof typeof counts;
            return (
              <div key={key}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd>
                  {current.counts[metric]}
                  {previous && (
                    <span className="ml-2 text-sm text-muted-foreground">
                      Anterior {previous.counts[metric]}
                    </span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
        {absenceRate && (
          <p className="text-sm">
            Taxa de faltas {absenceRate} entre serviços concluídos e faltas
            registadas.
          </p>
        )}
        {current.counts.expectedCents !== undefined && (
          <p className="text-sm">
            Valor previsto {money(current.counts.expectedCents, "EUR")}
          </p>
        )}
        {current.hours.length > 0 && (
          <details>
            <summary>Procura por hora</summary>
            <ul className="mt-2 text-sm">
              {current.hours.map((row) => (
                <li key={row.hour}>
                  {row.hour}:00 · {row.demand} marcações
                </li>
              ))}
            </ul>
          </details>
        )}
        {current.days.length > 0 && (
          <details>
            <summary>Procura por dia</summary>
            <ul className="mt-2 text-sm">
              {current.days.map((row) => (
                <li key={row.day}>
                  {row.day} · {row.demand} marcações
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="text-sm text-muted-foreground">
          A ocupação histórica exige o histórico da capacidade disponível.
        </p>
      </section>
      <section
        aria-label="Serviços"
        className="space-y-3 rounded-lg border p-4"
      >
        <h2 className="text-lg font-semibold">Serviços</h2>
        <p className="text-sm text-muted-foreground">
          O ranking por quantidade conta serviços concluídos. Os recebimentos
          seguem a data do pagamento.
        </p>
        {current.services.length ? (
          <ol className="space-y-2">
            {current.services.map((row) => (
              <li key={row.name}>
                {row.name} · {row.completed} concluídos · {row.demand} marcações
                {previous && (
                  <span className="ml-2 text-sm text-muted-foreground">
                    Anterior{" "}
                    {previous.services.find((value) => value.name === row.name)
                      ?.completed ?? "fora do ranking"}
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p>Sem marcações neste período.</p>
        )}
        <ReceiptList
          label="Recebimentos por serviço"
          rows={current.serviceReceipts}
        />
      </section>
      <section
        aria-label="Profissionais"
        className="space-y-3 rounded-lg border p-4"
      >
        <h2 className="text-lg font-semibold">Profissionais</h2>
        {current.professionals.length ? (
          <ul className="space-y-2">
            {current.professionals.map((row) => (
              <li key={row.name}>
                {row.name} · {row.completed} concluídos · {row.cancelled}{" "}
                cancelados
                {previous && (
                  <span className="ml-2 text-sm text-muted-foreground">
                    Anterior{" "}
                    {previous.professionals.find(
                      (value) => value.name === row.name,
                    )?.completed ?? "fora do ranking"}{" "}
                    concluídos
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>Sem atividade neste período.</p>
        )}
        <ReceiptList
          label="Recebimentos por profissional"
          rows={current.professionalReceipts}
        />
      </section>
      <section
        aria-label="Clientes"
        className="space-y-3 rounded-lg border p-4"
      >
        <h2 className="text-lg font-semibold">Clientes</h2>
        <dl className="space-y-2">
          {Object.entries(clients).map(([key, label]) => (
            <div key={key}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd>
                {current.clients[key as keyof Operations["clients"]]}
                {previous && (
                  <span className="ml-2 text-sm text-muted-foreground">
                    Anterior{" "}
                    {previous.clients[key as keyof Operations["clients"]]}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">
          As contagens usam registos de cliente. A mesma pessoa pode ter mais de
          um registo.
        </p>
      </section>
    </div>
  );
}

function ReceiptList({ label, rows }: { label: string; rows: Receipt[] }) {
  return (
    rows.length > 0 && (
      <details>
        <summary>{label}</summary>
        <ul className="mt-2 space-y-1 text-sm">
          {rows.map((row) => (
            <li key={row.name + row.currency}>
              {row.name} · {money(row.received, row.currency)} recebidos ·{" "}
              {money(row.refunded, row.currency)} reembolsados
            </li>
          ))}
        </ul>
      </details>
    )
  );
}
