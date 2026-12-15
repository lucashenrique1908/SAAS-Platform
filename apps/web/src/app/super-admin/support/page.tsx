import { Suspense } from "react";
import Link from "next/link";
import { serverCommerceRequest } from "@/lib/server-commerce";
import { ReplyForm } from "./reply-form";
import { Monitoring } from "./monitoring";

type Ticket = {
  id: string;
  subject: string;
  description: string;
  status: "open" | "pending" | "resolved";
  due_at: string | null;
  opened_at: string;
  category: string;
  replies: { date: string; message: string }[] | null;
};

async function Queue() {
  const response = await serverCommerceRequest("/commerce/support/queue");
  if (!response?.ok)
    return (
      <p role="alert">
        Fila indisponível. Confirme a sessão e o segundo fator administrativo.
      </p>
    );
  const tickets = (await response.json()) as Ticket[];
  const now = new Date().getTime();
  const labels = { open: "Aberto", pending: "Pendente", resolved: "Resolvido" };
  return (
    <>
      <p>
        Até 100 pedidos. A aguardar primeira resposta nesta lista —{" "}
        {tickets.filter((t) => t.due_at).length}
      </p>
      <ul className="space-y-4">
        {tickets.map((t) => {
          const hours = t.due_at
            ? (Date.parse(t.due_at) - now) / 3600000
            : null;
          return (
            <li className="space-y-2 break-words rounded border p-4" key={t.id}>
              <h2 className="font-semibold">{t.subject}</h2>
              <p>
                {t.opened_at.slice(0, 10)} · {labels[t.status]} · {t.category}
              </p>
              {hours !== null && (
                <p>
                  {hours <= 0
                    ? "Prazo ultrapassado"
                    : "Primeira resposta em até " + Math.ceil(hours) + " h"}
                </p>
              )}
              <p className="whitespace-pre-wrap">{t.description}</p>
              {t.replies?.map((reply) => (
                <p
                  key={reply.date}
                  className="whitespace-pre-wrap rounded border p-2"
                >
                  {reply.date.slice(0, 10)} · {reply.message}
                </p>
              ))}
              {t.status !== "resolved" && <ReplyForm id={t.id} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}
async function Metrics() {
  const response = await serverCommerceRequest("/commerce/support/metrics");
  if (!response?.ok) return <p role="alert">Indicadores indisponíveis.</p>;
  const metrics = (await response.json()) as Record<string, string | null>;
  const labels = {
    open: "Abertos",
    pending: "Pendentes",
    resolved: "Resolvidos",
    overdue: "Sem resposta há 24 h",
    mail_failures: "E-mails com falha",
    queued: "Avisos em fila",
    test_renewals: "Renovações em atraso (teste)",
    requests: "Pedidos de IA (24 h)",
    database_status: "Ligação à base de dados",
    challenges: "Pedidos bloqueados por MFA (24 h)",
    channel_errors: "Falhas de SMS e WhatsApp simulados",
    simulated_disputes: "Disputas simuladas acumuladas",
    failures: "Falhas de IA (24 h)",
    input_tokens: "Tokens de entrada (24 h)",
    output_tokens: "Tokens de saída (24 h)",
    estimated_micros:
      "Custo estimado de IA (24 h, milionésimos da moeda configurada)",
  };
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">Indicadores de apoio</h2>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(labels).map(([key, label]) => (
          <div key={key} className="rounded border p-3">
            <dt>{label}</dt>
            <dd className="font-semibold">{metrics[key] ?? "Indisponível"}</dd>
          </div>
        ))}
      </dl>
      {Number(metrics.overdue) > 0 && (
        <p role="alert">Há pedidos fora do prazo da primeira resposta.</p>
      )}
      {Number(metrics.mail_failures) > 0 && (
        <p role="alert">Verifique as tentativas de entrega de e-mail.</p>
      )}
    </section>
  );
}
export default function SupportQueue() {
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
      <Link className="underline" href="/super-admin">
        Administração
      </Link>
      <h1 className="text-3xl font-semibold">Pedidos de apoio</h1>
      <Suspense fallback={<p role="status">A consultar indicadores…</p>}>
        <Monitoring />
        <Metrics />
      </Suspense>
      <Suspense fallback={<p role="status">A consultar pedidos…</p>}>
        <Queue />
      </Suspense>
    </main>
  );
}
