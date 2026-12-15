"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useWorkspace } from "@/components/workspace/workspace-shell";
import { organizationRequest } from "@/lib/auth-api";
import { ClientCsv } from "./client-csv";

type Contact = {
  module: string;
  id: string;
  name: string;
  company: string | null;
  phone: string | null;
  email: string | null;
  identityId: string | null;
};

function key(contact: Contact) {
  return contact.module + "/" + contact.id;
}

export default function WorkspaceContactsPage() {
  const { organization, role, permissions } = useWorkspace();
  return (
    <Contacts
      key={organization.id}
      slug={organization.slug}
      canRead={role !== "member" || permissions.includes("contacts:read")}
      canLink={role === "owner"}
    />
  );
}

function Contacts({
  slug,
  canRead,
  canLink,
}: {
  slug: string;
  canRead: boolean;
  canLink: boolean;
}) {
  const endpoint = encodeURIComponent(slug) + "/contacts";
  const [results, setResults] = useState<Contact[]>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filters, setFilters] = useState({ page: 1, search: "" });
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(filters.page),
      search: filters.search,
    });
    organizationRequest<Contact[]>(endpoint + "?" + params, {
      signal: controller.signal,
    })
      .then(setResults)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [canRead, endpoint, filters, revision]);

  if (!canRead)
    return (
      <p className="p-6">
        O seu perfil não tem acesso aos contactos deste workspace.
      </p>
    );
  const contacts = results?.slice(0, 30) ?? [];
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResults(undefined);
    setFilters({
      page: 1,
      search: String(new FormData(event.currentTarget).get("search") ?? ""),
    });
  }
  async function changeLink(
    path: string,
    method: "PUT" | "DELETE",
    input?: Pick<Contact, "module" | "id">,
  ) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      await organizationRequest(endpoint + "/" + path + "/identity", {
        method,
        body: input ? JSON.stringify(input) : undefined,
      });
      setRevision((value) => value + 1);
      setMessage(
        method === "PUT" ? "Identidade vinculada." : "Vínculo removido.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Não foi possível guardar.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Contactos</h1>
      {canLink && (
        <ClientCsv
          endpoint={endpoint + "/barber"}
          refresh={() => setRevision((value) => value + 1)}
        />
      )}
      <form className="flex flex-wrap items-end gap-3" onSubmit={search}>
        <label className="grid gap-1 text-sm">
          Nome
          <input
            name="search"
            maxLength={100}
            className="rounded border bg-background p-2"
          />
        </label>
        <button className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground">
          Pesquisar
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {!results && !error && <p role="status">A carregar contactos…</p>}
      {results?.length === 0 && <p>Nenhum contacto encontrado.</p>}
      {canLink &&
        new Set(contacts.map((contact) => contact.module)).size > 1 && (
          <form
            className="space-y-2 rounded-lg border bg-background p-4"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const origin = contacts.find(
                (contact) => key(contact) === fields.get("origin"),
              );
              const target = contacts.find(
                (contact) => key(contact) === fields.get("target"),
              );
              if (origin && target)
                void changeLink(key(origin), "PUT", {
                  module: target.module,
                  id: target.id,
                });
            }}
          >
            <h2 className="font-semibold">
              Vincular a mesma pessoa entre módulos
            </h2>
            <fieldset
              disabled={pending}
              className="flex flex-wrap items-end gap-3 text-sm"
            >
              {["origin", "target"].map((name, index) => (
                <label className="grid gap-1" key={name}>
                  {index === 0 ? "Primeiro contacto" : "Segundo contacto"}
                  <select
                    required
                    name={name}
                    defaultValue=""
                    className="max-w-60 rounded border bg-background p-2"
                  >
                    <option value="" disabled>
                      Selecionar contacto
                    </option>
                    {contacts.map((contact) => (
                      <option key={key(contact)} value={key(contact)}>
                        {contact.name} ({contact.module})
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button type="submit" className="rounded border px-4 py-2">
                Vincular
              </button>
            </fieldset>
          </form>
        )}
      <ul className="space-y-2">
        {contacts.map((contact) => (
          <li
            key={key(contact)}
            className="rounded-lg border bg-background p-4"
          >
            <p className="font-medium">
              {contact.name}{" "}
              <span className="text-xs text-muted-foreground">
                ({contact.module})
              </span>
            </p>
            {(contact.company || contact.email || contact.phone) && (
              <p className="break-all text-sm">
                {[contact.company, contact.email, contact.phone]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {contact.identityId && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span>Identidade vinculada</span>
                {canLink && (
                  <button
                    className="rounded border px-2 py-1"
                    disabled={pending}
                    onClick={() => void changeLink(key(contact), "DELETE")}
                  >
                    Remover vínculo
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {filters.page > 1 && (
          <button
            className="rounded border px-4 py-2"
            onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
          >
            Anterior
          </button>
        )}
        {results && results.length > 30 && (
          <button
            className="rounded border px-4 py-2"
            onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
          >
            Seguinte
          </button>
        )}
      </div>
    </section>
  );
}
