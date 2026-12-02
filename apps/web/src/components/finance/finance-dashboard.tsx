"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { formatMoney, parseMoneyToCents } from "@/lib/value-format";

type Totals = {
  currency: string;
  received: string;
  refunded: string;
  spent: string;
  incoming: string;
  outgoing: string;
  dimension: "TOTAL" | "MODULE" | "CATEGORY" | "METHOD" | "DATE";
  module_key: string | null;
  category_name: string | null;
  method_name: string | null;
  local_date: string | null;
};
type Movement = {
  id: string;
  source: string;
  module_key: string | null;
  effective_at: string;
  local_date: string;
  status: string;
  kind: string;
  category_name: string;
  method_name: string | null;
  notes: string;
  amount_cents: number;
  currency: string;
};
type Report = { rows: Movement[]; hasMore: boolean; summary: Totals[] };
const field = "w-full rounded-md border border-input bg-background px-3 py-2";
const button =
  "rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50";
const periods = {
  today: "Hoje",
  week: "Esta semana",
  month: "Este mês",
  "previous-month": "Mês anterior",
  year: "Este ano",
  custom: "Personalizado",
};
const kinds: Record<string, string> = {
  INCOME: "Receita",
  EXPENSE: "Despesa",
  REFUND: "Reembolso",
};
const states: Record<string, string> = {
  SETTLED: "Liquidado",
  PENDING: "Pendente",
  VOIDED: "Anulado",
  REVERSAL: "Anulação",
};
const money = (value: string | number, currency: string) =>
  formatMoney(Number(value), currency);

function values(event: FormEvent<HTMLFormElement>) {
  return Object.fromEntries(
    [...new FormData(event.currentTarget)].filter(([, v]) => v !== ""),
  );
}

