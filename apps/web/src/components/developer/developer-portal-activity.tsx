"use client";

import { useEffect, useState } from "react";
import { organizationRequest, organizationUpload } from "@/lib/auth-api";

type Activity = {
  messages: { id: string; body: string; author: string; createdAt: string }[];
  approvals: {
    sequence: string;
    deliveryId: string;
    title: string;
    decision: string;
  }[];
  documents: { id: string; name: string; published: boolean }[];
  shared: {
    id: string;
    currency: string;
    amountCents: number;
    status: string;
  }[];
};
type Audience =
  | { teamPath: string }
  | { token: string; deliveries: { id: string; title: string }[] };
const button = "rounded border px-3 py-2 text-sm disabled:opacity-50";

export function DeveloperPortalActivity({
  audience,
  readonly = false,
}: {
  audience: Audience;
  readonly?: boolean;
}) {
  const team = "teamPath" in audience;
  const path = team
    ? audience.teamPath
    : `/api/client-project/${audience.token}`;
  const [activity, setActivity] = useState<Activity>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const request = team
      ? organizationRequest<Activity>(`${path}/activity`)
      : fetch(`${path}/activity`, { cache: "no-store" }).then(
          async (response) => {
            if (!response.ok)
              throw new Error("Portal activity is unavailable.");
            return (await response.json()) as Activity;
          },
        );
    void request
      .then((result) => {
        if (active) setActivity(result);
      })
      .catch(() => {
        if (active) setError("Portal activity is unavailable.");
      });
    return () => {
      active = false;
    };
  }, [path, team, revision]);

  async function perform(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setRevision((value) => value + 1);
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save your changes.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  function mutate(action: string, body: object, method = "POST") {
    const serialized = JSON.stringify(body);
    if (team)
      return organizationRequest(`${path}/${action}`, {
        method,
        body: serialized,
      });
    return fetch(`${path}/${action}`, {
      method,
      headers: { "content-type": "application/json" },
      body: serialized,
    }).then((response) => {
      if (!response.ok)
        throw new Error(
          "Could not save your changes. The link or delivery may be unavailable.",
        );
    });
  }

  const canWrite = !readonly && !!activity;
  return (
    <section className="space-y-4 rounded-lg border p-4">
      <h2 className="text-xl font-semibold">Client portal activity</h2>
      {error && <p role="status">{error}</p>}
      {!activity && !error && <p role="status">Loading portal activity…</p>}
      {activity && (
        <>
          <section className="space-y-2">
            <h3 className="font-semibold">Messages</h3>
            <ul className="space-y-2">
              {activity.messages.map((item) => (
                <li className="rounded border p-3 break-words" key={item.id}>
                  <p className="text-sm capitalize">
                    {item.author} · {new Date(item.createdAt).toLocaleString()}
                  </p>
                  <p className="whitespace-pre-wrap">{item.body}</p>
                </li>
              ))}
            </ul>
            {canWrite && (
              <form
                className="grid gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void perform(() =>
                    mutate("messages", { body: message }),
                  ).then((saved) => {
                    if (saved) setMessage("");
                  });
                }}
              >
                <label className="grid gap-1 text-sm">
                  Message
                  <textarea
                    className="rounded border bg-background p-2"
                    required
                    maxLength={2000}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                  />
                </label>
                <button className={button} disabled={busy || !message.trim()}>
                  Send message
                </button>
              </form>
            )}
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">Documents</h3>
            {activity.documents.length === 0 && <p>No documents available.</p>}
            <ul className="space-y-2">
              {activity.documents.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-2">
                  {team ? (
                    <>
                      <a
                        className="underline"
                        download={item.name}
                        href={`/api/organizations/${path}/documents/${item.id}`}
                      >
                        {item.name}
                      </a>{" "}
                      · {item.published ? "Shared" : "Private"}
                      {canWrite && (
                        <button
                          className={button}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void perform(() =>
                              mutate(
                                `documents/${item.id}`,
                                { published: !item.published },
                                "PUT",
                              ),
                            )
                          }
                        >
                          {item.published ? "Stop sharing" : "Share document"}
                        </button>
                      )}
                    </>
                  ) : (
                    <a
                      className="underline"
                      href={`${path}/documents/${item.id}`}
                    >
                      {item.name}
                    </a>
                  )}
                </li>
              ))}
            </ul>
            {team && canWrite && (
              <form
                className="flex flex-wrap gap-2 items-end"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const file = new FormData(form).get("file");
                  if (!(file instanceof File) || !file.size) return;
                  void perform(() =>
                    organizationUpload(`${path}/documents`, file),
                  ).then((saved) => {
                    if (saved) form.reset();
                  });
                }}
              >
                <label className="grid gap-1 text-sm">
                  PDF document, up to 5 MB
                  <input
                    type="file"
                    name="file"
                    required
                    accept="application/pdf,.pdf"
                  />
                </label>
                <button className={button} disabled={busy}>
                  Upload privately
                </button>
              </form>
            )}
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">Delivery decisions</h3>
            {!activity.approvals.length && <p>No decisions recorded.</p>}
            <ul>
              {activity.approvals.map((item) => (
                <li key={item.sequence}>
                  {item.title} ·{" "}
                  {item.decision === "approved"
                    ? "Approved"
                    : "Changes requested"}
                </li>
              ))}
            </ul>
            {!team &&
              canWrite &&
              audience.deliveries.map((delivery) => (
                <div
                  key={delivery.id}
                  className="flex flex-wrap items-center gap-2"
                >
                  <span>{delivery.title}</span>
                  <button
                    className={button}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void perform(() =>
                        mutate(`deliveries/${delivery.id}/decision`, {
                          decision: "approved",
                        }),
                      )
                    }
                  >
                    Approve
                  </button>
                  <button
                    className={button}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void perform(() =>
                        mutate(`deliveries/${delivery.id}/decision`, {
                          decision: "changes_requested",
                        }),
                      )
                    }
                  >
                    Request changes
                  </button>
                </div>
              ))}
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">Shared income</h3>
            {!activity.shared.length && <p>No amounts shared.</p>}
            <ul>
              {activity.shared.map((item) => (
                <li key={item.id}>
                  {new Intl.NumberFormat(undefined, {
                    style: "currency",
                    currency: item.currency,
                  }).format(item.amountCents / 100)}{" "}
                  · {item.status === "PENDING" ? "Outstanding" : "Received"}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </section>
  );
}
