import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { serverCommerceRequest } from "@/lib/server-commerce";
import { BillingForm } from "./billing-form";
import {
  Assistant,
  SupportForm,
  StudyGuide,
  type Sources,
} from "./support-form";
async function Guidance() {
  const response = await serverCommerceRequest("/commerce/support/contexts");
  if (!response?.ok) return <p>Orientação temporariamente indisponível.</p>;
  return <StudyGuide data={(await response.json()) as Sources} />;
}

async function SupportUsage() {
  const response = await serverCommerceRequest("/commerce/support/usage");
  if (!response?.ok) return <p>Consumo de IA indisponível.</p>;
  const usage = (await response.json()) as {
    requests: string;
    input_tokens: string | null;
    output_tokens: string | null;
  };
  return (
    <p>
      IA nas últimas 24 horas · Pedidos {usage.requests} · Tokens de entrada{" "}
      {usage.input_tokens ?? "indisponíveis"} · Tokens de saída{" "}
      {usage.output_tokens ?? "indisponíveis"}
    </p>
  );
}
async function Requests() {
  const response = await serverCommerceRequest("/commerce/support");
  if (!response?.ok)
    return <p role="alert">Histórico de pedidos indisponível.</p>;
  const tickets = (await response.json()) as {
    id: string;
    subject: string;
    status: "open" | "pending" | "resolved";
    replies: { date: string; message: string }[] | null;
  }[];
  return (
    <ul className="space-y-3">
      {tickets.map((ticket) => (
        <li className="break-words rounded border p-3" key={ticket.id}>
          <strong>{ticket.subject}</strong> ·{" "}
          {
            { open: "Aberto", pending: "Pendente", resolved: "Resolvido" }[
              ticket.status
            ]
          }
          {ticket.replies?.map((reply) => (
            <p className="whitespace-pre-wrap" key={reply.date}>
              {reply.date.slice(0, 10)} · {reply.message}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}

const benefitLabels = {
  reporting: "Relatórios",
  "public-booking": "Reservas públicas",
  "client-portal": "Portal do cliente",
  "advanced-teams": "Gestão avançada de equipas",
  "barber-notifications": "Notificações Barber",
  "advanced-customization": "Personalização avançada",
};

async function AccountBillingHistory() {
  const response = await serverCommerceRequest("/commerce/me/billing-history");
  if (!response?.ok)
    return <p role="alert">Histórico da conta temporariamente indisponível.</p>;
  const rows = (await response.json()) as {
    reference: string;
    kind: string;
    status: string;
    currency: string;
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    occurredAt: string;
    paidAt?: string | null;
  }[];
  const format = (cents: number, currency: string) =>
    new Intl.NumberFormat("pt-PT", { style: "currency", currency }).format(
      cents / 100,
    );
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">Histórico financeiro da conta</h2>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.reference} className="break-words rounded border p-3">
              <p>
                {(row.paidAt ?? row.occurredAt).slice(0, 10)} ·{" "}
                {row.kind === "refund"
                  ? "Reembolso"
                  : row.kind === "invoice"
                    ? "Fatura"
                    : "Recebimento"}{" "}
                · {row.status}
              </p>
              <p>{row.reference}</p>
              <p>
                {row.kind === "refund" ? "Reembolsado" : "Pago"}{" "}
                {format(row.paidCents, row.currency)}
                {row.kind !== "refund" &&
                  ` · Faturado ${format(row.billedCents, row.currency)} · Pendente ${format(row.outstandingCents, row.currency)}`}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p>Sem registos financeiros da assinatura.</p>
      )}
    </section>
  );
}

async function Subscription() {
  const response = await serverCommerceRequest("/commerce/me");
  if (!response || response.status === 401) redirect("/login");
  if (!response.ok)
    return (
      <p role="alert">Falha ao consultar o plano (HTTP {response.status}).</p>
    );
  const plan = (await response.json()) as {
    label: string;
    limits: Record<string, number>;
    capabilities: Record<string, boolean>;
    usage: { workspaces: number; resumes: number };
  };
  const billingResponse = await serverCommerceRequest("/commerce/billing");
  const billing = billingResponse?.ok
    ? ((await billingResponse.json()) as {
        configured: boolean;
        simulation?: boolean;
        account: {
          status: string;
          scenario?: string;
          renewsUntil: string | null;
          graceUntil: string | null;
          cancelScheduled: boolean;
        } | null;
      })
    : null;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-3xl font-semibold">Plano da conta</h1>
      <p>Plano {plan.label}</p>
      <dl className="space-y-2">
        {(
          [
            ["workspaces", "Workspaces próprios"],
            ["resumes", "Currículos por conta"],
          ] as const
        ).map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {plan.usage[key]} de {plan.limits[key]} utilizados
            </dd>
            {plan.usage[key] >= plan.limits[key] && (
              <dd>Limite do plano atingido para novas criações.</dd>
            )}
          </div>
        ))}
      </dl>
      <section aria-labelledby="plan-benefits">
        <h2 id="plan-benefits" className="text-xl font-semibold">
          Benefícios do plano
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          {Object.entries(benefitLabels).map(([key, label]) => (
            <li key={key}>
              {label} — {plan.capabilities[key] ? "incluído" : "fora do plano"}
            </li>
          ))}
        </ul>
      </section>
      <Link href="/pricing">Comparar planos</Link>
      {billing?.simulation && (
        <p>
          Simula??o local
          {billing.account?.scenario ? " ? " + billing.account.scenario : ""}
        </p>
      )}
      {billing?.account && (
        <div>
          <p>Estado da cobrança: {billing.account.status}</p>
          {billing.account.renewsUntil &&
            billing.account.status === "active" &&
            !billing.account.cancelScheduled && (
              <p>
                Próxima renovação:{" "}
                {new Date(billing.account.renewsUntil).toLocaleDateString(
                  "pt-PT",
                  { timeZone: "Europe/Lisbon" },
                )}
              </p>
            )}
          {billing.account.graceUntil &&
            billing.account.status === "past_due" && (
              <p>
                Tolerância até{" "}
                {new Date(billing.account.graceUntil).toLocaleDateString(
                  "pt-PT",
                  { timeZone: "Europe/Lisbon" },
                )}
              </p>
            )}
          {billing.account.cancelScheduled && (
            <p>Renovação cancelada no fim do período.</p>
          )}
        </div>
      )}
      {billing?.configured ? (
        <BillingForm account={Boolean(billing.account)} />
      ) : (
        <p>Cobrança Stripe por configurar.</p>
      )}
      <Suspense fallback={<p role="status">A consultar histórico…</p>}>
        <AccountBillingHistory />
      </Suspense>
      <Assistant />
      <Suspense fallback={null}>
        <Guidance />
      </Suspense>
      <Suspense fallback={null}>
        <SupportUsage />
      </Suspense>
      <SupportForm />
      <Suspense fallback={<p role="status">A consultar pedidos…</p>}>
        <Requests />
      </Suspense>
    </main>
  );
}

export default function SubscriptionPage() {
  return (
    <Suspense fallback={<p role="status">A consultar o plano…</p>}>
      <Subscription />
    </Suspense>
  );
}
