import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { serverCommerceRequest } from "@/lib/server-commerce";
import {
  AccountStateForm,
  GrantForm,
  type GrantAccount,
  PlanLimitForm,
  PlanPriceForm,
} from "./plan-form";

import {
  BillingOperations,
  DownloadBilling,
  PrivatePlanForm,
  type CommercePlan,
  type BillingRow,
} from "./commerce-forms";
import { AreaOperation } from "./area-operation";

type DashboardData = {
  growth: { starts: string; users: number; companies: number }[];
  distribution: { dimension: string; label: string; total: number }[];
  period: number;
  totals: {
    users: number;
    activeUsers: number;
    workspaces: number;
    activeWorkspaces: number;
  };
  plans: CommercePlan[];
};

type SearchParams = Promise<{
  company?: string | string[];
  weeks?: string | string[];
  pricePlan?: string | string[];
  from?: string;
  to?: string;
}>;

async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const { company: filter, pricePlan, from, to, weeks } = await searchParams;
  const company = typeof filter === "string" ? filter.slice(0, 120) : "";
  const response = await serverCommerceRequest(
    "/super-admin?" +
      new URLSearchParams({ weeks: typeof weeks === "string" ? weeks : "12" }),
  );
  if (!response || response.status === 401) redirect("/login");
  if (response.status === 403) {
    const error = (await response.json()) as { code?: string };
    if (error.code === "PLATFORM_MFA_REQUIRED") redirect("/super-admin/mfa");
    notFound();
  }
  if (!response.ok)
    return (
      <p role="alert">
        Falha ao consultar a administração (HTTP {response.status}).
      </p>
    );
  const { totals, plans, growth, distribution, period } =
    (await response.json()) as DashboardData;
  const [accountsResponse, auditResponse, companiesResponse] =
    await Promise.all([
      serverCommerceRequest("/super-admin/accounts"),
      serverCommerceRequest("/super-admin/audit"),
      serverCommerceRequest(
        "/super-admin/companies?" + new URLSearchParams({ search: company }),
      ),
    ]);
  const historyPlan = plans.find((plan) => plan.code === pricePlan);
  const historyResponse = historyPlan
    ? await serverCommerceRequest(
        "/super-admin/plans/" + historyPlan.code + "/prices",
      )
    : null;
  const priceHistory = historyResponse?.ok
    ? ((await historyResponse.json()) as {
        id: string;
        period: string;
        amountCents: number;
        effectiveAt: string;
        stripeLinked: boolean;
      }[])
    : null;
  const dates = new URLSearchParams();
  if (typeof from === "string" && from) dates.set("from", from);
  if (typeof to === "string" && to) dates.set("to", to);
  const billingResponse = await serverCommerceRequest(
    "/super-admin/billing?" + dates,
  );
  const billing = billingResponse?.ok
    ? ((await billingResponse.json()) as {
        totals: {
          subscriptionCents: string;
          privateCents: string;
          refundCents: string;
          pendingCents: string;
          refusedCents: string;
          monthlyRecurringCents: string;
          recordCount: number;
        };
        rows: BillingRow[];
      })
    : null;
  const accounts = accountsResponse?.ok
    ? ((await accountsResponse.json()) as GrantAccount[])
    : [];
  const audit = auditResponse?.ok
    ? ((await auditResponse.json()) as {
        id: string;
        operation: string;
        subject: string;
        createdAt: string;
        actorEmail: string | null;
      }[])
    : null;
  const companies = companiesResponse?.ok
    ? ((await companiesResponse.json()) as {
        id: string;
        name: string;
        active: boolean;
        ownerEmail: string | null;
        members: number;
        modules: string[];
      }[])
    : null;
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-4 sm:p-6 [&_fieldset]:min-w-0 [&_label]:min-w-0 [&_li]:break-words [&_select]:w-full [&_select]:min-w-0 [&_select]:max-w-full">
      <h1 className="text-3xl font-semibold">Administração da plataforma</h1>
      <Link href="/super-admin/support" className="underline">
        Pedidos de apoio
      </Link>
      <Link href="/super-admin/mfa" className="underline">
        Segundo fator administrativo
      </Link>
      <nav className="flex flex-wrap gap-3">
        {(
          [
            ["accounts", "Utilizadores"],
            ["companies", "Empresas"],
            ["subscriptions", "Assinaturas"],
            ["external-projects", "Projetos externos"],
          ] as const
        ).map(([path, label]) => (
          <Link
            className="underline"
            prefetch={false}
            key={path}
            href={"/super-admin/" + path}
          >
            {label}
          </Link>
        ))}
      </nav>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <dt>Contas</dt>
          <dd>{totals.users}</dd>
        </div>
        <div>
          <dt>Contas ativas</dt>
          <dd>{totals.activeUsers}</dd>
        </div>
        <div>
          <dt>Workspaces</dt>
          <dd>{totals.workspaces}</dd>
        </div>
        <div>
          <dt>Workspaces ativos</dt>
          <dd>{totals.activeWorkspaces}</dd>
        </div>
      </dl>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Indicadores da plataforma</h2>
        <form className="flex flex-wrap items-end gap-2">
          <label>
            Período de crescimento
            <select
              name="weeks"
              defaultValue={String(period)}
              className="block rounded border p-2"
            >
              <option value="4">4 semanas</option>
              <option value="12">12 semanas</option>
              <option value="24">24 semanas</option>
            </select>
          </label>
          <button className="rounded border p-2">Filtrar</button>
        </form>
        <ul className="grid gap-1 sm:grid-cols-2">
          {growth.map((row) => (
            <li key={row.starts}>
              {row.starts.slice(0, 10)} · {row.users} utilizadores ·{" "}
              {row.companies} empresas
            </li>
          ))}
        </ul>
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["module", "Módulos ativos"],
              ["plan", "Planos efetivos"],
              ["state", "Estados comerciais"],
            ] as const
          ).map(([dimension, label]) => (
            <section key={dimension}>
              <h3 className="font-semibold">{label}</h3>
              <ul>
                {distribution
                  .filter((row) => row.dimension === dimension)
                  .map((row) => (
                    <li key={row.label}>
                      {row.label} · {row.total}
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">
          Benefícios dos planos públicos
        </h2>
        {plans
          .filter((plan) => plan.isPublic)
          .map((plan) => (
            <details key={plan.code}>
              <summary>{plan.label}</summary>
              {Object.entries(plan.capabilities).map(([key, enabled]) => (
                <details key={key} className="p-2">
                  <summary>
                    {key} · {enabled ? "Incluído" : "Desativado"}
                  </summary>
                  <AreaOperation
                    operation="benefit"
                    id={plan.code}
                    related={key}
                    active={enabled}
                  />
                </details>
              ))}
            </details>
          ))}
        <Link href="#audit-heading" className="underline">
          Histórico de alterações
        </Link>
      </section>
      {historyPlan && (
        <section className="space-y-2">
          <h2 className="font-semibold">
            Histórico de preços de {historyPlan.label}
          </h2>
          {priceHistory === null ? (
            <p>Histórico indisponível.</p>
          ) : (
            <ul>
              {priceHistory.map((row) => (
                <li key={row.id}>
                  {row.effectiveAt.slice(0, 10)} ·{" "}
                  {row.period === "month" ? "Mensal" : "Anual"} ·{" "}
                  {row.amountCents} cêntimos
                  {row.stripeLinked ? " · Stripe Test Mode" : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {plans
        .filter((plan) => plan.code !== "free")
        .map((plan) => (
          <PlanPriceForm key={plan.code} plan={plan} />
        ))}
      {plans.map((plan) => (
        <PlanLimitForm key={plan.code} plan={plan} />
      ))}
      {accounts.length > 0 && <AccountStateForm accounts={accounts} />}
      {accounts.length > 0 && (
        <GrantForm
          accounts={accounts}
          plans={plans.filter((plan) => plan.enabled)}
        />
      )}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Planos privados</h2>
        <PrivatePlanForm accounts={accounts} />
        {plans
          .filter((plan) => !plan.isPublic)
          .map((plan) => (
            <details key={plan.code}>
              <summary>
                {plan.label} · {plan.enabled ? "Disponível" : "Suspenso"}
              </summary>
              <PrivatePlanForm plan={plan} accounts={accounts} />
            </details>
          ))}
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Financeiro do SaaS</h2>
        <form className="flex flex-wrap items-end gap-3">
          <label>
            De{" "}
            <input
              name="from"
              type="date"
              defaultValue={typeof from === "string" ? from : undefined}
              className="block rounded border p-2"
            />
          </label>
          <label>
            Até{" "}
            <input
              name="to"
              type="date"
              defaultValue={typeof to === "string" ? to : undefined}
              className="block rounded border p-2"
            />
          </label>
          <button className="rounded border px-4 py-2">Filtrar</button>
        </form>
        {billing ? (
          <>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  ["subscriptionCents", "Receitas de assinaturas"],
                  ["privateCents", "Receitas de planos privados"],
                  ["refundCents", "Reembolsos"],
                  ["pendingCents", "Pagamentos pendentes"],
                  ["refusedCents", "Pagamentos recusados"],
                  [
                    "monthlyRecurringCents",
                    "Receita mensal recorrente estimada atual",
                  ],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{billing.totals[key]} cêntimos EUR</dd>
                </div>
              ))}
            </dl>
            <p>
              {billing.rows.length} de {billing.totals.recordCount} registos no
              período.
            </p>
            <DownloadBilling rows={billing.rows} />
            <ul className="max-h-96 list-disc overflow-auto pl-5">
              {billing.rows.map((row) => (
                <li key={row.id}>
                  {row.occurredAt.slice(0, 10)} · {row.id} · {row.status} ·{" "}
                  {row.paidCents} recebido · {row.outstandingCents} em aberto
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p role="alert">
            Falha ao consultar o financeiro. Confirme o período.
          </p>
        )}
        <BillingOperations accounts={accounts} plans={plans} />
      </section>
      <section className="space-y-2" aria-labelledby="company-heading">
        <h2 className="text-xl font-semibold" id="company-heading">
          Empresas
        </h2>
        <form className="flex flex-wrap items-center gap-2">
          <label htmlFor="company">Nome da empresa</label>
          <input
            id="company"
            name="company"
            defaultValue={company}
            className="rounded border px-2 py-1"
          />
          <button type="submit" className="rounded border px-2 py-1">
            Pesquisar
          </button>
        </form>
        {companies === null ? (
          <p>Falha ao consultar as empresas.</p>
        ) : companies.length === 0 ? (
          <p>Nenhuma empresa encontrada.</p>
        ) : (
          <ul className="space-y-2">
            {companies.map((item) => (
              <li key={item.id}>
                {item.name}
                {" ? "}
                {item.active ? "Ativa" : "Inativa"}
                {" ? "}
                {item.ownerEmail ?? "Sem Owner ativo"}
                {" ? "}
                {item.members} membros
                {item.modules.length > 0 && " ? " + item.modules.join(", ")}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2" aria-labelledby="audit-heading">
        <h2 className="text-xl font-semibold" id="audit-heading">
          Auditoria administrativa
        </h2>
        {audit === null ? (
          <p>O histórico administrativo está indisponível.</p>
        ) : audit.length === 0 ? (
          <p>Ainda não existem operações registadas.</p>
        ) : (
          <ul className="space-y-2">
            {audit.map((entry) => (
              <li key={entry.id}>
                {new Date(entry.createdAt).toLocaleString("pt-PT", {
                  timeZone: "Europe/Lisbon",
                })}
                {" ? "}
                {entry.operation}
                {" ? "}
                {entry.subject}
                {" ? "}
                {entry.actorEmail ?? "Conta removida"}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function SuperAdminPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<p role="status">A consultar a administração…</p>}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}
