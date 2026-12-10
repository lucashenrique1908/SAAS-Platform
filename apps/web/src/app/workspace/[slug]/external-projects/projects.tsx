"use client";

import { useEffect, useState, type FormEvent } from "react";
import { organizationRequest } from "@/lib/auth-api";

export type Project = {
  id: string;
  name: string;
  kind: string;
  eventCount: number;
  active: boolean;
  education: {
    enrolledStudents: number;
    activeStudents: number;
    activeSubscriptions: number;
    canceledSubscriptions: number;
    upcomingRenewals: number;
    pendingCents: string;
    paymentHistory: {
      id: string;
      reference: string;
      status: string;
      amountCents: string | null;
      receivedAt: string;
    }[];
    receivedCents: string;
    receivedThisMonthCents: string;
    lastEventAt: string | null;
  } | null;
  credentials: { id: string; scopes: string[]; expiresAt: string }[];
};
type Issued = {
  id: string;
  secret: string;
  expiresAt: string;
  project: string;
};

function formatMinorUnits(cents: string) {
  const total = BigInt(cents);
  return (
    new Intl.NumberFormat("pt-PT").format(total / BigInt(100)) +
    "," +
    String(total % BigInt(100)).padStart(2, "0")
  );
}

export function Projects({
  slug,
  initialProjects,
}: {
  slug: string;
  initialProjects: Project[];
}) {
  const base = encodeURIComponent(slug) + "/external-projects";
  const [projects, setProjects] = useState<Project[]>(initialProjects);
  const [issued, setIssued] = useState<Issued>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (revision === 0) return;
    const controller = new AbortController();
    organizationRequest<Project[]>(base, { signal: controller.signal })
      .then(setProjects)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [base, revision]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    await mutate(async () => {
      await organizationRequest(base, {
        method: "POST",
        body: JSON.stringify({
          name: values.get("name"),
          kind: values.get("kind"),
        }),
      });
      setRevision((value) => value + 1);
      form.reset();
    });
  }

  async function mutate(operation: () => Promise<void>) {
    setPending(true);
    setError("");
    try {
      await operation();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Operação recusada.");
    } finally {
      setPending(false);
    }
  }

  async function issue(project: Project, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    await mutate(async () => {
      const credential = await organizationRequest<Omit<Issued, "project">>(
        base + "/" + project.id + "/credentials",
        {
          method: "POST",
          body: JSON.stringify({
            scopes: values.getAll("scope"),
            days: Number(values.get("days")),
            replaces: values.get("replaces") || undefined,
          }),
        },
      );
      setIssued({ ...credential, project: project.id });
      setRevision((value) => value + 1);
    });
  }

  async function revoke(project: string, credential: string) {
    if (!window.confirm("Revogar o acesso desta credencial?")) return;
    await mutate(async () => {
      await organizationRequest(
        base + "/" + project + "/credentials/" + credential + "/revoke",
        { method: "POST" },
      );
      if (issued?.id === credential) setIssued(undefined);
      setRevision((value) => value + 1);
    });
  }

  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Projetos externos</h1>
      <form className="space-y-3 rounded-lg border p-4" onSubmit={create}>
        <h2 className="font-semibold">Novo projeto</h2>
        <fieldset disabled={pending} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">
            Nome
            <input
              name="name"
              required
              maxLength={120}
              className="rounded border p-2"
            />
          </label>
          <label className="grid gap-1">
            Tipo
            <select name="kind" className="rounded border bg-background p-2">
              <option value="education">Ensino</option>
              <option value="retail">Comércio</option>
              <option value="services">Serviços</option>
              <option value="booking">Reservas</option>
              <option value="custom">Personalizado</option>
            </select>
          </label>
          <button
            type="submit"
            className="rounded bg-primary p-2 text-primary-foreground"
          >
            Criar
          </button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {!projects && !error && <p role="status">A consultar projetos…</p>}
      {projects?.length === 0 && <p>Ainda não existem projetos externos.</p>}
      {projects?.map((project) => (
        <article className="space-y-3 rounded-lg border p-4" key={project.id}>
          <h2 className="font-semibold">{project.name}</h2>
          <p>Eventos recebidos: {project.eventCount}</p>
          <p>Estado do projeto: {project.active ? "Ativo" : "Inativo"}</p>
          {project.education && (
            <dl className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt>Alunos inscritos</dt>
                <dd>{project.education.enrolledStudents}</dd>
              </div>
              {(
                [
                  ["activeStudents", "Alunos ativos"],
                  ["activeSubscriptions", "Assinaturas ativas"],
                  ["canceledSubscriptions", "Assinaturas canceladas"],
                  ["upcomingRenewals", "Renovações nos próximos 30 dias"],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <dt>{label}</dt>
                  <dd>{project.education?.[field]}</dd>
                </div>
              ))}
              <div>
                <dt>Pagamentos pendentes</dt>
                <dd>{formatMinorUnits(project.education.pendingCents)}</dd>
              </div>
              <div>
                <dt>Recebimentos registados</dt>
                <dd>{formatMinorUnits(project.education.receivedCents)}</dd>
              </div>
              <div>
                <dt>Recebimentos no mês (UTC)</dt>
                <dd>
                  {formatMinorUnits(project.education.receivedThisMonthCents)}
                </dd>
              </div>
              <div>
                <dt>Último evento</dt>
                <dd>
                  {project.education.lastEventAt
                    ? new Date(project.education.lastEventAt).toLocaleString(
                        "pt-PT",
                        { timeZone: "UTC", timeZoneName: "short" },
                      )
                    : "Sem eventos"}
                </dd>
              </div>
            </dl>
          )}
          {project.education && (
            <details>
              <summary>Histórico financeiro do projeto</summary>
              <ul className="list-disc pl-5">
                {project.education.paymentHistory.map((row) => (
                  <li key={row.id}>
                    {row.receivedAt.slice(0, 10)} · {row.reference} ·{" "}
                    {row.status} ·{" "}
                    {row.amountCents === null
                      ? "—"
                      : formatMinorUnits(row.amountCents)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <ul className="space-y-2">
            {project.credentials.map((credential) => (
              <li key={credential.id} className="flex flex-wrap gap-2">
                <span>
                  {credential.id.slice(0, 8)} · {credential.scopes.join(", ")}
                </span>
                <button
                  type="button"
                  className="underline"
                  disabled={pending}
                  onClick={() => void revoke(project.id, credential.id)}
                >
                  Revogar
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={(event) => void issue(project, event)}>
            <fieldset
              disabled={pending}
              className="flex flex-wrap items-end gap-3"
            >
              {project.credentials.length > 0 && (
                <label className="grid gap-1">
                  Operação
                  <select
                    name="replaces"
                    className="rounded border bg-background p-2"
                  >
                    <option value="">Nova credencial</option>
                    {project.credentials.map((credential) => (
                      <option key={credential.id} value={credential.id}>
                        Substituir {credential.id.slice(0, 8)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  name="scope"
                  value="events:read"
                  defaultChecked
                />{" "}
                Consultar eventos
              </label>
              <label>
                <input type="checkbox" name="scope" value="events:write" />{" "}
                Enviar eventos
              </label>
              <label className="grid gap-1">
                Validade em dias
                <input
                  name="days"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={30}
                  required
                  className="w-24 rounded border p-2"
                />
              </label>
              <button type="submit" className="rounded border p-2">
                Gerar credencial
              </button>
            </fieldset>
          </form>
          {issued?.project === project.id && (
            <div className="space-y-2 rounded border p-3">
              <p>
                Copie esta chave para o backend da integração. É apresentada uma
                única vez.
              </p>
              <code className="break-all">{issued.secret}</code>
              <div className="flex gap-3">
                <button
                  type="button"
                  className="underline"
                  onClick={() => setIssued(undefined)}
                >
                  Ocultar
                </button>
                <button
                  type="button"
                  className="underline"
                  onClick={() => void revoke(project.id, issued.id)}
                  disabled={pending}
                >
                  Revogar
                </button>
              </div>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
