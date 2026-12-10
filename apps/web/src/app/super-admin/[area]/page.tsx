import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { serverCommerceRequest } from "@/lib/server-commerce";
import { AreaOperation } from "../area-operation";

const areas = {
  accounts: "Utilizadores",
  companies: "Empresas",
  subscriptions: "Assinaturas e concessões",
  "external-projects": "Projetos externos",
} as const;
type Area = keyof typeof areas;
type Search = Record<string, string | string[] | undefined>;
type Item = Record<string, string | number | boolean | null | undefined>;
type History = {
  id: string;
  operation: string;
  reason: string;
  createdAt: string;
};
const ids = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const filters: Record<Area, [string, string][]> = {
  accounts: [
    ["search", "Email"],
    ["plan", "Código do plano"],
    ["state", "Estado comercial"],
    ["situation", "Situação da conta"],
  ],
  companies: [["search", "Nome"]],
  subscriptions: [
    ["search", "Email"],
    ["source", "Origem"],
    ["state", "Estado"],
  ],
  "external-projects": [
    ["search", "Projeto"],
    ["client", "Cliente"],
    ["company", "Empresa"],
    ["kind", "Categoria"],
    ["state", "Estado"],
    ["category", "Categoria do erro"],
  ],
};
async function guarded(path: string) {
  const response = await serverCommerceRequest(path);
  if (!response || response.status === 401) redirect("/login");
  if (response.status === 403) {
    const error = (await response.json()) as { code?: string };
    if (error.code === "PLATFORM_MFA_REQUIRED") redirect("/super-admin/mfa");
    notFound();
  }
  return response;
}
function HistoryList({ history }: { history: History[] }) {
  return (
    <section>
      <h3 className="font-semibold">Auditoria</h3>
      {history.length ? (
        <ul>
          {history.map((row) => (
            <li key={row.id}>
              {row.createdAt.slice(0, 10)} · {row.operation} · {row.reason}
            </li>
          ))}
        </ul>
      ) : (
        <p>Sem registos.</p>
      )}
    </section>
  );
}
type CompanyDetail = {
  company: { id: string; name: string; active: boolean };
  plan: { label: string; limits: Record<string, number> };
  usage: Record<string, number>;
  history: History[];
};
type AccountDetail = {
  account: { email: string };
  memberships: { slug: string; name: string; role: string }[];
  grants: {
    id: string;
    planCode: string;
    startsAt: string;
    endsAt: string | null;
    revokedAt: string | null;
    reason: string;
  }[];
  history: History[];
};
type ProjectDetail = {
  project: { id: string; name: string; active: boolean };
  credentials: {
    id: string;
    scopes: string[];
    expiresAt: string;
    revokedAt: string | null;
    lastUsedAt: string | null;
  }[];
  events: { id: string; kind: string; createdAt: string }[];
  history: History[];
};
type Errors = {
  rows: {
    id: string;
    correlationId: string;
    category: string;
    status: number;
    createdAt: string;
  }[];
  next: string | null;
};
const labels: Record<string, string> = {
  members: "Membros",
  professionals: "Profissionais",
  services: "Serviços",
  customers: "Clientes",
  freelanceClients: "Clientes freelance",
  freelanceProjects: "Projetos freelance ativos",
};

