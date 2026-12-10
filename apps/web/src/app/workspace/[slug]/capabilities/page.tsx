"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useWorkspace } from "@/components/workspace/workspace-shell";
import { organizationRequest } from "@/lib/auth-api";
import type { WorkspaceCapability } from "@/lib/workspace-api";

export default function WorkspaceCapabilitiesPage() {
  const workspace = useWorkspace();
  if (workspace.role !== "owner") {
    return (
      <p className="p-6">Apenas o Owner pode configurar as funcionalidades.</p>
    );
  }
  return (
    <section className="space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Funcionalidades</h1>
      {workspace.capabilities.map((entry) => (
        <CapabilitySettings
          key={workspace.organization.id + entry.key}
          slug={workspace.organization.slug}
          capability={entry}
        />
      ))}
    </section>
  );
}

function CapabilitySettings({
  slug,
  capability,
}: {
  slug: string;
  capability: WorkspaceCapability;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const mode = form.get("mode") ?? "active";
    if (
      mode === "delete" &&
      !window.confirm(
        "Remover as ligações entre contactos e bloquear o acesso? Os registos originais de cada módulo serão preservados.",
      )
    )
      return;
    setPending(true);
    setMessage("");
    try {
      await organizationRequest(
        encodeURIComponent(slug) +
          "/capabilities/" +
          encodeURIComponent(capability.key),
        {
          method: "PATCH",
          body: JSON.stringify({
            mode,
            confirmation:
              mode === "delete" ? "REMOVE_CONTACT_LINKS" : undefined,
            hidden: form.has("hidden"),
            position: Number(form.get("position")),
            section: form.get("section"),
          }),
        },
      );
      setMessage("Configuração guardada.");
      router.refresh();
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : "Não foi possível guardar.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={save}
      className="space-y-3 rounded-lg border bg-background p-4"
    >
      <h2 className="font-semibold">{capability.label}</h2>
      {!capability.available && (
        <p className="text-sm text-muted-foreground">
          Indisponível neste workspace
        </p>
      )}
      <fieldset
        disabled={pending}
        className="flex flex-wrap items-end gap-3 text-sm"
      >
        {capability.configurable && (
          <label className="grid gap-1">
            Acesso
            <select
              name="mode"
              defaultValue={capability.mode}
              className="rounded border bg-background p-2"
            >
              <option value="active">Ativo</option>
              <option value="blocked">Preservar e bloquear</option>
              <option value="read_only">Somente leitura</option>
              {capability.eligibleDeletion && (
                <option value="delete">Remover vínculos e bloquear</option>
              )}
            </select>
          </label>
        )}
        <label className="grid gap-1">
          Grupo
          <select
            name="section"
            defaultValue={capability.section}
            className="rounded border bg-background p-2"
          >
            <option value="shared">Funcionalidades gerais</option>
            <option value="professional">Funcionalidades específicas</option>
          </select>
        </label>
        <label className="grid gap-1">
          Ordem
          <input
            required
            name="position"
            type="number"
            min={0}
            max={100}
            defaultValue={capability.position}
            className="w-24 rounded border bg-background p-2"
          />
        </label>
        <label className="flex items-center gap-2 py-2">
          <input
            type="checkbox"
            name="hidden"
            defaultChecked={capability.hidden}
          />
          Ocultar no menu
        </label>
        <button
          className="rounded bg-primary px-4 py-2 text-primary-foreground"
          type="submit"
        >
          Guardar
        </button>
      </fieldset>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </form>
  );
}
