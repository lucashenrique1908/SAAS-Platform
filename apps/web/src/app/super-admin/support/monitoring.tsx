import { serverCommerceRequest } from "@/lib/server-commerce";
type Report = {
  availability?: {
    provider: string;
    state: "unconfigured" | "operational" | "unavailable" | "unknown";
    checked: string | null;
  }[];
  observed: string;
  micros: string;
  unresolved: number;
  budget: { limit: number; exhausted: boolean } | null;
  providers: {
    provider: string;
    requests: number;
    failures: number;
    observed: string;
  }[];
  checks: {
    period: string;
    quality: string;
    secrets_scan: string;
    received_at: string;
  }[];
};
type Incident = { kind: string; hour: string; occurrences: number };
function date(value: string) {
  return new Date(value).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" });
}
export async function Monitoring() {
  const overview = await serverCommerceRequest("/maintenance/overview");
  if (!overview?.ok)
    return (
      <p role="alert">
        Monitorização indisponível. Confirme a sessão e o segundo fator.
      </p>
    );
  const report = (await overview.json()) as Report;
  const response = await serverCommerceRequest("/commerce/support/incidents");
  const incidents = response?.ok
    ? ((await response.json()) as Incident[])
    : null;
  return (
    <section className="space-y-4 rounded-xl border p-4">
      <h2 className="text-xl font-semibold">Monitorização operacional</h2>
      <p>API e PostgreSQL responderam em {date(report.observed)} (Lisboa).</p>
      <p>
        IA nas últimas 24 h · {report.micros} /{" "}
        {report.budget?.limit ?? "limite não configurado"} em milionésimos,
        incluindo reservas.
      </p>
      {report.budget?.exhausted && (
        <p role="alert">Limite diário de IA atingido.</p>
      )}
      {report.unresolved > 0 && (
        <p role="alert">
          {report.unresolved} pagamentos requerem reconciliação.
        </p>
      )}
      <h3 className="font-semibold">Disponibilidade dos pontos de acesso</h3>
      <p>
        As verificações públicas de rede não confirmam as permissões da conta
        nem a entrega.
      </p>
      <ul>
        {report.availability?.map((p) => (
          <li key={p.provider}>
            {p.provider} ·{" "}
            {
              {
                unconfigured: "Não configurado",
                operational: "Operacional",
                unavailable: "Indisponível",
                unknown: "Desconhecido",
              }[p.state]
            }{" "}
            · {p.checked ? date(p.checked) : "Sem verificação"}
          </li>
        ))}
      </ul>
      <h3 className="font-semibold">Fornecedores · últimas 24 h</h3>
      {report.providers.length === 0 && <p>Sem atividade registada.</p>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {report.providers.map((p) => (
          <li className="rounded border p-3" key={p.provider}>
            <strong>{p.provider}</strong>
            <p>
              {p.requests} registos · {p.failures} falhas ou alertas
            </p>
            <p>Última atividade em {date(p.observed)}</p>
            {p.failures > 0 && <p role="alert">Rever ocorrências</p>}
          </li>
        ))}
      </ul>
      <h3 className="font-semibold">
        Incidentes e sinais de segurança · 30 dias
      </h3>
      {!incidents ? (
        <p>Histórico indisponível.</p>
      ) : !incidents.length ? (
        <p>Sem ocorrências registadas.</p>
      ) : (
        <ul className="max-h-64 overflow-auto break-words">
          {incidents.map((i) => (
            <li key={i.kind + i.hour}>
              {date(i.hour)} · {i.kind} · {i.occurrences}
            </li>
          ))}
        </ul>
      )}
      {["weekly", "monthly"].map((period) => {
        const results = report.checks.filter((c) => c.period === period);
        return (
          <div key={period}>
            <h3 className="font-semibold">
              {period === "weekly"
                ? "Verificações semanais"
                : "Revisões mensais"}
            </h3>
            {!results.length ? (
              <p>Sem resultados recebidos.</p>
            ) : (
              results.map((c) => (
                <p key={c.received_at}>
                  {date(c.received_at)} · Qualidade {c.quality} · Segredos{" "}
                  {c.secrets_scan}
                </p>
              ))
            )}
          </div>
        );
      })}
    </section>
  );
}
