"use client";

import { reportCommercialRestriction } from "@/lib/auth-api";
import { useCallback, useEffect, useRef, useState } from "react";

interface Professional {
  id: string;
  displayName: string;
  canManagePreferences: boolean;
}
interface Settings {
  enabled: boolean;
  requireClientEmail: boolean;
  retentionDays: number;
  reminderMinutes: number[];
  eventTypes: string[];
  dailySummaryTime: string | null;
}
interface Template {
  subject: string;
  body: string;
}
interface Preview {
  subject: string;
  text: string;
  html: string;
}

interface NotificationAttempt {
  attempt: number;
  result: string;
  recordedAt: string;
}
interface History {
  rows: {
    id: string;
    eventType: string;
    status: string;
    reason: string | null;
    createdAt: string;
    attempts: number;
  }[];
  page: number;
  hasMore: boolean;
}

const eventLabels: Record<string, string> = {
  CUSTOMER_ACCOUNT_CREATED: "Conta criada",
  CUSTOMER_CREATED: "Marcação criada",
  CUSTOMER_CONFIRMED: "Confirmação",
  CUSTOMER_UPDATED: "Alteração",
  CUSTOMER_RESCHEDULED: "Reagendamento",
  CUSTOMER_CANCELLED: "Cancelamento",
  CUSTOMER_EXPIRED: "Expiração do pedido",
  CUSTOMER_COMPLETED: "Conclusão",
  CUSTOMER_PENDING_REMINDER: "Lembrete de marcação pendente",
  CUSTOMER_CONFIRMED_REMINDER: "Lembrete de marcação confirmada",
  PROFESSIONAL_CREATED: "Nova marcação",
  PROFESSIONAL_UPDATED: "Alteração",
  PROFESSIONAL_RESCHEDULED: "Reagendamento",
  PROFESSIONAL_CANCELLED: "Cancelamento",
  PROFESSIONAL_EXPIRED: "Expiração do pedido",
  PROFESSIONAL_REMINDER: "Lembrete",
  PROFESSIONAL_DAILY_SUMMARY: "Resumo diário",
};
const fields = {
  name: "Nome",
  logo: "URL do logotipo",
  color: "Cor principal",
  secondaryColor: "Cor secundária",
  introduction: "Introdução",
  phone: "Telefone",
  contactEmail: "Email de contacto",
  address: "Morada",
  website: "Website",
  social: "Rede social",
  footer: "Rodapé",
};
const statusLabels: Record<string, string> = {
  PENDING: "Em fila",
  SCHEDULED: "Programada",
  PROCESSING: "Em processamento",
  SENT: "Aceite pelo fornecedor",
  DELIVERED: "Entregue",
  SKIPPED: "Ignorada",
  CANCELLED: "Cancelada",
  FAILED: "Falha definitiva",
};
const control =
  "min-w-0 max-w-full rounded-md border bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-blue-700";
const action = control + " disabled:opacity-50";
const panel = "min-w-0 space-y-3 rounded-lg border p-4";

export function parseReminderMinutes(input: string): number[] {
  const minutes = input.trim()
    ? input.split(",").map((value) => Number(value.trim()))
    : [];
  if (
    minutes.some(
      (value) => !Number.isInteger(value) || value < 1 || value > 10080,
    ) ||
    minutes.length > 12 ||
    new Set(minutes).size !== minutes.length
  ) {
    throw new Error(
      "Indique até 12 intervalos distintos de 1 a 10080 minutos.",
    );
  }
  return minutes;
}

