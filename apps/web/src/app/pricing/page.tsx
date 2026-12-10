import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";

type PublicPlan = {
  code: string;
  label: string;
  monthlyCents: number | null;
  annualCents: number | null;
  limits: Record<string, number>;
};

const money = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
});

async function Plans() {
  await connection();
  const response = await fetch(
    new URL(
      "/commerce/plans",
      process.env.API_BASE_URL ?? "http://localhost:3001",
    ),
    { cache: "no-store", signal: AbortSignal.timeout(5000) },
  ).catch(() => null);
  if (!response?.ok)
    return <p>Os preços estão temporariamente indisponíveis.</p>;
  const plans = (await response.json()) as PublicPlan[];
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {plans.map((plan) => (
        <article
          key={plan.code}
          className="space-y-4 rounded-xl border bg-card p-6"
        >
          <h2 className="text-xl font-semibold">{plan.label}</h2>
          {plan.monthlyCents !== null && (
            <p>{money.format(plan.monthlyCents / 100)} por mês</p>
          )}
          {plan.annualCents !== null && plan.annualCents > 0 && (
            <p>{money.format(plan.annualCents / 100)} por ano</p>
          )}
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Workspaces próprios: {plan.limits.workspaces}</li>
            <li>Membros por empresa: {plan.limits.members}</li>
            <li>Currículos por conta: {plan.limits.resumes}</li>
          </ul>
        </article>
      ))}
    </div>
  );
}

export default function PricingPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 px-6 py-12">
      <Link href="/">SaaS Platform</Link>
      <section className="space-y-2">
        <h1 className="text-3xl font-semibold">Planos e preços</h1>
        <p>
          Comece no Free sem cartão, com acesso aos módulos Developer e Barber.
        </p>
      </section>
      <Suspense fallback={<p role="status">A consultar os planos…</p>}>
        <Plans />
      </Suspense>
      <section className="space-y-3" aria-labelledby="questions-title">
        <h2 id="questions-title" className="text-2xl font-semibold">
          Perguntas frequentes
        </h2>
        <details>
          <summary>Como escolher entre Free e Premium?</summary>
          <p>
            O Free permite começar sem cartão. Compare os limites acima. O
            Premium oferece mais capacidade e benefícios, com faturação mensal
            ou anual conforme o preço apresentado.
          </p>
        </details>
        <details>
          <summary>Como funcionam os benefícios numa empresa?</summary>
          <p>
            Os benefícios do proprietário patrocinador são aplicados ao
            workspace da empresa. Cada membro conserva o plano da própria conta
            e as permissões do seu papel.
          </p>
        </details>
        <details>
          <summary>O que acontece se cancelar ou a renovação falhar?</summary>
          <p>
            A adesão Premium pode ser gerida na página de assinatura. Um
            cancelamento agendado mantém o acesso até ao fim do período. Uma
            falha de renovação tem uma tolerância de sete dias.
          </p>
        </details>
        <details>
          <summary>O que acontece aos dados ao voltar ao Free?</summary>
          <p>
            Os dados existentes são preservados. Os limites e benefícios do Free
            passam a reger novas operações.
          </p>
        </details>
      </section>
      <Link
        href="/register"
        className="inline-flex rounded-lg bg-primary px-4 py-2 text-primary-foreground"
      >
        Criar conta Free
      </Link>
    </main>
  );
}
