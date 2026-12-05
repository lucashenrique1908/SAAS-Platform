"use client";

import { useEffect, useState } from "react";
import { useWorkspace } from "@/components/workspace/workspace-shell";
import { organizationRequest } from "@/lib/auth-api";

type Feed = {
  mentionsEnabled: boolean;
  items: {
    id: string;
    kind: string;
    readAt: string | null;
    createdAt: string;
  }[];
};

export default function NotificationsPage() {
  const { organization, capabilities } = useWorkspace();
  const mode = capabilities.find((item) => item.key === "notifications")?.mode;
  if (!mode || mode === "blocked")
    return <p className="p-6">Notificações indisponíveis.</p>;
  return (
    <Notifications
      key={organization.id}
      slug={organization.slug}
      canWrite={mode === "active"}
    />
  );
}

function Notifications({
  slug,
  canWrite,
}: {
  slug: string;
  canWrite: boolean;
}) {
  const path = encodeURIComponent(slug) + "/notifications";
  const [feed, setFeed] = useState<Feed>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    organizationRequest<Feed>(path, { signal: controller.signal })
      .then(setFeed)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [path, revision]);

  async function update(suffix: string, value?: boolean) {
    setPending(true);
    setError("");
    try {
      await organizationRequest(path + suffix, {
        method: "PUT",
        body:
          value === undefined
            ? undefined
            : JSON.stringify({ mentionsEnabled: value }),
      });
      setRevision((current) => current + 1);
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
      <h1 className="text-2xl font-semibold">Notificações</h1>
      {error && <p role="alert">{error}</p>}
      {!feed && !error && <p role="status">A carregar notificações…</p>}
      {feed && canWrite && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={feed.mentionsEnabled}
            disabled={pending}
            onChange={(event) =>
              void update("/preferences", event.currentTarget.checked)
            }
          />
          Receber menções em tarefas
        </label>
      )}
      {feed?.items.length === 0 && <p>Nenhuma notificação.</p>}
      <ul className="space-y-2">
        {feed?.items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background p-4"
          >
            <div>
              <p>
                {item.kind === "task-mention"
                  ? "Foi mencionado num comentário de tarefa."
                  : "Tem uma atualização no workspace."}
              </p>
              <time
                className="text-sm text-muted-foreground"
                dateTime={item.createdAt}
              >
                {new Date(item.createdAt).toLocaleString("pt-PT")}
              </time>
            </div>
            {canWrite && !item.readAt && (
              <button
                type="button"
                className="rounded border px-3 py-2 text-sm"
                disabled={pending}
                onClick={() => void update("/" + item.id + "/read")}
              >
                Marcar como lida
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