export function FinanceDashboard({
  slug,
  modules,
}: {
  slug: string;
  modules: { key: string; enabled: boolean }[];
}) {
  const [query, setQuery] = useState("period=month");
  const [period, setPeriod] = useState("month");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const mutation = useRef<{ fingerprint: string; requestKey: string } | null>(
    null,
  );
  const [voiding, setVoiding] = useState<Movement | null>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);
  const movementsHeading = useRef<HTMLHeadingElement>(null);
  const voidReason = useRef<HTMLInputElement>(null);
  const base = `/api/organizations/${encodeURIComponent(slug)}/finance`;

  const request = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const response = await fetch(base + path, init);
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = data?.message;
        throw new Error(
          Array.isArray(detail)
            ? detail.join(" ")
            : (detail ?? "O pedido falhou."),
        );
      }
      return data as T;
    },
    [base],
  );

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [result, list] = await Promise.all([
          request<Report>(`?${query}&page=${page}`, { signal: abort.signal }),
          request<string[]>("/categories", { signal: abort.signal }),
        ]);
        if (abort.signal.aborted) return;
        setReport(result);
        setCategories(list);
      } catch (reason) {
        if (!abort.signal.aborted) {
          setReport(null);
          setError(
            reason instanceof Error
              ? reason.message
              : "Não foi possível carregar o financeiro.",
          );
        }
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => abort.abort();
  }, [request, query, page, revision]);

  useEffect(() => {
    if (voiding) voidReason.current?.focus();
  }, [voiding]);

  async function submit(event: FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const body: Record<string, unknown> = values(event);
    if (path === "/entries") {
      const amountCents = parseMoneyToCents(String(body.amount ?? ""));
      if (!amountCents || amountCents < 1) {
        setError(
          "Introduza um valor positivo em euros com até duas casas decimais.",
        );
        return;
      }
      delete body.amount;
      body.amountCents = amountCents;
    }
    if (path !== "/categories") {
      const fingerprint = path + JSON.stringify(body);
      if (mutation.current?.fingerprint !== fingerprint)
        mutation.current = { fingerprint, requestKey: crypto.randomUUID() };
      body.requestKey = mutation.current.requestKey;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      form.reset();
      mutation.current = null;
      if (voiding) {
        setVoiding(null);
        movementsHeading.current?.focus();
      }
      setMessage(
        path === "/categories" ? "Categoria criada." : "Movimento registado.",
      );
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Não foi possível guardar.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section lang="pt-PT" className="min-w-0 space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-semibold">Financeiro</h1>
        <p className="text-sm text-muted-foreground">
          Receitas, despesas e resultado de caixa da organização.
        </p>
      </header>
      {error && (
        <p role="alert" className="rounded-md border p-3">
          {error}
        </p>
      )}
      <p role="status">{loading ? "A carregar o financeiro…" : message}</p>

      <form
        className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-3"
        aria-label="Filtros financeiros"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setQuery(
            new URLSearchParams(
              Object.entries(values(event)).map(([key, value]) => [
                key,
                String(value),
              ]),
            ).toString(),
          );
          setRevision((value) => value + 1);
        }}
      >
        <label>
          Período
          <select
            className={field}
            name="period"
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          >
            {Object.entries(periods).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              De
              <input className={field} type="date" name="from" required />
            </label>
            <label>
              Até
              <input className={field} type="date" name="to" required />
            </label>
          </>
        )}
        <label>
          Módulo
          <select className={field} name="module">
            <option value="">Todos</option>
            <option value="general">Geral</option>
            {modules.map(({ key }) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tipo
          <select className={field} name="kind">
            <option value="">Todos</option>
            {Object.entries(kinds).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estado
          <select className={field} name="status">
            <option value="">Todos</option>
            {Object.entries(states).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Categoria
          <select className={field} name="category">
            <option value="">Todas</option>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Método de pagamento
          <input className={field} name="method" maxLength={80} />
        </label>
        <label>
          Pesquisa
          <input className={field} name="search" maxLength={100} />
        </label>
        <div className="flex items-end gap-2">
          <button className={button}>Aplicar filtros</button>
          <a
            className={button}
            download="financeiro.csv"
            href={base + "/export?" + query}
          >
            Exportar CSV
          </a>
        </div>
      </form>

      {report?.summary
        .filter(({ dimension }) => dimension === "TOTAL")
        .map((row) => {
          const net = BigInt(row.received) - BigInt(row.refunded);
          const result = net - BigInt(row.spent);
          const metrics = [
            ["Recebido", row.received],
            ["Reembolsado", row.refunded],
            ["Recebimento líquido", net.toString()],
            ["Despesas pagas", row.spent],
            ["Receitas pendentes", row.incoming],
            ["Despesas pendentes", row.outgoing],
            ["Resultado de caixa", result.toString()],
          ];
          return (
            <dl
              key={row.currency}
              className="grid grid-cols-2 gap-3 md:grid-cols-4"
            >
              {metrics.map(([label, amount]) => (
                <div key={label} className="rounded-lg border p-3">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="break-words text-lg font-semibold">
                    {money(amount, row.currency)}
                  </dd>
                </div>
              ))}
            </dl>
          );
        })}

      <div className="grid gap-3 lg:grid-cols-2">
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-medium">
            Registar receita ou despesa
          </summary>
          <form
            className="mt-4 grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => void submit(event, "/entries")}
          >
            <label>
              Tipo
              <select className={field} name="kind">
                <option value="INCOME">Receita</option>
                <option value="EXPENSE">Despesa</option>
              </select>
            </label>
            <label>
              Estado
              <select className={field} name="status">
                <option value="SETTLED">Liquidado</option>
                <option value="PENDING">Pendente</option>
              </select>
            </label>
            <label>
              Valor em euros
              <input
                name="amount"
                className={field}
                inputMode="decimal"
                required
              />
            </label>
            <label>
              Data efetiva
              <input className={field} type="date" name="date" required />
            </label>
            <label>
              Categoria
              <select className={field} name="category" required>
                {categories.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              Módulo
              <select className={field} name="module">
                <option value="">Geral</option>
                {modules
                  .filter(({ enabled }) => enabled)
                  .map(({ key }) => (
                    <option key={key} value={key}>
                      {key}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Método
              <input className={field} name="method" maxLength={80} />
            </label>
            <label>
              Observações
              <input className={field} name="notes" maxLength={500} />
            </label>
            <button
              disabled={busy || categories.length === 0}
              className={button}
            >
              Guardar movimento
            </button>
          </form>
        </details>
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-medium">
            Criar categoria
          </summary>
          <form
            className="mt-4 space-y-3"
            onSubmit={(event) => void submit(event, "/categories")}
          >
            <label>
              Nome
              <input className={field} name="name" maxLength={80} required />
            </label>
            <button disabled={busy} className={button}>
              Guardar categoria
            </button>
          </form>
        </details>
      </div>

      <section aria-labelledby="finance-movements">
        <h2
          id="finance-movements"
          tabIndex={-1}
          ref={movementsHeading}
          className="mb-3 text-lg font-semibold"
        >
          Movimentos
        </h2>
        {report?.rows.length === 0 && (
          <p>Sem movimentos para os filtros selecionados.</p>
        )}
        {report && report.rows.length > 0 && (
          <ul className="grid gap-3">
            {report.rows.map((row) => (
              <li className="rounded-lg border p-3" key={row.source + row.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>
                    {kinds[row.kind]} · {row.category_name}
                  </strong>
                  <strong>{money(row.amount_cents, row.currency)}</strong>
                </div>
                <p className="break-words text-sm text-muted-foreground">
                  {row.local_date} · {states[row.status]} ·{" "}
                  {row.module_key ?? "Geral"}
                  {row.method_name ? " · " + row.method_name : ""}
                </p>
                {row.notes && (
                  <p className="break-words text-sm">{row.notes}</p>
                )}
                {row.source === "MANUAL" &&
                  ["SETTLED", "PENDING"].includes(row.status) && (
                    <button
                      type="button"
                      className={button}
                      onClick={(event) => {
                        returnFocus.current = event.currentTarget;
                        setVoiding(row);
                      }}
                    >
                      Anular movimento
                    </button>
                  )}
                {voiding?.id === row.id && row.source === "MANUAL" && (
                  <form
                    className="mt-3 space-y-2"
                    onSubmit={(event) =>
                      void submit(event, "/entries/" + row.id + "/void")
                    }
                  >
                    <p>
                      A anulação fica no histórico e altera os totais deste
                      período.
                    </p>
                    <label>
                      Motivo
                      <input
                        ref={voidReason}
                        name="reason"
                        className={field}
                        required
                        maxLength={500}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button disabled={busy} className={button}>
                        Confirmar anulação
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className={button}
                        onClick={() => {
                          setVoiding(null);
                          returnFocus.current?.focus();
                        }}
                      >
                        Voltar
                      </button>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        {report && (page > 1 || report.hasMore) && (
          <div className="mt-3 flex items-center gap-2">
            <button
              className={button}
              disabled={loading || page === 1}
              onClick={() => setPage(page - 1)}
            >
              Página anterior
            </button>
            <span>Página {page}</span>
            <button
              className={button}
              disabled={loading || !report.hasMore}
              onClick={() => setPage(page + 1)}
            >
              Página seguinte
            </button>
          </div>
        )}
      </section>

      {report &&
        (["MODULE", "CATEGORY", "METHOD", "DATE"] as const).map((dimension) => {
          const rows = report.summary.filter(
            (row) => row.dimension === dimension,
          );
          const title = {
            MODULE: "Por módulo",
            CATEGORY: "Por categoria",
            METHOD: "Por método",
            DATE: "Evolução diária",
          }[dimension];
          return (
            rows.length > 0 && (
              <details className="rounded-lg border p-4" key={dimension}>
                <summary className="cursor-pointer font-medium">
                  {title}
                </summary>
                <ul className="mt-3 space-y-2">
                  {rows.map((row) => {
                    const label =
                      row.local_date ??
                      row.module_key ??
                      row.category_name ??
                      row.method_name ??
                      (dimension === "MODULE" ? "Geral" : "Sem método");
                    return (
                      <li
                        className="break-words text-sm"
                        key={label + row.currency}
                      >
                        {label} · Recebido {money(row.received, row.currency)} ·
                        Reembolsado {money(row.refunded, row.currency)} ·
                        Despesas pagas {money(row.spent, row.currency)}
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
