"use client";

import { useEffect, useState } from "react";
import { organizationRequest } from "@/lib/auth-api";

type Line = { description: string; quantity: number; unitCents: number };
type Document = {
  id: string;
  kind: string;
  title: string;
  scope: string;
  terms: string;
  state: string;
  currency: string;
  items: Line[];
  validUntil: string | null;
  startsOn: string | null;
  endsOn: string | null;
  proposalId: string | null;
  attachmentId: string | null;
  discountCents: number;
  totalCents: number;
};
type History = {
  sequence: string;
  state: string;
  totalCents: number;
  recordedAt: string;
};
const input = "rounded border bg-background p-2";
const button = "rounded border px-3 py-2 text-sm disabled:opacity-50";
const states: Record<string, string[]> = {
  proposal: ["draft", "sent", "accepted", "rejected", "cancelled", "archived"],
  quote: ["draft", "sent", "accepted", "rejected", "cancelled", "archived"],
  contract: ["draft", "active", "completed", "cancelled", "archived"],
};
const attributes = [
  ["title", "Title", "text", 160],
  ["currency", "Currency", "text", 3],
  ["validUntil", "Valid until", "date"],
  ["startsOn", "Start date", "date"],
  ["endsOn", "End date", "date"],
  ["discountCents", "Discount in cents", "number"],
] as const;
const money = (cents: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency }).format(
    cents / 100,
  );