export async function requestBarberNotification<T>(
  base: string,
  path: string,
  method: string,
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${base}/${path}`, {
    method,
    signal,
    cache: "no-store",
    headers: data ? { "content-type": "application/json" } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    reportCommercialRestriction(result);
    throw new Error(
      Array.isArray(result?.message)
        ? result.message.join(" ")
        : result?.message || "A operação falhou.",
    );
  }
  return (await response.json()) as T;
}

function EventOptions({
  values,
  types,
  change,
}: {
  values: string[];
  types: string[];
  change: (values: string[]) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {types.map((type) => (
        <label key={type} className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={values.includes(type)}
            onChange={(event) =>
              change(
                event.target.checked
                  ? [...values, type]
                  : values.filter((value) => value !== type),
              )
            }
          />
          {eventLabels[type] ?? eventLabels["PROFESSIONAL_" + type]}
        </label>
      ))}
    </div>
  );
}

export function BarberNotifications({
  slug,
  administrator,
  professionals,
  onEmailPolicyChange,
}: {
  slug: string;
  administrator: boolean;
  professionals: Professional[];
  onEmailPolicyChange: (required: boolean) => void;
}) {
  const base = `/api/organizations/${encodeURIComponent(slug)}/barber/notifications`;
  const [settings, setSettings] = useState<Settings>();
  const [reminders, setReminders] = useState("");
  const [branding, setBranding] = useState<Record<string, string>>({});
  const [professional, setProfessional] = useState("");
  const [preferences, setPreferences] = useState<string[]>();
  const [eventType, setEventType] = useState("CUSTOMER_CREATED");
  const [template, setTemplate] = useState<Template>();
  const [preview, setPreview] = useState<Preview>();
  const [previewMobile, setPreviewMobile] = useState(false);
  const [attempts, setAttempts] = useState<{
    id: string;
    rows: NotificationAttempt[];
  }>();
  const [history, setHistory] = useState<History>();
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const [monitoring, setMonitoring] = useState<Record<string, number>>();
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const templatePath = `templates/${eventType.toLowerCase().replaceAll("_", "-")}`;

  const request = useCallback(
    <T,>(path: string, method = "GET", data?: unknown, signal?: AbortSignal) =>
      requestBarberNotification<T>(base, path, method, data, signal),
    [base],
  );

  useEffect(() => {
    if (!administrator) return;
    const controller = new AbortController();
    void Promise.all([
      request<Settings>("settings", "GET", undefined, controller.signal),
      request<Record<string, string>>(
        "branding",
        "GET",
        undefined,
        controller.signal,
      ),
    ])
      .then(([data, identity]) => {
        if (controller.signal.aborted) return;
        setSettings(data);
        onEmailPolicyChange(data.requireClientEmail);
        setReminders(data.reminderMinutes.join(", "));
        setBranding(identity);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [administrator, request, onEmailPolicyChange]);

  useEffect(() => {
    if (!administrator) return;
    const controller = new AbortController();
    void request<Template>(templatePath, "GET", undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setTemplate(data);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [administrator, request, templatePath]);

  useEffect(() => {
    if (!professional) return;
    const controller = new AbortController();
    void request<{ eventTypes: string[] }>(
      `preferences/${professional}`,
      "GET",
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setPreferences(data.eventTypes);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [professional, request]);

  useEffect(() => {
    const controller = new AbortController();
    void request<History>(
      `history?page=${page}&${query}`,
      "GET",
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setHistory(data);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [page, query, request, revision]);

  useEffect(() => {
    if (!administrator) return;
    const controller = new AbortController();
    void request<Record<string, number>>(
      "monitoring",
      "GET",
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setMonitoring(data);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [administrator, request, revision]);

  async function save(operation: () => Promise<unknown>, message: string) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      setNotice(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A operação falhou.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function changeHistoryPage(nextPage: number) {
    historyHeading.current?.focus();
    setError("");
    setHistory(undefined);
    setAttempts(undefined);
    setPage(nextPage);
  }

  return (
    <section
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-5"
      aria-labelledby="barber-notifications"
    >
      <h2 id="barber-notifications" className="text-xl font-semibold">
        Notificações
      </h2>
      {error && (
        <p role="alert" className="break-words text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {administrator && !settings && !error && (
        <p role="status">A carregar configurações…</p>
      )}
      {administrator && settings && (
        <>
          <form
            className={panel}
            onSubmit={(event) => {
              event.preventDefault();
              void save(async () => {
                const reminderMinutes = parseReminderMinutes(reminders);
                const saved = await request<Settings>("settings", "PUT", {
                  ...settings,
                  reminderMinutes,
                });
                setSettings(saved);
                onEmailPolicyChange(saved.requireClientEmail);
              }, "Configurações guardadas.");
            }}
          >
            <h3 className="font-semibold">Configuração de email</h3>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) =>
                  setSettings({ ...settings, enabled: e.target.checked })
                }
              />{" "}
              Ativar notificações
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={settings.requireClientEmail}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    requireClientEmail: e.target.checked,
                  })
                }
              />{" "}
              Exigir email no cadastro de clientes
            </label>
            {["CUSTOMER", "PROFESSIONAL"].map((group) => (
              <fieldset key={group} className="space-y-2">
                <legend className="font-medium">
                  {group === "CUSTOMER" ? "Clientes" : "Profissionais"}
                </legend>
                <EventOptions
                  values={settings.eventTypes}
                  types={Object.keys(eventLabels).filter((type) =>
                    type.startsWith(group + "_"),
                  )}
                  change={(eventTypes) =>
                    setSettings({ ...settings, eventTypes })
                  }
                />
              </fieldset>
            ))}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                Lembretes em minutos, separados por vírgula
                <input
                  className={control}
                  value={reminders}
                  onChange={(e) => setReminders(e.target.value)}
                />
              </label>
              <label className="grid gap-1">
                Hora local do resumo diário
                <input
                  className={control}
                  type="time"
                  value={settings.dailySummaryTime ?? ""}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      dailySummaryTime: e.target.value || null,
                    })
                  }
                />
              </label>
              <label className="grid gap-1">
                Retenção
                <select
                  className={control}
                  value={settings.retentionDays}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      retentionDays: Number(e.target.value),
                    })
                  }
                >
                  {[30, 90, 180, 365].map((days) => (
                    <option key={days} value={days}>
                      {days} dias
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button className={action} disabled={busy}>
              Guardar configurações
            </button>
          </form>
          <form
            className={panel}
            onSubmit={(event) => {
              event.preventDefault();
              void save(
                () =>
                  request(
                    "branding",
                    "PUT",
                    Object.fromEntries(
                      Object.entries(branding).filter(([, value]) =>
                        value?.trim(),
                      ),
                    ),
                  ),
                "Identidade visual guardada.",
              );
            }}
          >
            <h3 className="font-semibold">Identidade visual</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(fields).map(([field, label]) => (
                <label className="grid gap-1" key={field}>
                  {label}
                  <input
                    className={control}
                    type={
                      field === "contactEmail"
                        ? "email"
                        : ["logo", "website", "social"].includes(field)
                          ? "url"
                          : "text"
                    }
                    value={branding[field] ?? ""}
                    onChange={(event) =>
                      setBranding({ ...branding, [field]: event.target.value })
                    }
                  />
                </label>
              ))}
            </div>
            <button className={action} disabled={busy}>
              Guardar identidade
            </button>
          </form>
          <section className={panel} aria-labelledby="barber-templates">
            <h3 id="barber-templates" className="font-semibold">
              Templates
            </h3>
            <label className="grid gap-1">
              Tipo de notificação
              <select
                className={control}
                disabled={busy}
                value={eventType}
                onChange={(e) => {
                  setTemplate(undefined);
                  setPreview(undefined);
                  setEventType(e.target.value);
                }}
              >
                {Object.entries(eventLabels).map(([type, label]) => (
                  <option value={type} key={type}>
                    {type.startsWith("CUSTOMER") ? "Cliente" : "Profissional"} ·{" "}
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {template && (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(
                    () => request(templatePath, "PUT", template),
                    "Template guardado.",
                  );
                }}
              >
                <label className="grid gap-1">
                  Assunto
                  <input
                    className={control}
                    required
                    maxLength={180}
                    value={template.subject}
                    onChange={(e) =>
                      setTemplate({ ...template, subject: e.target.value })
                    }
                  />
                </label>
                <label className="grid gap-1">
                  Conteúdo
                  <textarea
                    className={control}
                    required
                    maxLength={10000}
                    rows={5}
                    value={template.body}
                    onChange={(e) =>
                      setTemplate({ ...template, body: e.target.value })
                    }
                  />
                </label>
                <label className="grid gap-1">
                  Inserir variável no conteúdo
                  <select
                    className={control}
                    value=""
                    onChange={(event) => {
                      if (event.target.value)
                        setTemplate({
                          ...template,
                          body: `${template.body} {{${event.target.value}}}`,
                        });
                    }}
                  >
                    <option value="">Selecionar variável</option>
                    {[
                      "organization",
                      "customer",
                      "professional",
                      "service",
                      "appointment",
                      "duration",
                      "price",
                      "status",
                      "phone",
                      "contactEmail",
                      "address",
                      "website",
                      "social",
                      ...(eventType.endsWith("RESCHEDULED")
                        ? ["previousAppointment"]
                        : []),
                      ...(eventType.endsWith("DAILY_SUMMARY")
                        ? ["agenda"]
                        : []),
                    ].map((variable) => (
                      <option key={variable}>{variable}</option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-wrap gap-2">
                  <button className={action} disabled={busy}>
                    Guardar template
                  </button>
                  <button
                    type="button"
                    className={action}
                    disabled={busy}
                    onClick={() =>
                      void save(
                        async () =>
                          setPreview(
                            await request<Preview>(
                              templatePath + "/preview",
                              "POST",
                              template,
                            ),
                          ),
                        "Pré-visualização atualizada.",
                      )
                    }
                  >
                    Pré-visualizar
                  </button>
                  <button
                    type="button"
                    className={action}
                    disabled={busy}
                    onClick={() =>
                      void save(
                        () => request(templatePath + "/test", "POST", template),
                        "Email aceite pelo fornecedor.",
                      )
                    }
                  >
                    Enviar teste para o meu email
                  </button>
                  <button
                    type="button"
                    className={action}
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          "Restaurar o template padrão desta notificação?",
                        )
                      )
                        return;
                      void save(async () => {
                        setTemplate(
                          await request<Template>(templatePath, "DELETE"),
                        );
                        setPreview(undefined);
                      }, "Template padrão restaurado.");
                    }}
                  >
                    Restaurar padrão
                  </button>
                </div>
              </form>
            )}
            {preview && (
              <article className="break-words rounded border p-3">
                <h4 className="font-medium">{preview.subject}</h4>
                <div className="flex flex-wrap gap-2 py-2">
                  <button
                    type="button"
                    className={action}
                    aria-pressed={!previewMobile}
                    onClick={() => setPreviewMobile(false)}
                  >
                    Desktop
                  </button>
                  <button
                    type="button"
                    className={action}
                    aria-pressed={previewMobile}
                    onClick={() => setPreviewMobile(true)}
                  >
                    Móvel
                  </button>
                </div>
                <iframe
                  title="Pré-visualização do email"
                  className={`h-64 w-full rounded border bg-white ${previewMobile ? "max-w-[375px]" : ""}`}
                  sandbox=""
                  referrerPolicy="no-referrer"
                  srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https:; style-src 'unsafe-inline'">${preview.html}`}
                />
                <p className="whitespace-pre-wrap">{preview.text}</p>
              </article>
            )}
          </section>
        </>
      )}
      <section className={panel} aria-labelledby="barber-preferences">
        <h3 id="barber-preferences" className="font-semibold">
          Preferências de profissionais
        </h3>
        <label className="grid gap-1">
          Profissional
          <select
            className={control}
            disabled={busy}
            value={professional}
            onChange={(event) => {
              setPreferences(undefined);
              setProfessional(event.target.value);
            }}
          >
            <option value="">Selecionar profissional</option>
            {professionals
              .filter((person) => person.canManagePreferences)
              .map((person) => (
                <option value={person.id} key={person.id}>
                  {person.displayName}
                </option>
              ))}
          </select>
        </label>
        {preferences && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                () =>
                  request(`preferences/${professional}`, "PUT", {
                    eventTypes: preferences,
                  }),
                "Preferências guardadas.",
              );
            }}
          >
            <EventOptions
              values={preferences}
              types={Object.keys(eventLabels)
                .filter((type) => type.startsWith("PROFESSIONAL"))
                .map((type) => type.slice(13))}
              change={setPreferences}
            />
            <button className={action} disabled={busy}>
              Guardar preferências
            </button>
          </form>
        )}
      </section>
      <section className={panel} aria-labelledby="barber-notification-history">
        <h3
          id="barber-notification-history"
          className="font-semibold"
          ref={historyHeading}
          tabIndex={-1}
        >
          Histórico
        </h3>
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const nextQuery = new URLSearchParams(
              Object.entries(filters).filter(([, value]) => value),
            ).toString();
            if (page === 1 && query === nextQuery && history) return;
            setError("");
            setHistory(undefined);
            setAttempts(undefined);
            if (page === 1 && query === nextQuery)
              setRevision((value) => value + 1);
            setPage(1);
            setQuery(nextQuery);
          }}
        >
          <label className="grid gap-1">
            Profissional
            <select
              className={control}
              onChange={(e) =>
                setFilters({ ...filters, professionalId: e.target.value })
              }
            >
              <option value="">Todos</option>
              {professionals.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            ID do cliente
            <input
              className={control}
              onChange={(e) =>
                setFilters({ ...filters, clientId: e.target.value })
              }
            />
          </label>
          <label className="grid gap-1">
            Desde
            <input
              type="date"
              className={control}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            />
          </label>
          <label className="grid gap-1">
            Até, exclusivo
            <input
              type="date"
              className={control}
              onChange={(e) => setFilters({ ...filters, to: e.target.value })}
            />
          </label>
          <label className="grid gap-1">
            Tipo
            <select
              className={control}
              onChange={(e) => setFilters({ ...filters, type: e.target.value })}
            >
              <option value="">Todos</option>
              {Object.entries(eventLabels).map(([type, label]) => (
                <option key={type} value={type}>
                  {type.startsWith("CUSTOMER") ? "Cliente" : "Profissional"} ·{" "}
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Estado
            <select
              className={control}
              onChange={(e) =>
                setFilters({ ...filters, status: e.target.value })
              }
            >
              <option value="">Todos</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button className={action}>Aplicar filtros</button>
          <a
            className={action}
            href={`${base}/history-csv?${query}`}
            download="barber-notifications.csv"
          >
            Exportar CSV
          </a>
        </form>
        {monitoring && (
          <>
            <dl
              className="grid gap-2 sm:grid-cols-2"
              aria-label="Indicadores de notificações"
            >
              {Object.entries(statusLabels).map(([status, label]) => (
                <div key={status} className="rounded border p-2">
                  <dt>{label}</dt>
                  <dd>{monitoring[status] ?? 0}</dd>
                </div>
              ))}
            </dl>
            {!!monitoring.FAILED && (
              <p role="alert" className="text-red-700 dark:text-red-300">
                Existem notificações com falha definitiva.
              </p>
            )}
          </>
        )}
        {!history && !error && <p role="status">A carregar histórico…</p>}
        {history && (
          <>
            {!history.rows.length && (
              <p>Sem notificações para estes filtros.</p>
            )}
            <ul className="divide-y">
              {history.rows.map((row) => (
                <li className="space-y-1 break-words py-3" key={row.id}>
                  <p className="font-medium">
                    {eventLabels[row.eventType] ?? row.eventType}
                  </p>
                  <p>
                    {statusLabels[row.status] ?? row.status} ·{" "}
                    {new Date(row.createdAt).toLocaleString("pt-PT")} ·{" "}
                    {row.attempts} tentativas
                  </p>
                  {row.reason && <p className="text-sm">{row.reason}</p>}
                  <button
                    type="button"
                    className={action}
                    disabled={busy}
                    onClick={() =>
                      void save(async () => {
                        const result = await request<{
                          attempts: NotificationAttempt[];
                        }>(`history/${row.id}`);
                        setAttempts({ id: row.id, rows: result.attempts });
                      }, "Tentativas consultadas.")
                    }
                  >
                    Ver tentativas
                  </button>
                  {attempts?.id === row.id &&
                    (attempts.rows.length ? (
                      <ol className="list-decimal pl-5 text-sm">
                        {attempts.rows.map((item) => (
                          <li key={item.attempt}>
                            {item.result} ·{" "}
                            {new Date(item.recordedAt).toLocaleString("pt-PT")}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="text-sm">Sem tentativas registadas.</p>
                    ))}
                  {row.status === "FAILED" &&
                    administrator &&
                    !row.eventType.endsWith("REMINDER") &&
                    !row.eventType.endsWith("DAILY_SUMMARY") && (
                      <button
                        className={action}
                        disabled={busy}
                        onClick={() =>
                          void save(async () => {
                            await request(`history/${row.id}/resend`, "POST");
                            setRevision((value) => value + 1);
                          }, "Reenvio agendado.")
                        }
                      >
                        Reenviar
                      </button>
                    )}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={action}
                disabled={page === 1}
                onClick={() => changeHistoryPage(page - 1)}
              >
                Anterior
              </button>
              <span>Página {page}</span>
              <button
                type="button"
                className={action}
                disabled={!history.hasMore}
                onClick={() => changeHistoryPage(page + 1)}
              >
                Seguinte
              </button>
            </div>
          </>
        )}
      </section>
    </section>
  );
}