async function Detail({
  area,
  id,
  query,
}: {
  area: Area;
  id: string;
  query: URLSearchParams;
}) {
  const detail = await guarded("/super-admin/" + area + "/" + id);
  if (!detail.ok) return <p role="alert">Detalhes indisponíveis.</p>;
  if (area === "subscriptions") {
    const row = (await detail.json()) as {
      account: {
        id: string;
        email: string;
        planCode: string;
        planLabel: string;
      };
      stripe: Item[];
      simulation: Item[];
      billing: Item[];
      grants: Item[];
      audit: History[];
    };
    const sections = [
      {
        title: "Assinatura Stripe",
        records: row.stripe,
        fields: columns.subscriptions,
      },
      {
        title: "Simulação local",
        records: row.simulation,
        fields: columns.subscriptions,
      },
      {
        title: "Movimentos de faturação",
        records: row.billing,
        fields: [
          ["reference", "Referência"],
          ["origin", "Origem"],
          ["kind", "Tipo"],
          ["status", "Estado"],
          ["billedCents", "Faturado em cêntimos EUR"],
          ["paidCents", "Pago em cêntimos EUR"],
          ["outstandingCents", "Pendente em cêntimos EUR"],
          ["occurredAt", "Data"],
          ["paidAt", "Data de pagamento"],
        ],
      },
      {
        title: "Concessões",
        records: row.grants,
        fields: [
          ["plan", "Plano"],
          ["startsAt", "Início"],
          ["endsAt", "Fim"],
          ["revokedAt", "Revogação"],
          ["reason", "Motivo"],
        ],
      },
    ];
    return (
      <section className="space-y-4 rounded border p-4">
        <h2 className="text-xl">{row.account.email}</h2>
        <p>
          Plano atual: {row.account.planLabel} ({row.account.planCode})
        </p>
        {sections.map(({ title, records, fields }) => (
          <section key={title}>
            <h3 className="font-semibold">{title}</h3>
            {records.length === 0 && <p>Sem registos.</p>}
            {records.map((record, index) => (
              <dl
                className="my-2 rounded border p-2"
                key={String(record.id ?? record.reference ?? index)}
              >
                {fields
                  .filter(([field]) => field in record)
                  .map(([field, label]) => (
                    <div key={field}>
                      <dt className="font-medium">{label}</dt>
                      <dd>{display(record[field])}</dd>
                    </div>
                  ))}
              </dl>
            ))}
          </section>
        ))}
        <HistoryList history={row.audit} />
      </section>
    );
  }
  if (area === "companies") {
    const row = (await detail.json()) as CompanyDetail;
    return (
      <section className="space-y-3 rounded border p-4">
        <h2 className="text-xl">{row.company.name}</h2>
        <p>Plano {row.plan.label}</p>
        <dl>
          {Object.entries(row.usage).map(([key, value]) => (
            <div key={key}>
              <dt>{labels[key] ?? key}</dt>
              <dd>
                {value} / {row.plan.limits[key] ?? "—"}
              </dd>
            </div>
          ))}
        </dl>
        <AreaOperation
          operation="company"
          id={id}
          active={row.company.active}
        />
        <HistoryList history={row.history} />
      </section>
    );
  }
  if (area === "accounts") {
    const row = (await detail.json()) as AccountDetail;
    return (
      <section className="space-y-3 rounded border p-4">
        <h2 className="text-xl">{row.account.email}</h2>
        <h3>Workspaces e papéis</h3>
        <ul>
          {row.memberships.map((m) => (
            <li key={m.slug}>
              {m.name} · {m.role}
            </li>
          ))}
        </ul>
        <h3>Concessões</h3>
        <ul>
          {row.grants.map((g) => (
            <li key={g.id}>
              {g.planCode} · {g.startsAt.slice(0, 10)} ·{" "}
              {g.revokedAt
                ? "revogada"
                : (g.endsAt?.slice(0, 10) ?? "permanente")}{" "}
              · {g.reason}
            </li>
          ))}
        </ul>
        <HistoryList history={row.history} />
      </section>
    );
  }
  const row = (await detail.json()) as ProjectDetail;
  const errorQuery = new URLSearchParams();
  for (const key of ["category", "before"]) {
    const value = query.get(key);
    if (value) errorQuery.set(key, value);
  }
  const errorsResponse = await guarded(
    "/super-admin/external-projects/" + id + "/errors?" + errorQuery,
  );
  const errors = errorsResponse.ok
    ? ((await errorsResponse.json()) as Errors)
    : null;
  const next = new URLSearchParams(query);
  if (errors?.next) next.set("before", errors.next);
  return (
    <section className="space-y-3 rounded border p-4">
      <h2 className="text-xl">{row.project.name}</h2>
      <AreaOperation
        operation="integration"
        id={id}
        active={row.project.active}
      />
      <h3>Credenciais</h3>
      <ul className="space-y-2">
        {row.credentials.map((c) => (
          <li key={c.id}>
            <p>
              {c.id} · {c.scopes.join(", ")} · vence {c.expiresAt.slice(0, 10)}{" "}
              · último uso {c.lastUsedAt?.slice(0, 10) ?? "—"}
            </p>
            {c.revokedAt ? (
              <p>Revogada</p>
            ) : (
              <AreaOperation operation="credential" id={id} related={c.id} />
            )}
          </li>
        ))}
      </ul>
      <h3>Eventos recentes</h3>
      <ul>
        {row.events.map((e) => (
          <li key={e.id}>
            {e.createdAt.slice(0, 10)} · {e.kind}
          </li>
        ))}
      </ul>
      <h3>Erros de integração</h3>
      {errors ? (
        <ul>
          {errors.rows.map((e) => (
            <li key={e.id}>
              {e.createdAt} · {e.category} · HTTP {e.status} · {e.correlationId}
            </li>
          ))}
        </ul>
      ) : (
        <p>Histórico indisponível.</p>
      )}
      {errors?.next && (
        <Link prefetch={false} href={"/super-admin/" + area + "?" + next}>
          Próximos erros
        </Link>
      )}
      <HistoryList history={row.history} />
    </section>
  );
}
const columns: Record<Area, [string, string][]> = {
  accounts: [
    ["email", "Email"],
    ["plan", "Plano"],
    ["state", "Estado comercial"],
    ["active", "Conta ativa"],
  ],
  companies: [
    ["name", "Empresa"],
    ["ownerEmail", "Owner"],
    ["members", "Membros"],
    ["active", "Ativa"],
  ],
  subscriptions: [
    ["email", "Titular"],
    ["plan", "Plano"],
    ["source", "Origem"],
    ["status", "Estado"],
    ["period", "Período"],
    ["amountCents", "Preço em cêntimos EUR"],
    ["renewsUntil", "Renovação"],
    ["cancelScheduled", "Cancelamento agendado"],
    ["graceUntil", "Tolerância"],
    ["changedAt", "Última alteração persistida"],
    ["stripeCustomer", "Cliente Stripe"],
    ["stripeSubscription", "Assinatura Stripe"],
  ],
  "external-projects": [
    ["name", "Projeto"],
    ["company", "Empresa"],
    ["kind", "Categoria"],
    ["ownerEmail", "Owner"],
    ["clientEmail", "Cliente"],
    ["planCode", "Plano associado"],
    ["active", "Projeto ativo"],
    ["companyActive", "Empresa ativa"],
    ["eventCount", "Eventos"],
  ],
};
function display(value: Item[string]) {
  return value == null
    ? "—"
    : typeof value === "boolean"
      ? value
        ? "Sim"
        : "Não"
      : String(value);
}
async function AreaContent({
  params,
  searchParams,
}: {
  params: Promise<{ area: string }>;
  searchParams: Promise<Search>;
}) {
  const { area: raw } = await params;
  if (!Object.hasOwn(areas, raw)) notFound();
  const area = raw as Area;
  const search = await searchParams;
  const query = new URLSearchParams();
  for (const key of [
    ...filters[area].map(([key]) => key),
    "page",
    "id",
    "before",
  ]) {
    const value = search[key];
    if (typeof value === "string" && value) query.set(key, value.slice(0, 120));
  }
  const endpoint = new URLSearchParams(query);
  endpoint.delete("id");
  endpoint.delete("before");
  endpoint.delete("category");
  const response = await guarded(
    "/super-admin/" + area + (endpoint.size ? "?" + endpoint : ""),
  );
  const payload = response.ok
    ? ((await response.json()) as
        Item[] | { rows: Item[]; page: number; hasMore: boolean })
    : null;
  const rows = Array.isArray(payload) ? payload : payload?.rows;
  const id = query.get("id");
  const next = new URLSearchParams(query);
  if (payload && !Array.isArray(payload))
    next.set("page", String(payload.page + 1));
  return (
    <main className="mx-auto max-w-5xl space-y-4 break-words p-4">
      <Link href="/super-admin" prefetch={false} className="underline">
        Super Admin
      </Link>
      <h1 className="text-2xl font-semibold">{areas[area]}</h1>
      <form className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {id && <input type="hidden" name="id" value={id} />}
        {filters[area].map(([field, label]) => (
          <label key={field}>
            {label}
            <input
              name={field}
              defaultValue={query.get(field) ?? ""}
              maxLength={120}
              className="block w-full rounded border p-2"
            />
          </label>
        ))}
        <button className="rounded border p-2">Filtrar</button>
      </form>
      {id && ids.test(id) && <Detail area={area} id={id} query={query} />}
      {!rows ? (
        <p role="alert">Dados indisponíveis (HTTP {response.status}).</p>
      ) : rows.length === 0 ? (
        <p>Sem resultados.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {rows.map((row, index) => {
            const selection = new URLSearchParams(query);
            selection.set(
              "id",
              String(area === "subscriptions" ? row.accountId : row.id),
            );
            selection.delete("before");
            return (
              <li
                key={String(row.id) + index}
                className="min-w-0 rounded border p-3"
              >
                <dl>
                  {columns[area].map(([field, label]) => (
                    <div key={field}>
                      <dt className="font-medium">{label}</dt>
                      <dd>{display(row[field])}</dd>
                    </div>
                  ))}
                </dl>
                {(area !== "subscriptions" ||
                  typeof row.accountId === "string") && (
                  <Link
                    prefetch={false}
                    className="underline"
                    href={"/super-admin/" + area + "?" + selection}
                  >
                    Consultar detalhes
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {payload && !Array.isArray(payload) && payload.hasMore && (
        <Link prefetch={false} href={"/super-admin/" + area + "?" + next}>
          Página seguinte
        </Link>
      )}
    </main>
  );
}
export default function AdministrationArea(props: {
  params: Promise<{ area: string }>;
  searchParams: Promise<Search>;
}) {
  return (
    <Suspense fallback={<p role="status">A consultar dados…</p>}>
      <AreaContent {...props} />
    </Suspense>
  );
}
