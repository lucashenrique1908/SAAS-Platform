"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/workspace/workspace-shell";
import { organizationRequest } from "@/lib/auth-api";

type Event = {
  id: string;
  source: string;
  title: string | null;
  status: string;
  startsAt: string;
  endsAt: string;
};

type Agenda = { timezone: string; events: Event[]; truncated: boolean };

function dateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

export default function WorkspaceSchedulePage() {
  const { organization, role, capabilities } = useWorkspace();
  const mode = capabilities.find((item) => item.key === "schedule")?.mode;
  if (role === "member" || !mode || mode === "blocked") {
    return (
      <p className="p-6">
        A agenda está indisponível neste workspace para o seu perfil.
      </p>
    );
  }
  return (
    <Schedule
      key={organization.id}
      slug={organization.slug}
      canWrite={mode === "active"}
    />
  );
}

function Schedule({ slug, canWrite }: { slug: string; canWrite: boolean }) {
  const [range, setRange] = useState(() => {
    const today = Date.now();
    return {
      from: dateOnly(new Date(today)),
      until: dateOnly(new Date(today + 7 * 86_400_000)),
    };
  });
  const [agenda, setAgenda] = useState<Agenda>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endpoint = encodeURIComponent(slug) + "/schedule";

  useEffect(() => {
    const controller = new AbortController();
    organizationRequest<Agenda>(endpoint + "?" + new URLSearchParams(range), {
      signal: controller.signal,
    })
      .then(setAgenda)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [endpoint, range, revision]);

  async function change(
    path: string,
    method: "POST" | "DELETE",
    input?: object,
  ) {
    setBusy(true);
    setError("");
    try {
      await organizationRequest(endpoint + path, {
        method,
        body: input ? JSON.stringify(input) : undefined,
      });
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Não foi possível guardar.",
      );
    } finally {
      setBusy(false);
    }
  }

  function createMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void change("/meetings", "POST", {
      title: form.get("title"),
      date: form.get("date"),
      time: form.get("time"),
      duration: Number(form.get("duration")),
    });
  }

  const formatter = agenda
    ? new Intl.DateTimeFormat("pt-PT", {
        timeZone: agenda.timezone,
        dateStyle: "medium",
        timeStyle: "short",
      })
    : undefined;

  return (
    <section className="space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Agenda</h1>
      {agenda && (
        <p className="text-sm text-muted-foreground">{agenda.timezone}</p>
      )}
      <form
        className="flex flex-wrap items-end gap-3 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setError("");
          setAgenda(undefined);
          setRange({
            from: String(fields.get("from")),
            until: String(fields.get("until")),
          });
        }}
      >
        <label className="grid gap-1">
          Início
          <input
            required
            type="date"
            name="from"
            defaultValue={range.from}
            className="rounded border bg-background p-2"
          />
        </label>
        <label className="grid gap-1">
          Fim (exclusivo)
          <input
            required
            type="date"
            name="until"
            defaultValue={range.until}
            className="rounded border bg-background p-2"
          />
        </label>
        <button className="rounded border px-4 py-2">Consultar</button>
      </form>
      {canWrite && (
        <form
          className="space-y-3 rounded-lg border bg-background p-4"
          onSubmit={createMeeting}
        >
          <h2 className="font-semibold">Marcar reunião</h2>
          <fieldset
            disabled={busy}
            className="flex flex-wrap items-end gap-3 text-sm"
          >
            <label className="grid gap-1">
              Título
              <input
                required
                maxLength={140}
                name="title"
                className="rounded border p-2"
              />
            </label>
            <label className="grid gap-1">
              Data
              <input
                required
                name="date"
                type="date"
                className="rounded border p-2"
              />
            </label>
            <label className="grid gap-1">
              Hora local
              <input
                required
                name="time"
                type="time"
                className="rounded border p-2"
              />
            </label>
            <label className="grid gap-1">
              Duração (min)
              <input
                required
                name="duration"
                type="number"
                defaultValue={30}
                min={5}
                max={480}
                className="w-24 rounded border p-2"
              />
            </label>
            <button
              type="submit"
              className="rounded bg-primary px-4 py-2 text-primary-foreground"
            >
              Marcar
            </button>
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {!agenda && !error && <p role="status">A carregar agenda…</p>}
      {agenda?.events.length === 0 && <p>Nenhum evento neste período.</p>}
      {agenda?.truncated && (
        <p>Há mais eventos. Selecione um período mais curto.</p>
      )}
      <ul className="space-y-2">
        {agenda?.events.map((event) => (
          <li
            key={event.source + event.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-4"
          >
            <div>
              <p className="font-medium">
                {event.title ??
                  (event.source === "developer-interview"
                    ? "Entrevista"
                    : "Serviço agendado")}
              </p>
              <p className="text-sm">
                {formatter?.formatRange(
                  new Date(event.startsAt),
                  new Date(event.endsAt),
                )}
              </p>
              <p className="text-sm">{event.status}</p>
            </div>
            {canWrite &&
              event.source === "workspace-meeting" &&
              event.status === "CONFIRMED" && (
                <button
                  type="button"
                  disabled={busy}
                  className="rounded border px-3 py-2 text-sm"
                  onClick={() => {
                    if (window.confirm("Cancelar esta reunião?"))
                      void change("/meetings/" + event.id, "DELETE");
                  }}
                >
                  Cancelar
                </button>
              )}
          </li>
        ))}
      </ul>
    </section>
  );
}
