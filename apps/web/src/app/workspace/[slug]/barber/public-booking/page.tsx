"use client";

import { reportCommercialRestriction } from "@/lib/auth-api";
import { type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/workspace/workspace-shell";

type PageSettings = {
  enabled: boolean;
  confirmation: "AUTO" | "MANUAL";
  minLeadMinutes: number;
  minCancelMinutes: number;
  minRescheduleMinutes: number;
  serviceIds: string[];
  professionalIds: string[];
  allowCancel: boolean;
  allowReschedule: boolean;
  displayName: string;
  description: string;
  contact: string;
  logoUrl: string;
  socialLinks: { label: string; url: string }[];
  professionalChoice: "REQUIRED" | "AUTO" | "OPTIONAL";
  accentColor: string;
  confirmationMessage: string;
};
type Item = { id: string; name: string };
type Config = {
  page: PageSettings;
  catalog: { services: Item[]; professionals: Item[] };
};
const field = "w-full rounded-md border border-input bg-background px-3 py-2";
const button = "rounded-md border px-3 py-2 font-medium disabled:opacity-50";

export default function BookingSettingsPage() {
  const workspace = useWorkspace();
  if (workspace.role === "member")
    return (
      <section lang="pt-PT" className="space-y-2 p-4">
        <h1 className="text-2xl font-semibold">Agendamento público</h1>
        <p>A configuração está disponível a gestores.</p>
      </section>
    );
  return <Settings slug={workspace.organization.slug} />;
}

function Settings({ slug }: { slug: string }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const path = `/api/organizations/${encodeURIComponent(slug)}/public-booking/barber`;
  useEffect(() => {
    const abort = new AbortController();
    async function read() {
      try {
        const response = await fetch(path, {
          signal: abort.signal,
          cache: "no-store",
        });
        if (!response.ok)
          throw new Error("Não foi possível carregar as configurações.");
        const data = (await response.json()) as Config;
        if (!abort.signal.aborted) setConfig(data);
      } catch (reason) {
        if (!abort.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Não foi possível carregar.",
          );
      }
    }
    void read();
    return () => abort.abort();
  }, [path]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "");
    const professionalChoice = text("professionalChoice");
    const page: PageSettings = {
      enabled: data.has("enabled"),
      confirmation: text("confirmation") === "MANUAL" ? "MANUAL" : "AUTO",
      professionalChoice:
        professionalChoice === "AUTO" || professionalChoice === "OPTIONAL"
          ? professionalChoice
          : "REQUIRED",
      minLeadMinutes: Number(text("minLeadMinutes")),
      minCancelMinutes: Number(text("minCancelMinutes")),
      minRescheduleMinutes: Number(text("minRescheduleMinutes")),
      serviceIds: data.getAll("serviceIds").map(String),
      professionalIds: data.getAll("professionalIds").map(String),
      allowCancel: data.has("allowCancel"),
      allowReschedule: data.has("allowReschedule"),
      displayName: text("displayName"),
      description: text("description"),
      contact: text("contact"),
      logoUrl: text("logoUrl"),
      socialLinks: Array.from({ length: 4 }, (_, index) => ({
        label: text(`social-label-${index}`),
        url: text(`social-url-${index}`),
      })).filter(({ label, url }) => label || url),
      accentColor: text("accentColor"),
      confirmationMessage: text("confirmationMessage"),
    };
    busy.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(page),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        reportCommercialRestriction(body);
        throw new Error(
          Array.isArray(body?.message)
            ? body.message.join(" ")
            : (body?.message ?? "Não foi possível guardar."),
        );
      }
      setConfig((value) => value && { ...value, page });
      setMessage(
        page.enabled
          ? "Configurações guardadas. O agendamento está publicado."
          : "Configurações guardadas. O agendamento está desativado.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Não foi possível guardar.",
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <section lang="pt-PT" className="min-w-0 space-y-4 p-4 sm:p-6">
      <header className="space-y-2">
        <Link href={`/workspace/${slug}/barber`} className="text-sm underline">
          Voltar a Barber
        </Link>
        <h1 className="text-2xl font-semibold">Agendamento público</h1>
        <p className="text-sm text-muted-foreground">
          Defina o que os clientes podem marcar sem criar conta.
        </p>
      </header>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!config && !error && <p role="status">A carregar as configurações…</p>}
      {config && (
        <form className="space-y-4" onSubmit={(event) => void save(event)}>
          <fieldset
            className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
            disabled={saving}
          >
            <legend className="px-2 font-semibold">
              Publicação e políticas
            </legend>
            <label>
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={config.page.enabled}
              />{" "}
              Publicar agendamento
            </label>
            <label>
              Confirmação
              <select
                className={field}
                name="confirmation"
                defaultValue={config.page.confirmation}
              >
                <option value="AUTO">Automática</option>
                <option value="MANUAL">Manual</option>
              </select>
            </label>
            <label>
              Escolha do profissional
              <select
                className={field}
                name="professionalChoice"
                defaultValue={config.page.professionalChoice}
              >
                <option value="REQUIRED">Cliente escolhe</option>
                <option value="AUTO">Atribuição automática</option>
                <option value="OPTIONAL">
                  Cliente escolhe ou aceita qualquer profissional
                </option>
              </select>
            </label>
            <label>
              Antecedência mínima, em minutos
              <input
                className={field}
                type="number"
                name="minLeadMinutes"
                min={0}
                max={10080}
                required
                defaultValue={config.page.minLeadMinutes}
              />
            </label>
            <label>
              Antecedência para cancelar, em minutos
              <input
                className={field}
                type="number"
                name="minCancelMinutes"
                min={0}
                max={10080}
                required
                defaultValue={config.page.minCancelMinutes}
              />
            </label>
            <label>
              Antecedência para remarcar, em minutos
              <input
                className={field}
                type="number"
                name="minRescheduleMinutes"
                min={0}
                max={10080}
                required
                defaultValue={config.page.minRescheduleMinutes}
              />
            </label>
            <label>
              <input
                type="checkbox"
                name="allowCancel"
                defaultChecked={config.page.allowCancel}
              />{" "}
              Permitir cancelamento online
            </label>
            <label>
              <input
                type="checkbox"
                name="allowReschedule"
                defaultChecked={config.page.allowReschedule}
              />{" "}
              Permitir remarcação online
            </label>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <Options
              name="serviceIds"
              label="Serviços publicados"
              rows={config.catalog.services}
              enabled={config.page.serviceIds}
              disabled={saving}
            />
            <Options
              name="professionalIds"
              label="Profissionais publicados"
              rows={config.catalog.professionals}
              enabled={config.page.professionalIds}
              disabled={saving}
            />
          </div>
          <fieldset
            className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
            disabled={saving}
          >
            <legend className="px-2 font-semibold">Informação pública</legend>
            <label>
              Nome a apresentar
              <input
                className={field}
                name="displayName"
                maxLength={120}
                defaultValue={config.page.displayName}
              />
            </label>
            <label>
              Contactos públicos
              <input
                className={field}
                name="contact"
                maxLength={120}
                defaultValue={config.page.contact}
              />
            </label>
            <label>
              Logótipo HTTPS
              <input
                className={field}
                name="logoUrl"
                type="url"
                maxLength={500}
                defaultValue={config.page.logoUrl}
              />
            </label>
            <label>
              Cor da marca
              <input
                className="block h-10 w-14"
                name="accentColor"
                type="color"
                defaultValue={config.page.accentColor}
              />
            </label>
            <fieldset className="space-y-3 sm:col-span-2">
              <legend>Redes sociais</legend>
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-2">
                  <label>
                    Nome da rede {index + 1}
                    <input
                      className={field}
                      name={`social-label-${index}`}
                      maxLength={40}
                      defaultValue={
                        config.page.socialLinks?.[index]?.label ?? ""
                      }
                    />
                  </label>
                  <label>
                    URL da rede {index + 1}
                    <input
                      className={field}
                      type="url"
                      name={`social-url-${index}`}
                      maxLength={500}
                      defaultValue={config.page.socialLinks?.[index]?.url ?? ""}
                    />
                  </label>
                </div>
              ))}
            </fieldset>
            <label>
              Descrição
              <textarea
                className={field}
                name="description"
                maxLength={500}
                defaultValue={config.page.description}
              />
            </label>
            <label>
              Mensagem de confirmação
              <textarea
                className={field}
                name="confirmationMessage"
                maxLength={500}
                defaultValue={config.page.confirmationMessage}
              />
            </label>
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <button className={button} disabled={saving}>
              {saving ? "A guardar…" : "Guardar configuração"}
            </button>
            {config.page.enabled && (
              <Link className={button} href={`/agendar/${slug}/barber`}>
                Abrir página pública
              </Link>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

function Options({
  name,
  label,
  rows,
  enabled,
  disabled,
}: {
  name: string;
  label: string;
  rows: Item[];
  enabled: string[];
  disabled: boolean;
}) {
  return (
    <fieldset className="space-y-2 rounded-lg border p-4" disabled={disabled}>
      <legend className="px-2 font-semibold">{label}</legend>
      {rows.length ? (
        rows.map((item) => (
          <label className="block" key={item.id}>
            <input
              type="checkbox"
              name={name}
              value={item.id}
              defaultChecked={enabled.includes(item.id)}
            />{" "}
            {item.name}
          </label>
        ))
      ) : (
        <p>Não há registos ativos.</p>
      )}
    </fieldset>
  );
}