export function DeveloperCommercialDocuments({
  path,
  readonly,
}: {
  path: string;
  readonly: boolean;
}) {
  const [documents, setDocuments] = useState<Document[]>();
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [history, setHistory] = useState<{ id: string; entries: History[] }>();
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState("proposal");
  const [lines, setLines] = useState<Line[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const document = documents?.find((item) => item.id === selected);
  useEffect(() => {
    let active = true;
    void Promise.all([
      organizationRequest<Document[]>(`${path}/commercial`),
      organizationRequest<{ documents: { id: string; name: string }[] }>(
        `${path}/portal/activity`,
      ),
    ])
      .then(([items, portal]) => {
        if (active) {
          setDocuments(items);
          setFiles(portal.documents);
        }
      })
      .catch(() => {
        if (active) setMessage("Could not load commercial documents.");
      });
    return () => {
      active = false;
    };
  }, [path, revision]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void organizationRequest<History[]>(
      `${path}/commercial/${selected}/history`,
    )
      .then((entries) => {
        if (active) setHistory({ id: selected, entries });
      })
      .catch(() => {
        if (active) setMessage("Could not load document history.");
      });
    return () => {
      active = false;
    };
  }, [path, revision, selected]);
  function line(index: number, patch: Partial<Line>) {
    setLines((items) =>
      items.map((item, position) =>
        index === position ? { ...item, ...patch } : item,
      ),
    );
  }
  return (
    <section className="space-y-3 rounded border p-4">
      <h3 className="text-xl font-semibold">Proposals, quotes and contracts</h3>
      {message && <p role="status">{message}</p>}
      {!documents && !message && (
        <p role="status">Loading commercial documents…</p>
      )}
      {documents && (
        <div className="flex flex-wrap gap-2 items-end">
          <label className="grid gap-1 text-sm">
            Document
            <select
              className={input}
              value={selected}
              onChange={(event) => {
                setSelected(event.target.value);
                setEditing(false);
              }}
            >
              <option value="">Select a document</option>
              {documents.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.kind} · {item.title}
                </option>
              ))}
            </select>
          </label>
          {!readonly && (
            <button
              className={button}
              onClick={() => {
                setSelected("");
                setKind("proposal");
                setLines([]);
                setEditing(true);
              }}
            >
              New document
            </button>
          )}
          {!readonly && document && (
            <button
              className={button}
              onClick={() => {
                setKind(document.kind);
                setLines(document.items);
                setEditing(true);
              }}
            >
              Edit
            </button>
          )}
          {document && !editing && (
            <button className={button} onClick={() => window.print()}>
              Print / Save PDF
            </button>
          )}
        </div>
      )}
      {editing && (
        <form
          key={selected || "new"}
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const read = (key: string) => String(form.get(key) ?? "").trim();
            const body = {
              kind,
              title: read("title"),
              scope: read("scope"),
              terms: read("terms"),
              state: read("state"),
              currency: read("currency").toUpperCase(),
              items: lines,
              discountCents: Number(read("discountCents")),
              validUntil: read("validUntil") || null,
              startsOn: read("startsOn") || null,
              endsOn: read("endsOn") || null,
              proposalId: read("proposalId") || null,
              attachmentId: read("attachmentId") || null,
            };
            setBusy(true);
            setMessage("");
            void organizationRequest<{ id: string }>(
              `${path}/commercial${document ? `/${document.id}` : ""}`,
              { method: document ? "PUT" : "POST", body: JSON.stringify(body) },
            )
              .then(({ id }) => {
                setSelected(id);
                setEditing(false);
                setRevision((value) => value + 1);
                setMessage("Document saved.");
              })
              .catch((error: unknown) =>
                setMessage(
                  error instanceof Error
                    ? error.message
                    : "Could not save document.",
                ),
              )
              .finally(() => setBusy(false));
          }}
        >
          <label className="grid gap-1 text-sm">
            Document type
            <select
              className={input}
              disabled={!!document}
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              {Object.keys(states).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          {attributes.map(([name, label, type, maxLength]) => (
            <label key={name} className="grid gap-1 text-sm">
              {label}
              <input
                className={input}
                name={name}
                type={type}
                required={
                  name === "title" ||
                  name === "currency" ||
                  name === "discountCents"
                }
                maxLength={maxLength}
                min={type === "number" ? 0 : undefined}
                defaultValue={
                  document?.[name] ??
                  (name === "currency"
                    ? "EUR"
                    : name === "discountCents"
                      ? 0
                      : "")
                }
              />
            </label>
          ))}
          <label className="grid gap-1 text-sm">
            Scope
            <textarea
              className={input}
              name="scope"
              maxLength={6000}
              defaultValue={document?.scope}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Terms
            <textarea
              className={input}
              name="terms"
              maxLength={6000}
              defaultValue={document?.terms}
            />
          </label>
          <label className="grid gap-1 text-sm">
            State
            <select
              key={kind}
              className={input}
              name="state"
              defaultValue={document?.state ?? "draft"}
            >
              {states[kind].map((state) => (
                <option key={state}>{state}</option>
              ))}
            </select>
          </label>
          {kind !== "proposal" && (
            <label className="grid gap-1 text-sm">
              Related proposal
              <select
                className={input}
                name="proposalId"
                defaultValue={document?.proposalId ?? ""}
              >
                <option value="">None</option>
                {documents
                  ?.filter((item) => item.kind === "proposal")
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label className="grid gap-1 text-sm">
            Project PDF attachment
            <select
              className={input}
              name="attachmentId"
              defaultValue={document?.attachmentId ?? ""}
            >
              <option value="">None</option>
              {files.map((file) => (
                <option key={file.id} value={file.id}>
                  {file.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend>Pricing items</legend>
            {lines.map((item, index) => (
              <div
                className="grid gap-2 rounded border p-2 md:grid-cols-4"
                key={index}
              >
                <label className="grid gap-1 text-sm">
                  Item
                  <input
                    className={input}
                    value={item.description}
                    required
                    maxLength={160}
                    onChange={(event) =>
                      line(index, { description: event.target.value })
                    }
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  Quantity
                  <input
                    className={input}
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={item.quantity}
                    onChange={(event) =>
                      line(index, { quantity: Number(event.target.value) })
                    }
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  Unit price in cents
                  <input
                    className={input}
                    type="number"
                    min={0}
                    required
                    value={item.unitCents}
                    onChange={(event) =>
                      line(index, { unitCents: Number(event.target.value) })
                    }
                  />
                </label>
                <button
                  type="button"
                  className={button}
                  onClick={() =>
                    setLines((items) =>
                      items.filter((_, position) => position !== index),
                    )
                  }
                >
                  Remove item
                </button>
              </div>
            ))}
            <button
              type="button"
              className={button}
              disabled={lines.length >= 50}
              onClick={() =>
                setLines((items) => [
                  ...items,
                  { description: "", quantity: 1, unitCents: 0 },
                ])
              }
            >
              Add line
            </button>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={busy}>
              Save document
            </button>
            <button
              type="button"
              className={button}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {document && !editing && (
        <>
          <article className="commercial-print space-y-3 rounded border p-4">
            <h4 className="text-xl font-semibold">{document.title}</h4>
            <p>
              {document.kind} · {document.state}
            </p>
            {document.validUntil && <p>Valid until {document.validUntil}</p>}
            {document.startsOn && <p>Starts {document.startsOn}</p>}
            {document.endsOn && <p>Ends {document.endsOn}</p>}
            <p className="whitespace-pre-wrap">{document.scope}</p>
            <p className="whitespace-pre-wrap">{document.terms}</p>
            <ul>
              {document.items.map((item, index) => (
                <li key={index}>
                  {item.description} · {item.quantity} ×{" "}
                  {money(item.unitCents, document.currency)}
                </li>
              ))}
            </ul>
            <p>Discount {money(document.discountCents, document.currency)}</p>
            <p className="font-semibold">
              Total {money(document.totalCents, document.currency)}
            </p>
            {document.kind === "contract" && (
              <p>
                Internal contract record. No certified electronic signature is
                attached by this workflow.
              </p>
            )}
          </article>
          {history?.id === document.id && (
            <details>
              <summary>Document history</summary>
              <ul>
                {history.entries.map((entry) => (
                  <li key={entry.sequence}>
                    {entry.state} · {money(entry.totalCents, document.currency)}{" "}
                    · {new Date(entry.recordedAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <style jsx global>{`
            @media print {
              body:has(.commercial-print) * {
                visibility: hidden;
              }
              body:has(.commercial-print) .commercial-print,
              body:has(.commercial-print) .commercial-print * {
                visibility: visible;
              }
              body:has(.commercial-print) .commercial-print {
                position: absolute;
                inset: 0 auto auto 0;
                width: 100%;
                color: black;
                background: white;
              }
            }
          `}</style>
        </>
      )}
    </section>
  );
}
